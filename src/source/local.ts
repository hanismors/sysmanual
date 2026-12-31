import { open, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { isIgnoredRelativePath, normalizeRelativePath } from "../scanner/filter.js";
import type { SourceAdapter } from "./types.js";

const DEFAULT_MAX_FILES = 500;
const DEFAULT_MAX_BYTES = 64 * 1024;

export class LocalSourceAdapter implements SourceAdapter {
  private readonly rootDir: string;

  constructor(rootPath: string) {
    this.rootDir = path.resolve(rootPath);
  }

  describe(): string {
    return `local:${this.rootDir}`;
  }

  private resolveSafe(relativePath: string): { normalized: string; absolute: string } {
    const normalized = normalizeRelativePath(relativePath);
    const absolute = path.resolve(this.rootDir, normalized);
    const relativeCheck = path.relative(this.rootDir, absolute);
    if (relativeCheck.startsWith("..") || path.isAbsolute(relativeCheck)) {
      throw new Error(`Path escapes project root: ${relativePath}`);
    }
    return { normalized, absolute };
  }

  async listFiles(options: { maxFiles?: number; extraExcludes?: string[] } = {}): Promise<string[]> {
    const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
    const extraExcludes = options.extraExcludes ?? [];
    const results: string[] = [];

    const walk = async (dir: string): Promise<void> => {
      if (results.length >= maxFiles) return;
      const entries = await readdir(dir, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of entries) {
        if (results.length >= maxFiles) break;
        if (entry.isSymbolicLink()) continue;

        const fullPath = path.join(dir, entry.name);
        const rel = path.relative(this.rootDir, fullPath).replace(/\\/g, "/");
        if (isIgnoredRelativePath(rel, extraExcludes)) continue;

        if (entry.isDirectory()) {
          await walk(fullPath);
        } else if (entry.isFile()) {
          results.push(rel);
        }
      }
    };

    const rootStat = await stat(this.rootDir);
    if (!rootStat.isDirectory()) {
      throw new Error(`Local path is not a directory: ${this.rootDir}`);
    }

    await walk(this.rootDir);
    return results;
  }

  async readFile(relativePath: string, options: { maxBytes?: number } = {}): Promise<string> {
    const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    const { normalized, absolute } = this.resolveSafe(relativePath);
    if (isIgnoredRelativePath(normalized)) {
      throw new Error(`Refusing to read ignored or sensitive file: ${normalized}`);
    }

    const handle = await open(absolute, "r");
    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        throw new Error(`Not a regular file: ${normalized}`);
      }
      const bytesToRead = Math.min(info.size, maxBytes);
      const buffer = Buffer.alloc(bytesToRead);
      const { bytesRead } = await handle.read(buffer, 0, bytesToRead, 0);
      const content = buffer.subarray(0, bytesRead).toString("utf8");
      if (info.size > maxBytes) {
        return `${content}\n/* [TRUNCATED: exceeded ${maxBytes} bytes] */`;
      }
      return content;
    } finally {
      await handle.close();
    }
  }
}
