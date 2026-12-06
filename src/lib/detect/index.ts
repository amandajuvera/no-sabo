import type { ChatLine, Detector, Finding } from "./types";
import { claudeDetector } from "./claude";
import { mockDetector } from "./mock";

export * from "./types";

export function getDetector(): Detector {
  const which = process.env.DETECTOR ?? (process.env.ANTHROPIC_API_KEY ? "claude" : "mock");
  return which === "claude" ? claudeDetector() : mockDetector();
}

const MIN_CONFIDENCE = 0.6;

// Guard against model mistakes: never analyze the partner, and drop invented quotes
export function cleanFindings(findings: Finding[], lines: ChatLine[], trackedKeys: string[]): Finding[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const order = new Map(lines.map((l, i) => [l.id, i]));
  // A correct use counts if the struggle was already tracked, or was flagged
  // on an EARLIER message in this same batch ("cómo se dice appointment?" … "tengo una cita")
  const knownBefore = (f: Finding) =>
    trackedKeys.includes(f.key) ||
    findings.some(
      (g) => g.kind !== "correct_use" && g.key === f.key && (order.get(g.message_id) ?? Infinity) < (order.get(f.message_id) ?? -1),
    );
  return findings.filter((f) => {
    const msg = byId.get(f.message_id);
    return (
      msg &&
      msg.sender === "self" &&
      msg.body.includes(f.original_span) &&
      f.confidence >= MIN_CONFIDENCE &&
      (f.kind !== "correct_use" || knownBefore(f))
    );
  });
}
