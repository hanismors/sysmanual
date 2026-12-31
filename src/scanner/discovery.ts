import type { ProjectIndex } from "../config/schema.js";
import type { SourceAdapter } from "../source/types.js";
import {
  buildFeatureModulesFromClues,
  extractFeatureCluesFromFile,
  isScannableCodeFile,
  type FeatureClue,
} from "./featureExtractor.js";
import { redactSecrets } from "./filter.js";

const MANIFEST_FILENAMES = new Set([
  "composer.json",
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "go.mod",
  "cargo.toml",
  "pom.xml",
  "gemfile",
  "build.gradle",
  "pubspec.yaml",
  "readme.md",
]);

const ROUTE_PATH_HINTS = [
  /(^|\/)routes\//i,
  /(^|\/)router\./i,
  /(^|\/)urls\.py$/i,
  /(^|\/)app\/.*\/page\.(tsx?|jsx?|vue|svelte)$/i,
  /(^|\/)pages\//i,
  /(^|\/)views\//i,
  /(^|\/)controllers\//i,
  /(^|\/)sidebar|menu|nav/i,
];

export interface ScannedSnippet {
  path: string;
  content: string;
  redactedCount: number;
}

export interface DiscoverySnapshot {
  sourceDescription: string;
  totalFiles: number;
  fileList: string[];
  manifestSnippets: ScannedSnippet[];
  routeSnippets: ScannedSnippet[];
  featureClues: FeatureClue[];
  totalRedactions: number;
}

export function isManifestFile(relPath: string): boolean {
  const base = relPath.split("/").pop()?.toLowerCase() ?? "";
  return MANIFEST_FILENAMES.has(base) && relPath.split("/").length <= 2;
}

export function isRouteOrNavHint(relPath: string): boolean {
  return ROUTE_PATH_HINTS.some((pattern) => pattern.test(relPath));
}

export async function scanProjectForDiscovery(
  adapter: SourceAdapter,
  options: {
    extraExcludes?: string[];
    maxFiles?: number;
    maxSnippetFiles?: number;
    maxScanFiles?: number;
    maxBytesPerFile?: number;
  } = {},
): Promise<DiscoverySnapshot> {
  const maxFiles = options.maxFiles ?? 400;
  const maxSnippetFiles = options.maxSnippetFiles ?? 12;
  const maxScanFiles = options.maxScanFiles ?? 120;
  const maxBytesPerFile = options.maxBytesPerFile ?? 16_000;

  const fileList = await adapter.listFiles({
    maxFiles,
    extraExcludes: options.extraExcludes,
  });

  const manifestCandidates = fileList.filter(isManifestFile).slice(0, 6);
  const routeCandidates = fileList.filter((f) => !isManifestFile(f) && isRouteOrNavHint(f));
  const otherCodeCandidates = fileList.filter(
    (f) => !isManifestFile(f) && !isRouteOrNavHint(f) && isScannableCodeFile(f),
  );
  const scanCandidates = [...routeCandidates, ...otherCodeCandidates].slice(0, maxScanFiles);

  let totalRedactions = 0;

  const readSafeSnippet = async (relPath: string): Promise<ScannedSnippet | null> => {
    try {
      const raw = await adapter.readFile(relPath, { maxBytes: maxBytesPerFile });
      const { text, redactedCount } = redactSecrets(raw);
      totalRedactions += redactedCount;
      return { path: relPath, content: text, redactedCount };
    } catch {
      return null;
    }
  };

  const manifestSnippets: ScannedSnippet[] = [];
  for (const file of manifestCandidates) {
    const snippet = await readSafeSnippet(file);
    if (snippet) manifestSnippets.push(snippet);
  }

  const routeSnippets: ScannedSnippet[] = [];
  const featureClues: FeatureClue[] = [];
  const routeCandidateSet = new Set(routeCandidates.slice(0, maxSnippetFiles));

  for (const file of scanCandidates) {
    const snippet = await readSafeSnippet(file);
    if (!snippet) continue;
    if (routeCandidateSet.has(file)) {
      routeSnippets.push(snippet);
    }
    featureClues.push(...extractFeatureCluesFromFile(snippet.path, snippet.content));
  }

  return {
    sourceDescription: adapter.describe(),
    totalFiles: fileList.length,
    fileList,
    manifestSnippets,
    routeSnippets,
    featureClues,
    totalRedactions,
  };
}

function detectStack(snapshot: DiscoverySnapshot): string[] {
  const stack = new Set<string>();
  const lowerFiles = snapshot.fileList.map((f) => f.toLowerCase());

  const hasFile = (predicate: (f: string) => boolean): boolean => lowerFiles.some(predicate);

  if (hasFile((f) => f === "artisan" || f.endsWith("/artisan"))) stack.add("Laravel");
  if (hasFile((f) => f.endsWith(".php"))) stack.add("PHP");
  if (hasFile((f) => f.endsWith(".vue"))) stack.add("Vue");
  if (hasFile((f) => f.endsWith(".tsx") || f.endsWith(".jsx"))) stack.add("React");
  if (hasFile((f) => f.endsWith(".svelte"))) stack.add("Svelte");
  if (hasFile((f) => f.endsWith(".ts"))) stack.add("TypeScript");
  if (hasFile((f) => f.endsWith(".py"))) stack.add("Python");
  if (hasFile((f) => f.endsWith(".go"))) stack.add("Go");
  if (hasFile((f) => f.endsWith(".html") || f.endsWith(".htm"))) stack.add("HTML");
  if (hasFile((f) => f.startsWith("next.config."))) stack.add("Next.js");
  if (hasFile((f) => f.startsWith("nuxt.config."))) stack.add("Nuxt");
  if (hasFile((f) => f.startsWith("vite.config."))) stack.add("Vite");

  for (const manifest of snapshot.manifestSnippets) {
    const base = manifest.path.split("/").pop()?.toLowerCase();
    if (base === "package.json") {
      try {
        const pkg = JSON.parse(manifest.content) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };
        if (deps.next) stack.add("Next.js");
        if (deps.nuxt) stack.add("Nuxt");
        if (deps.react) stack.add("React");
        if (deps.vue) stack.add("Vue");
        if (deps.express) stack.add("Express");
        if (deps.nestjs || deps["@nestjs/core"]) stack.add("NestJS");
        if (deps.vite) stack.add("Vite");
        if (deps.tailwindcss) stack.add("Tailwind CSS");
      } catch {
        // Ignore truncated/non-JSON manifest snippets during auto detection.
      }
    }
    if (base === "composer.json") {
      try {
        const composer = JSON.parse(manifest.content) as { require?: Record<string, string> };
        const req = composer.require ?? {};
        if (req["laravel/framework"]) stack.add("Laravel");
        if (req["symfony/framework-bundle"]) stack.add("Symfony");
      } catch {
        // Ignore truncated/non-JSON manifest snippets during auto detection.
      }
    }
  }

  return Array.from(stack);
}

export function buildAutoIndex(projectName: string, snapshot: DiscoverySnapshot): ProjectIndex {
  const modules = buildFeatureModulesFromClues(snapshot.featureClues, snapshot.fileList);

  return {
    generatedAt: new Date().toISOString(),
    projectName,
    detectedStack: detectStack(snapshot),
    summary:
      "Auto-indexed user-facing modules and functions from routes, handlers, and page headings (no AI used). Edit index.json or run with --mode api / --mode bundle to refine.",
    modules,
  };
}
