import { z } from "zod";

export const Finding = z.object({
  message_id: z.string(),
  kind: z.enum(["error", "gap", "correct_use"]),
  category: z.enum(["vocab_gap", "spelling", "accent", "grammar", "register"]),
  key: z.string().describe('Taxonomy key, e.g. "accent:esta", "vocab:deadline"'),
  label: z.string().describe("Short name, in Spanish"),
  original_span: z.string().describe("EXACT substring of the message"),
  suggestion: z.string().nullable().describe("Natural Spanish; null for correct_use"),
  explanation: z.string().describe("One short, kind sentence in simple Spanish"),
  confidence: z.number().min(0).max(1),
});
export type Finding = z.infer<typeof Finding>;

export const DetectionResult = z.object({ findings: z.array(Finding) });
export type DetectionResult = z.infer<typeof DetectionResult>;

// What the detector sees. `id` is a short batch-local id (m1, m2...) to save tokens.
export type ChatLine = {
  id: string;
  sender: "self" | "partner";
  sentAt: string;
  body: string;
};

export interface Detector {
  name: string;
  detect(lines: ChatLine[], trackedKeys: string[]): Promise<Finding[]>;
}
