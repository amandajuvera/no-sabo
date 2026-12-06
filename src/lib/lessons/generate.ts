import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { Lesson, type LessonGenerator, type LessonInput } from "./types";

export function getLessonGenerator(): LessonGenerator {
  const which = process.env.DETECTOR ?? (process.env.ANTHROPIC_API_KEY ? "claude" : "mock");
  return which === "claude" ? claudeLessons() : mockLessons();
}

const SYSTEM = `
You write short, warm mini lessons for a heritage Spanish speaker: someone who grew up with
Spanish at home, understands it well and texts family in it, but has specific gaps.

Rules:
- Build the lesson around the user's REAL messages (given below). Quote them in "why" and use
  their own sentence for the final "rewrite" exercise.
- Match the register and dialect visible in their messages (casual texting, the family's regional
  Spanish). Never "correct" regional words or Spanglish that isn't the struggle being taught.
- Assume strong comprehension: skip beginner basics, focus on the exact gap.
- Keep it short: the whole lesson should take about 2 minutes.
- Exercises: 4-5 total. Mix choice and fill, and end with a rewrite of one of their messages.
  For choice, "answer" must match one option exactly. For fill, put ___ in the prompt.
- Accents matter: when the struggle is about accents or spelling, answers must be exact.
- LANGUAGE: the app is fully in Spanish for immersion. Write EVERYTHING (title, why, rule,
  examples, exercises, explanations, try_it) in simple, casual, warm Spanish (tú). Short
  sentences, everyday words. No English translations anywhere.

Be accurate about real, spoken Spanish (this matters most):
- Teach only what a native speaker from the family's region would actually notice as wrong in
  casual texting. Do NOT treat as errors things natives commonly say in everyday speech, e.g.
  "me acuerdo cuando…" (without "de"), queísmo/dequeísmo, leísmo, "habían muchos", "más mejor"
  in jokes, regional vocabulary. If the flagged item is one of these, say plainly that both are
  normal and that the other form is more formal, and make no exercise that marks the casual form wrong.
- Never use absolutes like "siempre" or "nunca" unless the rule truly has no exceptions.
- Fill-in blanks must have exactly ONE natural answer. Never blank out a word that could also
  be left out. Put every acceptable variant in "accept".
- In choice exercises, exactly one option may sound right to a native speaker.
- Double-check every answer before returning.
- Explanations are one friendly sentence. No lecturing.
`.trim();

function userPrompt(i: LessonInput) {
  const ev = i.evidence
    .map((e, n) => `${n + 1}. "${e.body}"\n   flagged: "${e.span}"${e.suggestion ? ` → better: "${e.suggestion}"` : ""}`)
    .join("\n");
  const reported = i.reported.length
    ? `\n\nThe user reported these earlier exercises as WRONG. Don't repeat them or their mistake:\n${i.reported
        .map((r) => `- [${r.type}] "${r.prompt}" → "${r.answer}" (${r.explanation})`)
        .join("\n")}`
    : "";
  return `Struggle: ${i.struggle.label} (${i.struggle.key}, category ${i.struggle.category})
${i.struggle.explanation ? `Note: ${i.struggle.explanation}\n` : ""}They text: ${i.partnerLabel}

The user's real messages showing this:
${ev}${reported}`;
}

function claudeLessons(): LessonGenerator {
  const client = new Anthropic();
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  const format = zodOutputFormat(Lesson);
  return {
    name: `claude (${model})`,
    async generate(input) {
      const res = await client.messages.parse({
        model,
        max_tokens: 8000,
        system: SYSTEM,
        output_config: { format },
        messages: [{ role: "user", content: userPrompt(input) }],
      });
      const lesson = Lesson.parse(res.parsed_output);
      return fixChoices(lesson);
    },
  };
}

// Guard: a choice exercise whose answer isn't among its options can't be answered
function fixChoices(l: Lesson): Lesson {
  return {
    ...l,
    exercises: l.exercises.filter((e) => e.type !== "choice" || e.options.includes(e.answer)),
  };
}

// ---------- offline lessons (demo / no API key): built from the evidence alone ----------

const RULES: Record<string, string> = {
  vocab_gap: "Esta palabra te salió en inglés. Aquí está la palabra de todos los días en español, para que la tengas lista la próxima vez.",
  accent: "Estos acentos no son decoración: sin ellos es otra palabra, con otro significado.",
  spelling: "Estas letras suenan igual, por eso es fácil confundirlas al escribir. Cada palabra tiene su forma fija.",
  grammar: "Esta construcción le suena un poquito rara a un nativo. El cambio es chiquito y sale todo el tiempo.",
  register: "El español cambia según con quién hablas. Con profes y gente mayor, el usted y un tono más formal muestran respeto.",
};

function mockLessons(): LessonGenerator {
  return {
    name: "mock",
    async generate(i) {
      // For testing: pretend to be as slow as a real model
      const delay = Number(process.env.NOSABO_MOCK_DELAY_MS || 0);
      if (delay) await new Promise((r) => setTimeout(r, delay));
      const ev = i.evidence.filter((e) => e.suggestion);
      const first = ev[0] ?? i.evidence[0];
      const isGap = i.struggle.category === "vocab_gap";
      const exercises: Lesson["exercises"] = [];

      for (const e of ev.slice(0, 2)) {
        const right = e.suggestion!;
        const wrongs = isGap
          ? i.otherSuggestions.filter((s) => s !== right).slice(0, 2)
          : [e.span];
        const options = [right, ...wrongs].sort((a, b) => a.localeCompare(b));
        exercises.push({
          type: "choice",
          prompt: isGap ? `¿Cómo se dice “${e.span}” en español?` : `¿Cuál está bien? “${e.body}”`,
          options,
          answer: right,
          accept: [],
          explanation: `Así se dice: “${right}”.`,
        });
      }
      for (const e of ev.slice(0, 2)) {
        if (!e.body.includes(e.span)) continue;
        exercises.push({
          type: "fill",
          prompt: e.body.replace(e.span, "___"),
          options: [],
          answer: e.suggestion!,
          accept: [],
          explanation: `Aquí va “${e.suggestion}”.`,
        });
      }
      if (first?.suggestion && first.body.includes(first.span)) {
        exercises.push({
          type: "rewrite",
          prompt: first.body,
          options: [],
          answer: first.body.replace(first.span, first.suggestion),
          accept: [],
          explanation: "Compara tu versión con esta.",
        });
      }

      return {
        title: i.struggle.label,
        why: first
          ? `Le escribiste a ${i.partnerLabel}: “${first.body}”. ${first.suggestion ? `Un nativo escribiría “${first.suggestion}”.` : ""}`
          : `Esto salió en tus mensajes con ${i.partnerLabel}.`,
        rule: RULES[i.struggle.category] ?? RULES.grammar,
        // Suggestions can cover more than the flagged words ("el insurance" → "el seguro"),
        // so splicing them into the message would garble it: show the natural phrase itself
        examples: [...new Set(ev.map((e) => e.suggestion!))].slice(0, 3).map((es) => ({ es })),
        exercises,
        try_it: first?.suggestion
          ? `La próxima vez que le escribas a ${i.partnerLabel}, intenta usar “${first.suggestion}”.`
          : `La próxima vez que le escribas a ${i.partnerLabel}, fíjate en esto.`,
      };
    },
  };
}
