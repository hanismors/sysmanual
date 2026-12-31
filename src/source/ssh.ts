import { spawn } from "node:child_process";
import type { SshSourceConfig } from "../config/schema.js";
import { getDefaultIgnoredDirs, isIgnoredRelativePath, normalizeRelativePath } from "../scanner/filter.js";
import type { SourceAdapter } from "./types.js";

const DEFAULT_MAX_FILES = 500;
const DEFAULT_MAX_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 25_000;

export function posixSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function buildRemoteListCommand(remotePath: string, maxFiles: number): string {
  const safeLimit = Math.max(1, Math.min(2000, Math.floor(maxFiles)));
  const prunedDirs = getDefaultIgnoredDirs()
    .map((dir) => `-name ${posixSingleQuote(dir)}`)
    .join(" -o ");
  const root = posixSingleQuote(remotePath);
  return `find ${root} -maxdepth 8 \\( ${prunedDirs} \\) -prune -o -type f -print | head -n ${safeLimit}`;
}

export function buildRemoteReadCommand(remotePath: string, relativePath: string, maxBytes: number): string {
  const normalized = normalizeRelativePath(relativePath);
  if (!normalized) {
    throw new Error("Relative file path cannot be empty");
  }
  const safeMaxBytes = Math.max(1, Math.min(512 * 1024, Math.floor(maxBytes)));
  const trimmedRoot = remotePath.replace(/\/+$/, "");
  const fullRemotePath = `${trimmedRoot}/${normalized}`;
  return `head -c ${safeMaxBytes} -- ${posixSingleQuote(fullRemotePath)}`;
}

export class SshSourceAdapter implements SourceAdapter {
  private readonly config: SshSourceConfig;
  private readonly timeoutMs: number;

  constructor(config: SshSourceConfig, timeoutMs: number = DEFAULT_TIMEOUT_MS) {
    this.config = config;
    this.timeoutMs = timeoutMs;
  }

  describe(): string {
    return `ssh:${this.config.user}@${this.config.host}:${this.config.port}:${this.config.remotePath}`;
  }

  private buildSshArgs(remoteCommand: string): string[] {
    const args: string[] = [
      "-o", "BatchMode=yes",
      "-o", `StrictHostKeyChecking=${this.config.strictHostKeyChecking}`,
      "-o", "ConnectTimeout=10",
      "-p", String(this.config.port),
    ];
    if (this.config.keyPath) {
      args.push("-i", this.config.keyPath);
    }
    args.push(`${this.config.user}@${this.config.host}`, remoteCommand);
    return args;
  }

  private runReadOnly(remoteCommand: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn("ssh", this.buildSshArgs(remoteCommand), {
        stdio: ["ignore", "pipe", "pipe"],
      });

      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`SSH command timed out after ${this.timeoutMs}ms`));
      }, this.timeoutMs);

      child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
      child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));

      child.on("error", (err) => {
        clearTimeout(timer);
        reject(new Error(`Failed to run OpenSSH (ssh): ${err.message}`));
      });

      child.on("close", (code) => {
        clearTimeout(timer);
        const stdout = Buffer.concat(stdoutChunks).toString("utf8");
        const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
        if (code !== 0) {
          reject(new Error(`SSH exited with code ${code}: ${stderr || "connection or command failed"}`));
          return;
        }
        resolve(stdout);
      });
    });
  }

  async listFiles(options: { maxFiles?: number; extraExcludes?: string[] } = {}): Promise<string[]> {
    const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
    const extraExcludes = options.extraExcludes ?? [];
    const cmd = buildRemoteListCommand(this.config.remotePath, maxFiles * 2);
    const output = await this.runReadOnly(cmd);

    const prefix = `${this.config.remotePath.replace(/\/+$/, "")}/`;
    const files: string[] = [];

    for (const line of output.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const relRaw = trimmed.startsWith(prefix) ? trimmed.slice(prefix.length) : trimmed;
      let normalized: string;
      try {
        normalized = normalizeRelativePath(relRaw);
      } catch {
        continue;
      }
      if (!normalized || isIgnoredRelativePath(normalized, extraExcludes)) continue;
      files.push(normalized);
      if (files.length >= maxFiles) break;
    }

    return files.sort((a, b) => a.localeCompare(b));
  }

  async readFile(relativePath: string, options: { maxBytes?: number } = {}): Promise<string> {
    const normalized = normalizeRelativePath(relativePath);
    if (isIgnoredRelativePath(normalized)) {
      throw new Error(`Refusing to read ignored or sensitive file: ${normalized}`);
    }
    const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    const cmd = buildRemoteReadCommand(this.config.remotePath, normalized, maxBytes + 1);
    const output = await this.runReadOnly(cmd);
    if (Buffer.byteLength(output, "utf8") > maxBytes) {
      return `${output.slice(0, maxBytes)}\n/* [TRUNCATED: exceeded ${maxBytes} bytes] */`;
    }
    return output;
  }
}
