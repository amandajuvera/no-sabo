// Offline detector for development: replays fixtures/answer_key.json.
// Only produces findings for the sample chat, but exercises the whole pipeline with no API key.
import { readFileSync } from "node:fs";
import path from "node:path";
import { stampToIso } from "../whatsapp";
import type { Detector, Finding } from "./types";

type KeyEntry = {
  time: string; span: string; kind: Finding["kind"]; key: string; suggestion: string | null; note?: string;
};

const CATEGORY: Record<string, Finding["category"]> = {
  vocab: "vocab_gap", spelling: "spelling", accent: "accent", grammar: "grammar", register: "register",
};

const LABELS: Record<string, string> = {
  "accent:esta": "esta vs. está",
  "accent:mas": "mas vs. más",
  "accent:preterite": "Past-tense accents (llegue vs. llegué)",
  "spelling:b_v": "b vs. v",
  "spelling:ll_y": "ll vs. y",
  "spelling:h": "The silent h",
  "spelling:s_c_z": "s vs. c vs. z",
  "grammar:subjunctive": "Subjunctive after cuando",
  "grammar:preterite_imperfect": "Preterite vs. imperfect",
  "grammar:ser_estar": "Ser vs. estar",
  "grammar:gender_agreement": "Noun gender (el problema)",
  "register:formal_email": "Writing to a professor (usted)",
};

function labelFor(key: string) {
  if (LABELS[key]) return LABELS[key];
  const [prefix, rest] = key.split(":");
  if (prefix === "vocab") return `How to say "${rest}"`;
  return rest.replace(/_/g, " / ").replace(/^./, (c) => c.toUpperCase());
}

export function mockDetector(): Detector {
  const file = path.join(process.cwd(), "fixtures", "answer_key.json");
  const expected: KeyEntry[] = JSON.parse(readFileSync(file, "utf8")).expected;

  return {
    name: "mock (answer key)",
    async detect(lines, trackedKeys) {
      const out: Finding[] = [];
      for (const e of expected) {
        const iso = stampToIso(e.time);
        const line = lines.find((l) => l.sender === "self" && l.sentAt === iso && l.body.includes(e.span));
        if (!line) continue;
        // Like the real detector, correct uses only count for struggles already known
        // (tracked, or found earlier in this batch; cleanFindings checks the latter)
        if (e.kind === "correct_use" && !trackedKeys.includes(e.key) && !out.some((o) => o.key === e.key)) continue;
        out.push({
          message_id: line.id,
          kind: e.kind,
          category: CATEGORY[e.key.split(":")[0]],
          key: e.key,
          label: labelFor(e.key),
          original_span: e.span,
          suggestion: e.suggestion,
          explanation: e.kind === "correct_use" ? "You used this correctly!" : `Try: ${e.suggestion}`,
          confidence: 0.9,
        });
      }
      return out;
    },
  };
}
