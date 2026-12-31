import type { SourceAdapter } from "../source/types.js";
import { isIgnoredRelativePath, normalizeRelativePath, redactSecrets } from "./filter.js";
import type { ScannedSnippet } from "./discovery.js";

export interface ExtractionResult {
  snippets: ScannedSnippet[];
  skipped: Array<{ path: string; reason: string }>;
  totalBytes: number;
  totalRedactions: number;
}

export async function extractScopedFiles(
  adapter: SourceAdapter,
  targetPaths: string[],
  options: {
    extraExcludes?: string[];
    maxFiles?: number;
    maxBytesPerFile?: number;
    maxTotalBytes?: number;
  } = {},
): Promise<ExtractionResult> {
  const maxFiles = options.maxFiles ?? 25;
  const maxBytesPerFile = options.maxBytesPerFile ?? 24_000;
  const maxTotalBytes = options.maxTotalBytes ?? 140_000;
  const extraExcludes = options.extraExcludes ?? [];

  const uniquePaths: string[] = [];
  const seen = new Set<string>();
  const skipped: Array<{ path: string; reason: string }> = [];

  for (const raw of targetPaths) {
    let normalized: string;
    try {
      normalized = normalizeRelativePath(raw);
    } catch {
      skipped.push({ path: raw, reason: "unsafe path" });
      continue;
    }
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);

    if (isIgnoredRelativePath(normalized, extraExcludes)) {
      skipped.push({ path: normalized, reason: "ignored or sensitive file" });
      continue;
    }
    uniquePaths.push(normalized);
  }

  const snippets: ScannedSnippet[] = [];
  let totalBytes = 0;
  let totalRedactions = 0;

  for (const relPath of uniquePaths) {
    if (snippets.length >= maxFiles) {
      skipped.push({ path: relPath, reason: `exceeded maxFiles (${maxFiles})` });
      continue;
    }
    if (totalBytes >= maxTotalBytes) {
      skipped.push({ path: relPath, reason: `exceeded maxTotalBytes (${maxTotalBytes})` });
      continue;
    }

    const remainingBudget = Math.min(maxBytesPerFile, maxTotalBytes - totalBytes);
    try {
      const raw = await adapter.readFile(relPath, { maxBytes: remainingBudget });
      const { text, redactedCount } = redactSecrets(raw);
      const byteSize = Buffer.byteLength(text, "utf8");
      totalBytes += byteSize;
      totalRedactions += redactedCount;
      snippets.push({ path: relPath, content: text, redactedCount });
    } catch (err: unknown) {
      skipped.push({
        path: relPath,
        reason: err instanceof Error ? err.message : "read failed",
      });
    }
  }

  return {
    snippets,
    skipped,
    totalBytes,
    totalRedactions,
  };
}
