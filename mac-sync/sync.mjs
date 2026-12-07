#!/usr/bin/env node
// Sí Sabo: Mac iMessage sync
//
// Reads ONE chat you choose from the Messages database on your Mac and sends it to
// Sí Sabo for analysis. Nothing else leaves your Mac. No dependencies: needs Node 22.13+.
//
//   node sync.mjs list                       # find your chat (phone number / email)
//   node sync.mjs setup --chat +15551234567 --label "Mamá" --url http://localhost:3000 --token XXX
//   node sync.mjs sync                       # send new messages (safe to run any time)
//   node sync.mjs install-daily [--hour 21]  # run sync automatically every day
//   node sync.mjs uninstall-daily
//   node sync.mjs status
//
// See mac-sync/README.md for permissions (Full Disk Access) and privacy details.

import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// node:sqlite prints an "experimental" warning on load; it's noise for this tool
process.removeAllListeners("warning");

// ---------- paths & config ----------

const HOME = process.env.NOSABO_HOME || path.join(homedir(), ".nosabo");
const CONFIG = path.join(HOME, "config.json");
const DEFAULT_DB = path.join(homedir(), "Library", "Messages", "chat.db");
const LAUNCH_LABEL = "app.nosabo.sync";
const PLIST = path.join(homedir(), "Library", "LaunchAgents", `${LAUNCH_LABEL}.plist`);
const APPLE_EPOCH = 978307200; // 2001-01-01 in Unix seconds
// Small batches: each request is analyzed before it returns, and long requests time out
const CHUNK = 200;

const [cmd = "help", ...rest] = process.argv.slice(2);
const args = parseArgs(rest);

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith("--")) continue;
    const key = list[i].slice(2);
    const next = list[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = true;
    else (out[key] = next), i++;
  }
  return out;
}

function loadConfig() {
  if (!existsSync(CONFIG)) return null;
  return JSON.parse(readFileSync(CONFIG, "utf8"));
}
function saveConfig(c) {
  mkdirSync(HOME, { recursive: true, mode: 0o700 });
  writeFileSync(CONFIG, JSON.stringify(c, null, 2), { mode: 0o600 }); // contains the token
}

// ---------- Messages database ----------

function openDb() {
  const file = args.db || process.env.NOSABO_CHAT_DB || DEFAULT_DB;
  try {
    return new DatabaseSync(file, { readOnly: true });
  } catch (e) {
    console.error(`\nCan't open the Messages database at ${file}\n(${e.message})\n`);
    console.error("This almost always means Full Disk Access is missing:");
    console.error("  System Settings → Privacy & Security → Full Disk Access → turn on your terminal app");
    console.error(`  (and for daily sync, also add: ${process.execPath})\n`);
    process.exit(1);
  }
}

// Newer macOS stores dates in nanoseconds since 2001 (too big for JS numbers), older ones
// in seconds. Convert to seconds inside SQLite, before the value reaches JavaScript.
const DATE_S = (col) => `(CASE WHEN ${col} > 1000000000000 THEN ${col} / 1000000000 ELSE ${col} END)`;

function appleDateToLocalIso(seconds) {
  const t = new Date((Number(seconds) + APPLE_EPOCH) * 1000);
  const p = (x) => String(x).padStart(2, "0");
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())}`;
}
function isoToAppleSeconds(iso) {
  return Math.floor(new Date(iso).getTime() / 1000 - APPLE_EPOCH);
}

// Since macOS Ventura, `text` is often NULL and the message lives in `attributedBody`,
// a serialized NSAttributedString ("typedstream"). The plain string follows the
// "NSString" class name: ... 0x2B ('+'), a length, then UTF-8 bytes.
function decodeAttributedBody(blob) {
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

function cleanBody(s) {
  if (!s) return "";
  return s.replace(/￼/g, "").trim(); // ￼ = attachment placeholder
}

function listChats(db) {
  return db
    .prepare(
      `SELECT c.chat_identifier AS id, c.display_name AS name, COUNT(*) AS n, MAX(${DATE_S("m.date")}) AS last
       FROM chat c
       JOIN chat_message_join cmj ON cmj.chat_id = c.ROWID
       JOIN message m ON m.ROWID = cmj.message_id
       GROUP BY c.ROWID
       ORDER BY last DESC
       LIMIT 30`,
    )
    .all();
}

function readMessages(db, chatIds, afterRowId, sinceSeconds) {
  const placeholders = chatIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT m.ROWID AS rowid, ${DATE_S("m.date")} AS date, m.is_from_me, m.text, m.attributedBody,
              m.associated_message_type AS amt, m.item_type
       FROM message m
       JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
       JOIN chat c ON c.ROWID = cmj.chat_id
       WHERE c.chat_identifier IN (${placeholders})
         AND m.ROWID > ?
         AND ${DATE_S("m.date")} >= ?
       ORDER BY m.ROWID`,
    )
    .all(...chatIds, afterRowId, sinceSeconds);

  const out = [];
  for (const r of rows) {
    if (r.amt !== 0 || r.item_type !== 0) continue; // tapbacks, renames, group events
    const body = cleanBody(r.text ?? decodeAttributedBody(r.attributedBody));
    if (!body || TAPBACK_TEXT.test(body)) continue;
    out.push({
      rowid: Number(r.rowid),
      sender: r.is_from_me ? "self" : "partner",
      sentAt: appleDateToLocalIso(r.date),
      body,
    });
  }
  const maxRowId = rows.length ? Number(rows[rows.length - 1].rowid) : afterRowId;
  return { messages: out, maxRowId, scanned: rows.length };
}

// ---------- commands ----------

async function cmdList() {
  const db = openDb();
  const chats = listChats(db);
  console.log("\nYour most recent chats (this list stays on your Mac):\n");
  console.log("  " + "chat id".padEnd(32) + "messages".padStart(9) + "   last message");
  for (const c of chats) {
    const label = c.name ? `${c.id} (${c.name})` : c.id;
    console.log("  " + label.padEnd(32).slice(0, 32) + String(c.n).padStart(9) + "   " + appleDateToLocalIso(c.last).slice(0, 10));
  }
  console.log('\nNext: node sync.mjs setup --chat <chat id> --label "Mamá" --url <Sí Sabo URL> --token <token>');
  console.log("Tip: if your mom has two entries (phone and email), pass both: --chat +1555...,mom@icloud.com\n");
}

function cmdSetup() {
  const prev = loadConfig() ?? {};
  const chats = typeof args.chat === "string" ? args.chat.split(",").map((s) => s.trim()).filter(Boolean) : prev.chats;
  const c = {
    url: (args.url ?? prev.url ?? "http://localhost:3000").replace(/\/$/, ""),
    token: args.token ?? prev.token,
    chats,
    label: args.label ?? prev.label ?? "Family",
    since: args.since ?? prev.since ?? daysAgo(180),
    selfOnly: args["self-only"] === true ? true : prev.selfOnly ?? false,
    lastRowId: prev.chats?.join() === chats?.join() ? prev.lastRowId ?? 0 : 0,
  };
  if (!c.chats?.length) fail("Missing --chat. Run `node sync.mjs list` to find it.");
  if (!c.token) fail("Missing --token (the INGEST_TOKEN from your Sí Sabo server).");
  if (c.since !== "all" && !/^\d{4}-\d{2}-\d{2}$/.test(c.since)) fail("--since must be YYYY-MM-DD or 'all'.");

  // Check the database and chat before saving
  const db = openDb();
  const known = new Set(listAllChatIds(db));
  const missing = c.chats.filter((id) => !known.has(id));
  if (missing.length) fail(`No chat found for: ${missing.join(", ")}. Run \`node sync.mjs list\`.`);

  saveConfig(c);
  console.log(`\nSaved. Syncing "${c.label}" (${c.chats.join(", ")}) to ${c.url}`);
  console.log(`Messages since: ${c.since}${c.selfOnly ? " · only your own messages are sent" : ""}`);
  console.log("Run `node sync.mjs sync` now, then `node sync.mjs install-daily` to make it automatic.\n");
}

function listAllChatIds(db) {
  return db.prepare("SELECT chat_identifier AS id FROM chat").all().map((r) => r.id);
}

async function cmdSync() {
  const c = loadConfig();
  if (!c) fail("Not set up yet. Run `node sync.mjs setup ...` first.");
  const db = openDb();
  const since = c.since === "all" ? -1e12 : isoToAppleSeconds(`${c.since}T00:00:00`);
  const { messages, maxRowId, scanned } = readMessages(db, c.chats, c.lastRowId ?? 0, since);
  const toSend = c.selfOnly ? messages.filter((m) => m.sender === "self") : messages;

  console.log(`[${new Date().toISOString()}] ${scanned} new rows, ${toSend.length} messages to send`);
  if (!toSend.length) {
    c.lastRowId = maxRowId;
    saveConfig(c);
    return;
  }

  let sentUpTo = c.lastRowId ?? 0;
  for (let i = 0; i < toSend.length; i += CHUNK) {
    const chunk = toSend.slice(i, i + CHUNK);
    const res = await fetch(`${c.url}/api/ingest`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${c.token}` },
      body: JSON.stringify({
        partnerLabel: c.label,
        source: "imessage",
        messages: chunk.map(({ sender, sentAt, body }) => ({ sender, sentAt, body })),
      }),
    }).catch((e) => fail(`Couldn't reach ${c.url} (${e.message})`));

    const data = await res.json().catch(() => ({}));
    if (!res.ok) fail(`Server said ${res.status}: ${data.error ?? "unknown error"}`);

    sentUpTo = chunk[chunk.length - 1].rowid;
    c.lastRowId = sentUpTo; // save progress after every chunk, so a failure resumes here
    saveConfig(c);
    console.log(`  sent ${chunk.length} · new ${data.inserted} · analyzed ${data.analyzed} · findings ${data.findings}`);
  }
  c.lastRowId = Math.max(sentUpTo, maxRowId);
  c.lastSyncAt = new Date().toISOString();
  saveConfig(c);
  console.log(`Done. See your results at ${c.url}/dashboard`);
}

function cmdInstallDaily() {
  if (!loadConfig()) fail("Run setup first.");
  const hour = Number(args.hour ?? 21);
  const script = fileURLToPath(import.meta.url);
  const log = path.join(HOME, "sync.log");
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LAUNCH_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${process.execPath}</string>
    <string>--no-warnings</string>
    <string>${script}</string>
    <string>sync</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>${hour}</integer><key>Minute</key><integer>7</integer></dict>
  <key>StandardOutPath</key><string>${log}</string>
  <key>StandardErrorPath</key><string>${log}</string>
</dict>
</plist>
`;
  mkdirSync(path.dirname(PLIST), { recursive: true });
  writeFileSync(PLIST, plist);
  const uid = String(process.getuid());
  try { execFileSync("launchctl", ["bootout", `gui/${uid}`, PLIST], { stdio: "ignore" }); } catch {}
  execFileSync("launchctl", ["bootstrap", `gui/${uid}`, PLIST]);
  console.log(`\nDaily sync installed: every day at ${hour}:07. Log: ${log}`);
  console.log("\nOne more step so it can read Messages while you're not in the terminal:");
  console.log("  System Settings → Privacy & Security → Full Disk Access → + →");
  console.log(`  press Cmd+Shift+G and paste: ${process.execPath}\n`);
}

function cmdUninstallDaily() {
  const uid = String(process.getuid());
  try { execFileSync("launchctl", ["bootout", `gui/${uid}`, PLIST], { stdio: "ignore" }); } catch {}
  rmSync(PLIST, { force: true });
  console.log("Daily sync removed.");
}

function cmdStatus() {
  const c = loadConfig();
  if (!c) return console.log("Not set up yet.");
  console.log(`Chat:       ${c.label} (${c.chats.join(", ")})`);
  console.log(`Server:     ${c.url}`);
  console.log(`Since:      ${c.since}${c.selfOnly ? " · self only" : ""}`);
  console.log(`Last sync:  ${c.lastSyncAt ?? "never"}`);
  console.log(`Daily sync: ${existsSync(PLIST) ? "on" : "off"}`);
}

function daysAgo(n) {
  return new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
}
function fail(msg) {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
}

// ---------- main ----------

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) fail(`Node 22.13 or newer is required (you have ${process.versions.node}).`);

const commands = {
  list: cmdList,
  setup: cmdSetup,
  sync: cmdSync,
  "install-daily": cmdInstallDaily,
  "uninstall-daily": cmdUninstallDaily,
  status: cmdStatus,
};
if (commands[cmd]) await commands[cmd]();
else console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(2, 13).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
