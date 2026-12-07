import "server-only";
// Reads iMessages straight from the Mac's Messages database when Sí Sabo runs locally on a Mac.
// Requires Full Disk Access for the app that runs Sí Sabo (usually Terminal).
// Same logic as mac-sync/sync.mjs, kept in sync by hand.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";

const APPLE_EPOCH = 978307200; // 2001-01-01 in Unix seconds
// Messages stores nanoseconds since 2001 on newer macOS (too big for JS numbers): convert in SQL
const DATE_S = (col: string) => `(CASE WHEN ${col} > 1000000000000 THEN ${col} / 1000000000 ELSE ${col} END)`;

export const chatDbPath = () => process.env.NOSABO_CHAT_DB || path.join(homedir(), "Library", "Messages", "chat.db");

function contactDbPaths(): string[] {
  if (process.env.NOSABO_CONTACTS_DB) return [process.env.NOSABO_CONTACTS_DB];
  const root = path.join(homedir(), "Library", "Application Support", "AddressBook");
  const out: string[] = [];
  const main = path.join(root, "AddressBook-v22.abcddb");
  if (existsSync(main)) out.push(main);
  try {
    for (const src of readdirSync(path.join(root, "Sources"))) {
      const p = path.join(root, "Sources", src, "AddressBook-v22.abcddb");
      if (existsSync(p)) out.push(p);
    }
  } catch {}
  return out;
}

async function open(file: string): Promise<DatabaseSyncType> {
  process.removeAllListeners("warning"); // node:sqlite "experimental" notice
  const { DatabaseSync } = await import("node:sqlite");
  return new DatabaseSync(file, { readOnly: true });
}

export type Access =
  | { status: "ok" }
  | { status: "not_mac" }          // hosted site, or not a Mac
  | { status: "no_permission" };   // Mac, but Full Disk Access is off

export async function checkAccess(): Promise<Access> {
  const file = chatDbPath();
  if (!process.env.NOSABO_CHAT_DB && process.platform !== "darwin") return { status: "not_mac" };
  if (!existsSync(path.dirname(file))) return { status: "not_mac" };
  try {
    const db = await open(file);
    db.prepare("SELECT 1 FROM message LIMIT 1").get();
    db.close();
    return { status: "ok" };
  } catch {
    return { status: "no_permission" };
  }
}

// ---------- contact names (best effort, stays on the Mac) ----------

const digits = (s: string) => s.replace(/\D/g, "");
const phoneKey = (s: string) => digits(s).slice(-10); // ignore country code / formatting

async function loadContactNames(): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const file of contactDbPaths()) {
    try {
      const db = await open(file);
      const person = (r: { first: string | null; last: string | null; nick: string | null; org: string | null }) =>
        r.nick || [r.first, r.last].filter(Boolean).join(" ") || r.org || "";
      const phones = db
        .prepare(
          `SELECT p.ZFULLNUMBER AS v, r.ZFIRSTNAME AS first, r.ZLASTNAME AS last, r.ZNICKNAME AS nick, r.ZORGANIZATION AS org
           FROM ZABCDPHONENUMBER p JOIN ZABCDRECORD r ON r.Z_PK = p.ZOWNER`,
        )
        .all() as { v: string; first: string | null; last: string | null; nick: string | null; org: string | null }[];
      for (const r of phones) if (r.v && person(r)) names.set(`tel:${phoneKey(r.v)}`, person(r));
      const emails = db
        .prepare(
          `SELECT e.ZADDRESS AS v, r.ZFIRSTNAME AS first, r.ZLASTNAME AS last, r.ZNICKNAME AS nick, r.ZORGANIZATION AS org
           FROM ZABCDEMAILADDRESS e JOIN ZABCDRECORD r ON r.Z_PK = e.ZOWNER`,
        )
        .all() as { v: string; first: string | null; last: string | null; nick: string | null; org: string | null }[];
      for (const r of emails) if (r.v && person(r)) names.set(`mail:${r.v.toLowerCase()}`, person(r));
      db.close();
    } catch {
      // Contacts unreadable: fall back to phone numbers
    }
  }
  return names;
}

function nameFor(names: Map<string, string>, id: string) {
  if (id.includes("@")) return names.get(`mail:${id.toLowerCase()}`);
  return names.get(`tel:${phoneKey(id)}`);
}

// ---------- reading messages ----------

// Since macOS Ventura, `text` is often NULL and the words live in `attributedBody`
// (a serialized NSAttributedString). The string follows "NSString" … 0x2B, a length, UTF-8 bytes.
export function decodeAttributedBody(blob: Uint8Array | null): string | null {
  if (!blob) return null;
  const buf = Buffer.from(blob);
  const marker = buf.indexOf("NSString");
  if (marker < 0) return null;
  let i = buf.indexOf(0x2b, marker + 8);
  if (i < 0 || i > marker + 20) return null;
  i += 1;
  let len = buf[i];
  if (len === 0x81) { len = buf.readUInt16LE(i + 1); i += 3; }
  else if (len === 0x82) { len = buf.readUInt32LE(i + 1); i += 5; }
  else i += 1;
  if (i + len > buf.length) return null;
  return buf.subarray(i, i + len).toString("utf8");
}

const TAPBACK_TEXT = /^(Loved|Liked|Disliked|Laughed at|Emphasized|Questioned|Le encantó|Le gustó|Le hizo reír) “/;
const cleanBody = (s: string | null) => (s ?? "").replace(/￼/g, "").trim();

function toLocalIso(seconds: number) {
  const t = new Date((Number(seconds) + APPLE_EPOCH) * 1000);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())}`;
}
const toAppleSeconds = (localIso: string) => Math.floor(new Date(localIso).getTime() / 1000 - APPLE_EPOCH);

export type ChatSummary = {
  id: string;            // chat_identifier: phone number or email
  name: string | null;   // from Contacts, if found
  messages: number;
  lastAt: string;        // local ISO
  preview: string;       // last message, shown only in the picker, never stored
};

// Most recent one-on-one chats. (If someone has both a phone and an email chat, connecting
// both under the same label merges them into one conversation.)
export async function listChats(limit = 25): Promise<ChatSummary[]> {
  const db = await open(chatDbPath());
  const names = await loadContactNames();
  const rows = db
    .prepare(
      `SELECT c.chat_identifier AS id, COUNT(*) AS n, MAX(${DATE_S("m.date")}) AS last
       FROM chat c
       JOIN chat_message_join cmj ON cmj.chat_id = c.ROWID
       JOIN message m ON m.ROWID = cmj.message_id
       WHERE c.chat_identifier NOT LIKE 'chat%'  -- skip group chats
       GROUP BY c.ROWID ORDER BY last DESC LIMIT ?`,
    )
    .all(limit) as { id: string; n: number; last: number }[];

  const lastMsg = db.prepare(
    `SELECT m.text, m.attributedBody FROM message m
     JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
     JOIN chat c ON c.ROWID = cmj.chat_id
     WHERE c.chat_identifier = ? AND m.associated_message_type = 0 AND m.item_type = 0
     ORDER BY m.ROWID DESC LIMIT 5`,
  );
  const out = rows.map((r) => {
    const recent = lastMsg.all(r.id) as { text: string | null; attributedBody: Uint8Array | null }[];
    const preview = recent.map((m) => cleanBody(m.text ?? decodeAttributedBody(m.attributedBody))).find(Boolean) ?? "";
    return { id: r.id, name: nameFor(names, r.id) ?? null, messages: Number(r.n), lastAt: toLocalIso(r.last), preview };
  });
  db.close();
  return out;
}

export type SyncedMessage = { rowid: number; sender: "self" | "partner"; sentAt: string; body: string };

export async function readMessages(chatIds: string[], afterRowId: number, sinceLocalIso: string | null) {
  const db = await open(chatDbPath());
  const placeholders = chatIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT m.ROWID AS rowid, ${DATE_S("m.date")} AS date, m.is_from_me, m.text, m.attributedBody,
              m.associated_message_type AS amt, m.item_type
       FROM message m
       JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
       JOIN chat c ON c.ROWID = cmj.chat_id
       WHERE c.chat_identifier IN (${placeholders}) AND m.ROWID > ? AND ${DATE_S("m.date")} >= ?
       ORDER BY m.ROWID`,
    )
    .all(...chatIds, afterRowId, sinceLocalIso ? toAppleSeconds(sinceLocalIso) : -1e12) as {
    rowid: number; date: number; is_from_me: number; text: string | null; attributedBody: Uint8Array | null; amt: number; item_type: number;
  }[];
  db.close();

  const messages: SyncedMessage[] = [];
  for (const r of rows) {
    if (r.amt !== 0 || r.item_type !== 0) continue;
    const body = cleanBody(r.text ?? decodeAttributedBody(r.attributedBody));
    if (!body || TAPBACK_TEXT.test(body)) continue;
    messages.push({ rowid: Number(r.rowid), sender: r.is_from_me ? "self" : "partner", sentAt: toLocalIso(r.date), body });
  }
  const maxRowId = rows.length ? Number(rows[rows.length - 1].rowid) : afterRowId;
  return { messages, maxRowId };
}
