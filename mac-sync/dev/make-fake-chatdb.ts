// Builds a fake ~/Library/Messages/chat.db from fixtures/sample_chat.txt, using the same
// tables and columns as the real one, so the sync can be tested without a Mac.
// Run with the same TZ the sync will use, e.g.:
//   TZ=America/Detroit npx tsx mac-sync/dev/make-fake-chatdb.ts /tmp/chat.db
import { DatabaseSync } from "node:sqlite";
import { readFileSync, rmSync } from "node:fs";
import { parseWhatsApp } from "../../src/lib/whatsapp";

const out = process.argv[2] ?? "/tmp/chat.db";
rmSync(out, { force: true });
const db = new DatabaseSync(out);

db.exec(`
  CREATE TABLE handle (ROWID INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, service TEXT);
  CREATE TABLE chat (ROWID INTEGER PRIMARY KEY AUTOINCREMENT, chat_identifier TEXT, display_name TEXT, style INTEGER);
  CREATE TABLE message (
    ROWID INTEGER PRIMARY KEY AUTOINCREMENT, guid TEXT, text TEXT, attributedBody BLOB,
    handle_id INTEGER DEFAULT 0, date INTEGER, is_from_me INTEGER DEFAULT 0,
    associated_message_type INTEGER DEFAULT 0, item_type INTEGER DEFAULT 0, cache_has_attachments INTEGER DEFAULT 0
  );
  CREATE TABLE chat_message_join (chat_id INTEGER, message_id INTEGER, message_date INTEGER DEFAULT 0);
  CREATE TABLE chat_handle_join (chat_id INTEGER, handle_id INTEGER);
`);

const MOM = "+19495550142";
const FRIEND = "+17345550199";
db.prepare("INSERT INTO handle (id, service) VALUES (?, 'iMessage'), (?, 'iMessage')").run(MOM, FRIEND);
db.prepare("INSERT INTO chat (chat_identifier, display_name, style) VALUES (?, '', 45), (?, '', 45)").run(MOM, FRIEND);

const APPLE_EPOCH = 978307200;
const toAppleNs = (localIso: string) => BigInt(Math.round(new Date(localIso).getTime() / 1000 - APPLE_EPOCH)) * 1_000_000_000n;

// Minimal NSAttributedString "typedstream" like macOS Ventura+ writes when `text` is NULL
function attributedBody(text: string): Buffer {
  const bytes = Buffer.from(text, "utf8");
  const len =
    bytes.length < 0x80
      ? Buffer.from([bytes.length])
      : Buffer.concat([Buffer.from([0x81]), Buffer.from(Uint16Array.of(bytes.length).buffer)]);
  return Buffer.concat([
    Buffer.from("040b73747265616d747970656481e803840140848484124e5341747472696275746564537472696e67008484084e534f626a6563740085928484840", "hex"),
    Buffer.from("8NSString", "latin1"),
    Buffer.from([0x01, 0x94, 0x84, 0x01, 0x2b]),
    len,
    bytes,
    Buffer.from("8684026949011e928484840c4e5344696374696f6e617279009484016901928496961d5f5f6b494d4d657373616765506172744174747269627574654e616d65", "hex"),
  ]);
}

const insertMsg = db.prepare(
  "INSERT INTO message (guid, text, attributedBody, handle_id, date, is_from_me, associated_message_type, item_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
);
const join = db.prepare("INSERT INTO chat_message_join (chat_id, message_id) VALUES (?, ?)");
let n = 0;
function add(chatId: number, handleId: number, localIso: string, fromMe: boolean, body: string | null, opts: { amt?: number; itemType?: number; asBlob?: boolean } = {}) {
  const useBlob = opts.asBlob ?? n % 2 === 0; // alternate: half stored only in attributedBody
  const r = insertMsg.run(
    `guid-${++n}`,
    useBlob ? null : body,
    useBlob && body !== null ? attributedBody(body) : null,
    fromMe ? 0 : handleId,
    toAppleNs(localIso),
    fromMe ? 1 : 0,
    opts.amt ?? 0,
    opts.itemType ?? 0,
  );
  join.run(chatId, Number(r.lastInsertRowid));
}

const { messages } = parseWhatsApp(readFileSync("fixtures/sample_chat.txt", "utf8"));
for (const m of messages) add(1, 1, m.sentAt, m.sender === "Amanda", m.body);

// Things the sync must skip
add(1, 1, "2026-11-30T10:12:00", false, "Loved “jaja siempre tienes razon”", { asBlob: false }); // tapback text
add(1, 1, "2026-11-30T10:12:30", false, null, { amt: 2000 }); // modern tapback row
add(1, 1, "2026-11-30T10:13:00", true, "￼", { asBlob: false }); // attachment only
add(1, 1, "2026-11-30T10:14:00", false, null, { itemType: 1 }); // group event
// A long message (>127 bytes) to exercise the 2-byte length in attributedBody
add(1, 1, "2026-11-30T10:20:00", true,
  "ma te quería contar que el profe me dio la extensión!! ahora tengo hasta el lunes para terminar el proyecto entonces este fin de semana si puedo descansar un poquito 🥹",
  { asBlob: true });
// Another chat that must never be sent
add(2, 2, "2026-11-29T12:00:00", true, "this is a different chat, it must not be synced", { asBlob: false });

console.log(`Wrote ${out}: ${n} message rows`);
