// Scores the detector against fixtures/answer_key.json.
// Usage: npm run eval            (uses DETECTOR / ANTHROPIC_API_KEY from .env.local)
//        DETECTOR=claude npm run eval
import { readFileSync } from "node:fs";
import { parseWhatsApp, stampToIso } from "../src/lib/whatsapp";
import { getDetector, cleanFindings, type ChatLine, type Finding } from "../src/lib/detect";

const BATCH = 60;
const SELF = "Amanda";

type Expected = { time: string; span: string; kind: string; key: string };
type Trap = { time: string; span: string; why: string };

const key = JSON.parse(readFileSync("fixtures/answer_key.json", "utf8"));
const expected: Expected[] = key.expected;
const traps: Trap[] = key.should_not_flag.filter((t: Trap) => t.time !== "any");

const { messages } = parseWhatsApp(readFileSync("fixtures/sample_chat.txt", "utf8"));
const all: ChatLine[] = messages.map((m, i) => ({
  id: `m${i + 1}`,
  sender: m.sender === SELF ? "self" : "partner",
  sentAt: m.sentAt,
  body: m.body,
}));

async function main() {
  const detector = getDetector();
  console.log(`Detector: ${detector.name}\n`);

  // Same order-dependent flow as the app: tracked keys grow as we go
  const tracked = new Set<string>();
  const found: (Finding & { sentAt: string })[] = [];
  for (let i = 0; i < all.length; i += BATCH) {
    const lines = all.slice(i, i + BATCH);
    const raw = await detector.detect(lines, [...tracked]);
    const clean = cleanFindings(raw, lines, [...tracked]);
    for (const f of clean) {
      found.push({ ...f, sentAt: lines.find((l) => l.id === f.message_id)!.sentAt });
      if (f.kind !== "correct_use") tracked.add(f.key);
    }
  }

  const sameMsg = (f: { sentAt: string }, time: string) => f.sentAt === stampToIso(time);
  const isMatch = (f: Finding & { sentAt: string }, e: Expected) =>
    sameMsg(f, e.time) && f.kind === e.kind && f.key === e.key;

  const hits = expected.filter((e) => found.some((f) => isMatch(f, e)));
  const misses = expected.filter((e) => !hits.includes(e));
  const extras = found.filter((f) => !expected.some((e) => isMatch(f, e)));
  const trapHits = traps.filter((t) =>
    found.some((f) => sameMsg(f, t.time) && (f.original_span.includes(t.span) || t.span.includes(f.original_span))),
  );

  const precision = found.length ? (found.length - extras.length) / found.length : 0;
  const recall = hits.length / expected.length;

  console.log(`Recall:     ${(recall * 100).toFixed(0)}%  (${hits.length}/${expected.length} expected findings caught)`);
  console.log(`Precision:  ${(precision * 100).toFixed(0)}%  (${found.length - extras.length}/${found.length} findings were expected)`);
  console.log(`Traps hit:  ${trapHits.length}/${traps.length}  (false positives on things that are fine)\n`);

  if (misses.length) {
    console.log("Missed:");
    for (const m of misses) console.log(`  - [${m.key}] "${m.span}"  (${m.time})`);
  }
  if (extras.length) {
    console.log("Unexpected (check by hand; some may be fair catches):");
    for (const f of extras) console.log(`  - [${f.key}] "${f.original_span}" → ${f.suggestion ?? "✓"}  (${f.sentAt})`);
  }
  if (trapHits.length) {
    console.log("Fell for traps:");
    for (const t of trapHits) console.log(`  - "${t.span}": ${t.why}`);
  }
}

main();
