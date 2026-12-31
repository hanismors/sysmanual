const DEFAULT_IGNORED_DIRS = new Set([
  ".git",
  ".hg",
  ".svn",
  ".idea",
  ".vscode",
  "node_modules",
  "vendor",
  "storage",
  "logs",
  "log",
  "tmp",
  "temp",
  "cache",
  ".cache",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  ".terraform",
  ".sysmanual",
]);

const IGNORED_FILE_PATTERNS: RegExp[] = [
  /^\.env($|\.)/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /\.jks$/i,
  /\.crt$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /credentials/i,
  /(^|[._-])secrets?([._-]|$)/i,
  /\.sqlite3?$/i,
  /\.db$/i,
  /\.log$/i,
  /\.lock$/i,
  /package-lock\.json$/i,
  /yarn\.lock$/i,
  /pnpm-lock\.yaml$/i,
  /composer\.lock$/i,
  /\.min\.(js|css)$/i,
  /\.map$/i,
  /\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|tar|gz|7z|rar|mp4|mp3|wav|woff2?|ttf|eot|exe|dll|so|dylib|bin)$/i,
];

const SECRET_REDACTION_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  {
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: "[REDACTED_PRIVATE_KEY]",
  },
  {
    pattern: /\b(sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
    replacement: "[REDACTED_API_KEY]",
  },
  {
    pattern: /((?:api[_-]?key|secret|password|passwd|access[_-]?token|auth[_-]?token|db[_-]?password|private[_-]?key)\s*[:=]\s*)(["'`]?)([^"'`\r\n]{6,})(\2)/gi,
    replacement: "$1$2[REDACTED]$4",
  },
];

export function normalizeRelativePath(rawPath: string): string {
  if (rawPath.includes("\0") || rawPath.includes("\n") || rawPath.includes("\r")) {
    throw new Error(`Unsafe path rejected: ${rawPath}`);
  }
  const slashNormalized = rawPath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
  const segments = slashNormalized.split("/").filter(Boolean);
  for (const seg of segments) {
    if (seg === "..") {
      throw new Error(`Path traversal rejected: ${rawPath}`);
    }
  }
  return segments.join("/");
}

export function isIgnoredRelativePath(rawPath: string, extraExcludes: string[] = []): boolean {
  let normalized: string;
  try {
    normalized = normalizeRelativePath(rawPath);
  } catch {
    return true;
  }
  if (!normalized) return false;

  const segments = normalized.split("/");
  const fileName = segments[segments.length - 1];

  for (const seg of segments.slice(0, -1)) {
    if (DEFAULT_IGNORED_DIRS.has(seg.toLowerCase())) {
      return true;
    }
  }
  if (DEFAULT_IGNORED_DIRS.has(fileName.toLowerCase())) {
    return true;
  }

  for (const pattern of IGNORED_FILE_PATTERNS) {
    if (pattern.test(fileName)) {
      return true;
    }
  }

  for (const rawRule of extraExcludes) {
    const rule = rawRule.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+|\/+$/g, "").toLowerCase();
    if (!rule) continue;
    const lowerPath = normalized.toLowerCase();
    if (lowerPath === rule || lowerPath.startsWith(`${rule}/`) || lowerPath.includes(`/${rule}/`)) {
      return true;
    }
    if (rule.startsWith("*.")) {
      const ext = rule.slice(1);
      if (lowerPath.endsWith(ext)) return true;
    }
  }

  return false;
}

export function redactSecrets(content: string): { text: string; redactedCount: number } {
  let redactedCount = 0;
  let text = content;
  for (const { pattern, replacement } of SECRET_REDACTION_PATTERNS) {
    text = text.replace(pattern, (...args) => {
      redactedCount += 1;
      return replacement.replace(/\$(\d+)/g, (_, index) => String(args[Number(index)] ?? ""));
    });
  }
  return { text, redactedCount };
}

export function getDefaultIgnoredDirs(): string[] {
  return Array.from(DEFAULT_IGNORED_DIRS);
}
