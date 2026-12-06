import "server-only";
// Struggles found before the app switched to Spanish have English labels. Translate them once.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, struggles } from "@/db";

const Out = z.object({
  items: z.array(z.object({ key: z.string(), label: z.string(), explanation: z.string() })),
});

export async function relabelInSpanish(userId: string) {
  const todo = await db
    .select({ id: struggles.id, key: struggles.key, label: struggles.label, explanation: struggles.explanation })
    .from(struggles)
    .where(and(eq(struggles.userId, userId), eq(struggles.labelsEs, false)));
  if (!todo.length) return;

  const useClaude = (process.env.DETECTOR ?? (process.env.ANTHROPIC_API_KEY ? "claude" : "mock")) === "claude";
  const translated = new Map<string, { label: string; explanation: string }>();

  if (useClaude) {
    try {
      const client = new Anthropic();
      const res = await client.messages.parse({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 8000,
        system:
          "Translate these short labels and explanations from a Spanish-learning app into simple, casual, warm Spanish (tú). Keep Spanish words and quoted examples as they are. Labels stay short (e.g. \"Subjuntivo después de cuando\", \"Cómo decir “deadline”\"). Return every key.",
        output_config: { format: zodOutputFormat(Out) },
        messages: [{ role: "user", content: JSON.stringify(todo.map(({ key, label, explanation }) => ({ key, label, explanation: explanation ?? "" }))) }],
      });
      for (const it of Out.parse(res.parsed_output).items) translated.set(it.key, it);
    } catch (e) {
      console.error("relabel failed; will retry next time", e);
      return;
    }
  }

  for (const t of todo) {
    const tr = translated.get(t.key);
    await db
      .update(struggles)
      .set({ labelsEs: true, ...(tr ? { label: tr.label, explanation: tr.explanation } : {}) })
      .where(eq(struggles.id, t.id));
  }
}
