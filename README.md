# Sí Sé

**Aprende del español que ya hablas.** Sí Sé is a Spanish coach for heritage speakers: people who grew up with Spanish at home, understand it well, and text family in it, but have gaps.

It reads your iMessages with the person you text in Spanish (say, your mom), finds the words you reach for in English, the spellings that trip you up and the grammar you avoid, and turns them into two-minute lessons built from your own sentences. The whole app is in Spanish, for immersion.

**Spanglish isn't a mistake.** English is only flagged when it looks like the Spanish word was missing ("¿cómo se dice appointment?"), not when you switch for style. Everyday spoken Spanish ("me acuerdo cuando…", regional words) isn't "corrected" either.

## Run it on your Mac

```bash
git clone https://github.com/amandajuvera/no-sabo.git && cd no-sabo
bash setup-mac.sh
```

The script installs Postgres and dependencies, asks for your Anthropic API key, and installs **Sí Sé.app** in your Applications folder. It's a menu bar app (a speech bubble at the top right of your screen): it starts Sí Sé in the background and opens it in your browser. After setup you can close Terminal.

- **Open it later:** search "Sí Sé" in Spotlight, or turn on **Abrir al iniciar sesión** in its menu so it starts when you log in.
- **The menu:** Abrir Sí Sé, Reiniciar, Abrir al iniciar sesión, Ver registro (log at `~/Library/Logs/NoSabo.log`), Salir de Sí Sé.
- **Update:** `cd ~/no-sabo && git pull && bash setup-mac.sh`

**One permission:** the first time, macOS asks you to turn on **Sí Sé** in Privacy & Security, under Full Disk Access, so the app can read Messages. Then choose **Reiniciar** in its menu. (The app is only rebuilt when its own code changes, because a rebuild makes macOS ask again.)

Then, in the app:
1. **Create your account.** Your chats, lessons and progress belong to your account. The first account on a Mac takes over anything imported before accounts existed.
2. **Chats:** pick the person you text in Spanish. Names come from your Contacts, with a preview of the last message. Choose how far back to start.
3. **Lecciones:** up to 5 short lessons a day, weakest topics first, each built from a real message you sent.
4. **Mi español:** everything it found, with your original message, the natural version, and how often it came up.

New texts sync automatically whenever you open the app (or tap **Actualizar** on the Chats page).

## Privacy
- It reads **only the chat you pick**, on your Mac. Other chats are listed by name in the picker (locally) and never read.
- Only **your** messages are analyzed. The other person's messages are used as context; that's how it knows "landlord" is family vocabulary when your mom uses it too.
- Your messages are stored in a local Postgres database. They leave your Mac only to be analyzed by Claude.
- **Desconectar** stops syncing. "Borrar todos mis mensajes" on Mi español deletes everything.

## How it works

```
Messages (~/Library/Messages/chat.db, read-only)
  │  one chosen chat; names from Contacts; decodes newer macOS "attributedBody" text;
  │  skips tapbacks, attachments, group events
  ▼
messages table ── deduped, incremental by Messages row id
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
| `src/lib/imessage.ts` | Reads one chosen chat (+ Contacts names) from Messages on the Mac |
| `src/lib/imessageSync.ts` | Connect, sync now, auto-sync when the app opens |
| `src/lib/detect/prompt.ts` | The detection prompt: heritage-speaker rules and the struggle taxonomy |
| `src/lib/detect/` | Claude detector, offline mock detector, `cleanFindings` guardrails |
| `src/lib/importChat.ts` | Batched, time-ordered analysis and mastery updates |
| `src/lib/lessons/` | Lesson writer (Claude / offline), pre-writing, spaced repetition, feedback |
| `src/lib/relabel.ts` | One-time translation of labels saved before the app switched to Spanish |
| `src/lib/auth.ts` · `src/lib/session.ts` · `src/proxy.ts` | Accounts (Better Auth), the signed-in user, sign-in redirect |
| `src/components/ui.tsx` | Bubbles, the highlighter, logo |
| `src/db/schema.ts` · `drizzle/` | Tables and migrations |
| `src/app/` | Conectar, Lecciones, Mi español |
| `setup-mac.sh` | One-command install and update |
| `mac-app/` | Menu bar app (`main.swift`, built with `swiftc` by `build-app.sh`), `serve.sh` that it runs, icon |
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
npm run dev                     # http://localhost:3000   (or: DEV=1 bash setup-mac.sh, which skips the menu bar app)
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

## Hosted demo

The Vercel deploy (https://no-sabo.vercel.app) can't read anyone's Mac, so it offers a demo with the sample chat instead. `vercel.json` runs the database migrations before each build. Everyone signs in with their own account. The hosted site needs `BETTER_AUTH_SECRET` set in Vercel's environment variables.

## Roadmap
- [x] Find heritage-speaker struggles in real texts (detector + evals)
- [x] iMessage on Mac: connect from the app, auto-sync, names from Contacts
- [x] Spanish interface
- [x] Mini lessons from your own sentences, spaced repetition, report / dismiss
- [ ] Interests quiz so examples are about your life (sports, your major, music)
- [x] Accounts (email and password, via Better Auth), each person's data kept separate
- [x] Redesign: the app speaks the language of a text thread
- [x] Mac menu bar app, so you don't need Terminal to start it
- [ ] Speaking practice that steers toward your weak spots
- [ ] Song and show recommendations at your level
- [ ] Later: WhatsApp, and other ways in for people who don't use a Mac

## Design files
`design/` has every screen (desktop and phone) as editable SVGs for Figma, plus the logo, app icon and design system sheet. See `design/Cómo usar en Figma.txt`. To re-export after UI changes, run the app locally and `python3 design/export.py` (needs Playwright).
