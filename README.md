# Sí Sé

**Aprende del español que ya hablas.** Sí Sé is a Spanish coach for heritage speakers: people who grew up with Spanish at home, understand it well, and text family in it, but have gaps.

It reads your iMessages with the person you text in Spanish (say, your mom), finds the words you reach for in English, the spellings that trip you up and the grammar you avoid, and turns them into two-minute lessons built from your own sentences. The whole app is in Spanish, for immersion.

**Spanglish isn't a mistake.** English is only flagged when it looks like the Spanish word was missing ("¿cómo se dice appointment?"), not when you switch for style. Everyday spoken Spanish ("me acuerdo cuando…", regional words) isn't "corrected" either.

## Using it

1. **Download Sí Sé for Mac** from the website (Descargar para Mac) and drag it to Applications.
2. **Open it.** A short setup window walks you through:
   - **Connect your account:** it opens the website, you sign in or create an account and confirm a code.
   - **Messages permission:** one button opens the right Settings page; the app notices when you turn it on.
   - **Pick who you text in Spanish:** your recent chats, with names from Contacts.
3. **That's it.** Sí Sé stays in the menu bar and sends new messages every 15 minutes. Lessons are on the website, on any device: **Lecciones** (up to 5 short lessons a day from your own messages), **Mi español** (everything it found), **Chats** (your linked Mac and chats).

## Privacy
- The Mac app reads **only the chats you pick**. Other chats appear by name in the picker on your Mac and are never read or sent.
- Only **your** messages are analyzed. The other person's messages are used as context; that's how it knows "landlord" is family vocabulary when your mom uses it too.
- The chats you pick are sent to your Sí Sé account (stored in Postgres) and analyzed by Claude.
- **Dejar de enviar** in the app stops a chat; **Desconectar** on the Chats page cuts off a Mac; "Borrar todos mis mensajes" on Mi español deletes everything.

## How it works

```
Sí Sé for Mac (Swift): reads ~/Library/Messages/chat.db read-only
  │  only the chosen chats; names from Contacts; decodes newer macOS "attributedBody" text;
  │  skips tapbacks, attachments, group events; remembers the last row it sent
  │  POST /api/ingest in batches of 200, with the Mac's token (linked via /vincular)
  ▼
messages table ── deduped per account
  ▼
detector (Claude, structured outputs), in time order, 60 messages per batch
  • analyzes only your messages; theirs are context
  • knows your tracked struggles, so it can spot correct uses (= progress)
  • never flags struggles you dismissed ("esto no es un error")
  ▼
cleanFindings ── drops low-confidence results, invented quotes, anything on their messages
  ▼
struggles (+ mastery) and struggle_occurrences (the evidence)
  ▼
lessons ── written ahead of time in the background, from your real messages
  • exercises: choice, fill in the blank, rewrite your own message
  • score → spaced repetition (tomorrow if missed, then 3 / 7 / 21 days)
  • "¿Algo está mal?" reports an exercise; the next lesson is told to avoid it
```

**Mastery:** a mistake in your texts means −0.2 and review soon; using it correctly later means +0.15. A passed lesson raises mastery and pushes the next review further out.

| Path | What |
|---|---|
| `mac-app/` | **Sí Sé for Mac** (Swift/SwiftUI): setup window, menu bar, sync; `build.sh`, `release.sh` |
| `src/lib/devices.ts` · `src/app/vincular/` · `src/app/api/device/` | Linking a Mac to an account |
| `src/lib/imessage.ts` · `src/lib/imessageSync.ts` | Local development: read Messages directly when the website runs on your own Mac |
| `src/lib/detect/prompt.ts` | The detection prompt: heritage-speaker rules and the struggle taxonomy |
| `src/lib/detect/` | Claude detector, offline mock detector, `cleanFindings` guardrails |
| `src/lib/importChat.ts` | Batched, time-ordered analysis and mastery updates |
| `src/lib/lessons/` | Lesson writer (Claude / offline), pre-writing, spaced repetition, feedback |
| `src/lib/relabel.ts` | One-time translation of labels saved before the app switched to Spanish |
| `src/lib/auth.ts` · `src/lib/session.ts` · `src/proxy.ts` | Accounts (Better Auth), the signed-in user, sign-in redirect |
| `src/components/ui.tsx` | Bubbles, the highlighter, logo |
| `src/db/schema.ts` · `drizzle/` | Tables and migrations |
| `src/app/` | Conectar, Lecciones, Mi español |
| `setup-mac.sh` | Developers: run the website locally |
| `mac-sync/` | Optional command-line sync, plus a fake `chat.db` and Contacts for testing without a Mac |
| `fixtures/` | Sample chat + hand-labeled answer key (29 findings, 11 traps) for evals and the demo |
| `scripts/eval.ts` | Scores the detector against the answer key |

## Stack
Next.js 16 (App Router, TypeScript, React 19) · Postgres + Drizzle ORM · Better Auth · Claude (structured outputs) · Tailwind · Node's built-in `node:sqlite` for reading Messages

## Development

```bash
npm install
cp .env.example .env.local      # DATABASE_URL, DETECTOR, ANTHROPIC_API_KEY, BETTER_AUTH_SECRET
npm run db:migrate              # create / update tables
npm run dev                     # http://localhost:3000   (or: bash setup-mac.sh, which also sets up Postgres)
```

- `DETECTOR=claude` + `ANTHROPIC_API_KEY`: the real detector and lesson writer.
- `DETECTOR=mock`: offline. It only understands the sample chat (it replays `fixtures/answer_key.json`) and writes simple template lessons.
- **No Mac?** Point the app at fake data: `NOSABO_CHAT_DB` and `NOSABO_CONTACTS_DB` (build them with the scripts in `mac-sync/dev/`).
- After changing `src/db/schema.ts`: `npm run db:generate` and commit the new migration.
- After changing the lesson prompts: bump `LESSON_VERSION` in `src/lib/lessons/types.ts` so saved lessons get rewritten.

## Tests and evals

```bash
npm test                          # parser tests
DETECTOR=claude npm run eval      # recall / precision / traps against the answer key
```

The traps are things a careless detector flags wrongly. Examples: "esta mañana" (correct, *esta* means "this"), "landlord" (Mamá uses it too, so it's family vocabulary), whole English sentences, "checar", "xq".

## Releasing the Mac app

```bash
bash mac-app/release.sh 1.0 1      # version, build number (raise it every release)
git add public/download/SiSe.dmg && git commit -m "Sí Sé for Mac 1.0" && git push
```
`release.sh` builds for Apple Silicon and Intel, signs with your Developer ID, notarizes with Apple and writes `public/download/SiSe.dmg`, which the website serves. One-time setup is described at the top of the script. GitHub Actions also compiles the app on every change (`.github/workflows/mac-app.yml`).

To test the Mac app against a local website: `defaults write app.sise.mac ServerURL http://localhost:3000`, then `bash mac-app/build.sh && open "mac-app/build/Sí Sé.app"`.

## Hosted site

The Vercel deploy (https://no-sabo.vercel.app) is where the Mac app sends messages and where lessons live. It needs `DETECTOR=claude` and `ANTHROPIC_API_KEY` for real analysis (with `DETECTOR=mock` it only understands the sample chat demo). `vercel.json` runs the database migrations before each build. Everyone signs in with their own account. The hosted site needs `BETTER_AUTH_SECRET` set in Vercel's environment variables.

## Roadmap
- [x] Find heritage-speaker struggles in real texts (detector + evals)
- [x] iMessage on Mac: connect from the app, auto-sync, names from Contacts
- [x] Spanish interface
- [x] Mini lessons from your own sentences, spaced repetition, report / dismiss
- [ ] Interests quiz so examples are about your life (sports, your major, music)
- [x] Accounts (email and password, via Better Auth), each person's data kept separate
- [x] Redesign: the app speaks the language of a text thread
- [x] Downloadable Mac app: sign in, pick a chat, done (no Terminal)
- [ ] Speaking practice that steers toward your weak spots
- [ ] Song and show recommendations at your level
- [ ] Later: WhatsApp, and other ways in for people who don't use a Mac

## Design files
`design/` has every screen (desktop and phone) as editable SVGs for Figma, plus the logo, app icon and design system sheet. See `design/Cómo usar en Figma.txt`. To re-export after UI changes, run the app locally and `python3 design/export.py` (needs Playwright).
