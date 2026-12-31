import { writeFile } from "node:fs/promises";
import { type ProjectIndex, ProjectIndexSchema } from "../config/schema.js";
import { type ManualDraft, ManualDraftSchema } from "../doc/schema.js";

export function extractJsonFromText(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Could not find valid JSON in AI response.");
  }
}

export function parseManualDraftReply(rawText: string): ManualDraft {
  const parsed = extractJsonFromText(rawText);
  return ManualDraftSchema.parse(parsed);
}

export function parseProjectIndexReply(rawText: string): ProjectIndex {
  const parsed = extractJsonFromText(rawText);
  return ProjectIndexSchema.parse(parsed);
}

export async function writePromptBundleFile(outputPath: string, title: string, prompt: string, nextCommandHint: string): Promise<void> {
  const content = [
    `# ${title}`,
    "",
    "## How to use this bundle",
    "1. Upload or paste everything below the line into your AI chat (Gemini, ChatGPT, Claude, etc.).",
    "2. Save the JSON reply to a file (for example, `reply.json`).",
    `3. Run: \`${nextCommandHint}\``,
    "",
    "---",
    "",
    prompt,
    "",
  ].join("\n");

  await writeFile(outputPath, content, "utf8");
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "manual";
}
