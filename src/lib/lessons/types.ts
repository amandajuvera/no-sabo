import { z } from "zod";

// One exercise shape for all types (simpler for structured outputs than a union)
export const Exercise = z.object({
  type: z.enum(["choice", "fill", "rewrite"]).describe(
    "choice: pick the right option. fill: type the missing word(s) for ___. rewrite: rewrite the user's own sentence naturally (self-checked).",
  ),
  prompt: z.string().describe("For fill, include ___ where the answer goes. For rewrite, the user's original sentence."),
  options: z.array(z.string()).describe("choice only: 2-4 options; empty for other types"),
  answer: z.string().describe("For choice, must equal one option exactly"),
  accept: z.array(z.string()).describe("fill only: other correct answers; can be empty"),
  explanation: z.string().describe("One short sentence shown after answering"),
});
export type Exercise = z.infer<typeof Exercise>;

export const Lesson = z.object({
  title: z.string().describe("Short, friendly, e.g. 'Está vs. esta'"),
  why: z.string().describe("1-2 sentences tying this to what the user actually texted"),
  rule: z.string().describe("The idea in 2-4 plain sentences, no jargon dumps"),
  examples: z
    .array(z.object({ es: z.string() }))
    .describe("3 natural, casual example sentences in Spanish (no translations), ideally about the user's life"),
  exercises: z.array(Exercise).describe("4-5 exercises, mixing types, ending with one rewrite of their own sentence"),
  try_it: z.string().describe("One concrete thing to try next time they text this person"),
});
export type Lesson = z.infer<typeof Lesson>;

export type LessonInput = {
  struggle: { key: string; label: string; category: string; explanation: string | null };
  partnerLabel: string;
  evidence: { body: string; span: string; suggestion: string | null }[]; // the user's real messages
  otherSuggestions: string[]; // suggestions from other struggles (for distractors)
  reported: Exercise[]; // exercises the user said were wrong for this struggle: don't repeat them
};

// Bump when lesson prompts change, so cached lessons get rewritten
export const LESSON_VERSION = 2;

export interface LessonGenerator {
  name: string;
  generate(input: LessonInput): Promise<Lesson>;
}
