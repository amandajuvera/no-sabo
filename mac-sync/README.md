# Sí Sabo: Mac iMessage sync

Syncs **one chat you choose** (say, with your mom) from Messages on your Mac to Sí Sabo, automatically, every day. You set it up once, and after that you just keep texting.

Your Mac already keeps every iMessage in a local database (`~/Library/Messages/chat.db`). This tool reads that file, picks out only the chat you chose, and sends new messages to Sí Sabo's `/api/ingest` endpoint.

## Privacy
- **Only the chat you pick leaves your Mac.** The `list` command shows your other chats' phone numbers locally so you can choose; nothing about them is sent.
- Only **your** messages are analyzed. The other person's messages are sent as context (so it knows "landlord" is family vocabulary, for example). Add `--self-only` to send only yours.
- Your sync token is saved in `~/.nosabo/config.json`, readable only by you.
- Deleting data: use "Delete all my imported messages" on the dashboard, then `node sync.mjs uninstall-daily`.

> Most people don't need this: the app's **Chats** page connects iMessage without Terminal. This command-line sync imports into the first account on your Mac, and only works with your **local** copy (`http://localhost:3000`); the public site has it turned off.

## Setup (about 5 minutes)

**0. Requirements:** macOS, and Node 22.13 or newer (`node -v`; install with `brew install node`).

**1. Give your terminal Full Disk Access.** Apple protects the Messages database, so no app can read it without your permission.
System Settings → Privacy & Security → **Full Disk Access** → turn on **Terminal** (or iTerm, or the VS Code terminal you use). Restart the terminal afterwards.

**2. Start Sí Sabo locally with a sync token.** In the project folder:
```bash
echo "INGEST_TOKEN=$(openssl rand -hex 24)" >> .env.local
npm run dev
```

**3. Find your chat:**
```bash
node mac-sync/sync.mjs list
```
Chats are listed by phone number or email, most recent first.

**4. Set it up:**
```bash
node mac-sync/sync.mjs setup \
  --chat +15551234567 \
  --label "Mamá" \
  --url http://localhost:3000 \
  --token <the INGEST_TOKEN from .env.local>
```
Options:
- `--since 2026-01-01` limits how far back it goes. The default is the last 180 days; use `--since all` for everything.
- `--self-only` sends only your own messages.
- If your mom shows up twice (phone and email), pass both: `--chat +1555...,mom@icloud.com`.

**5. Sync:**
```bash
node mac-sync/sync.mjs sync
```
Open http://localhost:3000/dashboard to see your Spanish.

**6. Make it automatic (optional):**
```bash
node mac-sync/sync.mjs install-daily --hour 21
```
This runs the sync every day at 9:07pm and logs to `~/.nosabo/sync.log`. Because it runs without the terminal open, the `node` program itself also needs Full Disk Access. The command prints the exact path to add. To turn it off: `node mac-sync/sync.mjs uninstall-daily`.

`node mac-sync/sync.mjs status` shows what's set up.

## Troubleshooting
| Problem | Fix |
|---|---|
| `Can't open the Messages database` | Full Disk Access is missing for your terminal (step 1). Restart the terminal after turning it on. |
| `Server said 401` | The token doesn't match `INGEST_TOKEN` on the server. |
| `Server said 503` | That server has no `INGEST_TOKEN`, so sync is turned off there. |
| `Couldn't reach …` | Sí Sabo isn't running at that URL (`npm run dev`). |
| Daily sync does nothing | Check `~/.nosabo/sync.log`. Usually `node` needs Full Disk Access (step 6). Your Mac also has to be awake at that time. |

## How it works
- **Incremental:** it remembers the last message it sent (by row id), so each run only sends new messages. The server also ignores duplicates, so re-sending is harmless.
- **Skips the noise:** tapbacks ("Loved …"), reactions, attachments-only messages and group events.
- **Newer macOS:** since Ventura, many messages have an empty `text` column, and the real text is inside `attributedBody`, a serialized `NSAttributedString`. The tool decodes the string out of it.
- **Dates:** Messages stores nanoseconds since 2001-01-01. Those numbers are too big for JavaScript, so they're converted to seconds inside SQLite.
- **No dependencies:** it uses Node's built-in `node:sqlite` and opens the database read-only.

## Developing without a Mac
`dev/make-fake-chatdb.ts` builds a fake `chat.db` with the same tables as the real one, from `fixtures/sample_chat.txt`. Half of the messages are stored only in `attributedBody`, plus tapbacks, attachments and a second chat that must not be synced.
```bash
TZ=America/Detroit npx tsx mac-sync/dev/make-fake-chatdb.ts /tmp/chat.db
NOSABO_CHAT_DB=/tmp/chat.db NOSABO_HOME=/tmp/nosabo TZ=America/Detroit node mac-sync/sync.mjs list
```
