import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { DetectionResult, type Detector } from "./types";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt";

// Forcing a tool call is a reliable way to get JSON that matches the schema
const inputSchema = z.toJSONSchema(DetectionResult) as Anthropic.Tool.InputSchema;

export function claudeDetector(): Detector {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

  return {
    name: `claude (${model})`,
    async detect(lines, trackedKeys) {
      const res = await client.messages.create({
        model,
        max_tokens: 8000,
        system: SYSTEM_PROMPT,
        tools: [{ name: "report_findings", description: "Report findings for this chat chunk", input_schema: inputSchema }],
        tool_choice: { type: "tool", name: "report_findings" },
        messages: [{ role: "user", content: buildUserPrompt(lines, trackedKeys) }],
      });
      const block = res.content.find((b) => b.type === "tool_use");
      if (!block || block.type !== "tool_use") return [];
      const parsed = DetectionResult.safeParse(block.input);
      if (!parsed.success) {
        console.warn("Detector returned invalid output", parsed.error.issues.slice(0, 3));
        return [];
      }
      return parsed.data.findings;
    },
  };
}
