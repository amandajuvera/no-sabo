# No Sabo

**Learn from the Spanish you already speak.** A Duolingo for heritage speakers: import your WhatsApp chats with family, and No Sabo finds the words you reach for in English, the spellings that trip you up and the grammar you avoid, then teaches you from your own sentences.

Code-switching isn't treated as a mistake. English is only flagged when it looks like the Spanish word was missing ("¿cómo se dice appointment?"), not when you switch for style.

## Run it on your Mac

```bash
git clone https://github.com/amandajuvera/no-sabo.git && cd no-sabo
bash setup-mac.sh
```
It installs Postgres and dependencies, asks for your Anthropic API key, starts the app and opens **Conectar**, where you pick who you text in Spanish (names come from your Contacts). New texts sync whenever you open the app. Terminal needs **Full Disk Access** so the app can read Messages.

The interface and lessons are in Spanish, for immersion.

## Stack
Next.js 16 (App Router, TypeScript, React 19) · Postgres + Drizzle ORM · Claude for detection · Tailwind

## Run it locally

```bash
npm install
cp .env.example .env.local      # set DATABASE_URL (Neon/Supabase free tier, or local Postgres)
npm run db:migrate              # create the tables
npm run dev                     # http://localhost:3000
```

Click **"Try it with a sample chat"** on the home page to see the full flow.

- `DETECTOR=mock` (default with no API key) replays `fixtures/answer_key.json`. It works offline but only for the sample chat.
- `DETECTOR=claude` + `ANTHROPIC_API_KEY` runs the real detector on any chat.

## Deploying (Vercel)

Import the repo on Vercel and attach a Neon Postgres database from the project's **Storage** tab. `vercel.json` runs `npm run vercel-build`, which applies the migrations in `drizzle/` before `next build`, so the tables are created on deploy. After changing `src/db/schema.ts`, run `npm run db:generate` and commit the new migration.

## How it works

```
WhatsApp .txt ──► parser (runs in browser to pick "which one is you", then on server)
              ──► messages table (deduped, so re-importing is safe)
              ──► detector, in time order, 60 messages per batch
                   • only YOUR messages are analyzed; partner messages are context
                   • gets your tracked struggles, so it can spot correct uses (= progress)
              ──► cleanFindings: drop low-confidence results, invented quotes, partner messages
              ──► struggles (+ mastery) and struggle_occurrences (the evidence)
              ──► dashboard
```

Mastery: an error or gap means −0.2 and review again soon. A correct use means +0.15 and the review interval doubles.

| Path | What |
|---|---|
| `src/lib/whatsapp.ts` | Parser for iPhone and Android exports, any date locale, multi-line messages |
| `src/lib/detect/prompt.ts` | The detection prompt: heritage-speaker rules and the struggle taxonomy |
| `src/lib/detect/` | Claude detector, mock detector, `cleanFindings` guardrails |
| `src/lib/importChat.ts` | Import, batched analysis, mastery updates |
| `src/db/schema.ts` | Tables |
| `src/app/` | Upload page, dashboard, server actions |
| `fixtures/` | Sample chat + hand-labeled answer key (29 findings, 11 traps) |
| `scripts/eval.ts` | Scores the detector against the answer key |
| `src/lib/imessage.ts` | Reads one chosen chat (+ Contacts names) from Messages on the Mac |
| `src/lib/lessons/` | Lesson generator (Claude / offline) and spaced repetition |
| `src/app/api/ingest/` | Token-protected endpoint for the optional CLI sync |
| `mac-sync/` | Optional CLI sync + fake `chat.db` and Contacts for testing |

## Tests and evals

```bash
npm test                          # parser tests
DETECTOR=claude npm run eval      # recall / precision / traps against the answer key
```

The traps are things a careless detector flags wrongly. Examples: "esta mañana" (correct, *esta* means "this"), "landlord" (Mamá uses it too, so it's family vocabulary), whole English sentences, "checar", "xq".

## Roadmap
- [x] Week 1: import, detect, dashboard
- [x] iMessage sync for Mac
- [x] In-app iMessage connect (no terminal), Spanish interface
- [x] Mini lessons from your own sentences + spaced repetition
- [ ] Interests quiz to personalize examples, **auth** (currently one demo user)
- [ ] Week 3: speaking practice (OpenAI Realtime) that steers toward your weak spots
- [ ] Week 4: song/show recommendations (Spotify, TMDB)
- [ ] Move analysis to a background job (Inngest) for very long chats
