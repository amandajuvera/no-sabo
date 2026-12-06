import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { DetectionResult, type Detector } from "./types";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt";

// Structured outputs: the API guarantees the reply matches the DetectionResult schema
const format = zodOutputFormat(DetectionResult);

export function claudeDetector(): Detector {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

  return {
    name: `claude (${model})`,
    async detect(lines, trackedKeys) {
      let res;
      try {
        res = await client.messages.parse({
          model,
          max_tokens: 16000,
          system: SYSTEM_PROMPT,
          output_config: { format },
          messages: [{ role: "user", content: buildUserPrompt(lines, trackedKeys) }],
        });
      } catch (e) {
        // API errors (bad key, overloaded) should stop the import; a reply that fails
        // local validation (e.g. confidence 1.2) just skips this batch
        if (e instanceof Anthropic.APIError) throw e;
        console.warn("Detector output failed validation; skipping batch", e);
        return [];
      }
      if (res.stop_reason === "max_tokens") console.warn("Detector output was cut off (max_tokens)");
      // Re-validate: the schema's numeric bounds aren't enforced by the API
      const parsed = DetectionResult.safeParse(res.parsed_output);
      if (!parsed.success) {
        console.warn("Detector returned invalid output", parsed.error.issues.slice(0, 3));
        return [];
      }
      return parsed.data.findings;
    },
  };
}
