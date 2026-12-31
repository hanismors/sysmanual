import type { ModuleEntry } from "../config/schema.js";

export interface FeatureClue {
  path: string;
  kind: "route" | "action" | "page";
  moduleHint: string;
  label: string;
  detail: string;
}

const CODE_EXTENSIONS = [
  ".php",
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".ts",
  ".tsx",
  ".vue",
  ".svelte",
  ".py",
  ".go",
  ".rb",
  ".java",
  ".kt",
  ".cs",
  ".html",
  ".htm",
  ".erb",
  ".twig",
];

const IGNORE_FOR_CLUES = [
  /(^|\/)tests?\//i,
  /(^|\/)__tests__\//i,
  /\.test\.[a-z]+$/i,
  /\.spec\.[a-z]+$/i,
  /\.d\.ts$/i,
  /(^|\/)migrations?\//i,
  /(^|\/)seeders?\//i,
  /(^|\/)factories\//i,
  /(^|\/)config\//i,
  /(^|\/)(vite|webpack|tailwind|postcss|eslint|prettier|jest|vitest|next|nuxt|babel)\.config\./i,
];

const GENERIC_FOLDER_WORDS = new Set([
  "src",
  "app",
  "http",
  "controllers",
  "controller",
  "routes",
  "route",
  "router",
  "pages",
  "page",
  "views",
  "view",
  "resources",
  "components",
  "component",
  "layouts",
  "layout",
  "modules",
  "module",
  "features",
  "feature",
  "handlers",
  "handler",
  "services",
  "service",
  "actions",
  "action",
  "api",
  "web",
  "v1",
  "v2",
  "v3",
  "admin",
  "public",
  "templates",
  "screens",
  "index",
  "main",
]);

const BOILERPLATE_METHODS = new Set([
  "constructor",
  "__construct",
  "__invoke",
  "__call",
  "__get",
  "__set",
  "middleware",
  "render",
  "setup",
  "mount",
  "mounted",
  "created",
  "beforemount",
  "updated",
  "unmounted",
  "computed",
  "watch",
  "main",
  "init",
  "tostring",
  "tojson",
  "valueof",
  "get",
  "set",
  "all",
  "find",
  "where",
  "map",
  "filter",
  "reduce",
  "helper",
  "format",
  "parse",
  "serialize",
  "deserialize",
  "transform",
  "validate",
  "authorize",
  "rules",
  "messages",
  "attributes",
  "boot",
  "registerservice",
  "up",
  "down",
  "run",
  "seed",
  "test",
  "describe",
  "it",
  "expect",
]);

const CRUD_VERB_MAP: Record<string, string> = {
  index: "View",
  list: "View",
  getall: "View",
  fetch: "View",
  show: "View",
  detail: "View",
  details: "View",
  view: "View",
  create: "Create",
  new: "Create",
  add: "Add",
  store: "Create",
  save: "Save",
  edit: "Edit",
  update: "Update",
  modify: "Update",
  destroy: "Delete",
  delete: "Delete",
  remove: "Delete",
  upload: "Upload",
  download: "Download",
  export: "Export",
  import: "Import",
  approve: "Approve",
  reject: "Reject",
  submit: "Submit",
  cancel: "Cancel",
  confirm: "Confirm",
  verify: "Verify",
  search: "Search",
  assign: "Assign",
  send: "Send",
  publish: "Publish",
  archive: "Archive",
  restore: "Restore",
  reset: "Reset",
  print: "Print",
  checkout: "Checkout",
  pay: "Pay",
};

const ACTION_VERBS_REGEX =
  /^(create|new|add|store|save|edit|update|delete|destroy|remove|view|show|list|get|fetch|upload|download|export|import|approve|reject|submit|cancel|confirm|verify|search|assign|send|publish|archive|restore|reset|print|login|logout|signin|signout|register|signup|change|forgot|pay|checkout)/i;

export function isScannableCodeFile(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  if (IGNORE_FOR_CLUES.some((pattern) => pattern.test(lower))) {
    return false;
  }
  return CODE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function splitWords(raw: string): string[] {
  return raw
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\.blade\.php$/i, "")
    .replace(/\.[^/.]+$/, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function titleCase(raw: string): string {
  return splitWords(raw)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function toKebabId(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "general"
  );
}

function singularize(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith("ies") && lower.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (lower.endsWith("sses") || lower.endsWith("shes") || lower.endsWith("ches") || lower.endsWith("xes")) {
    return word.slice(0, -2);
  }
  if (lower.endsWith("s") && !lower.endsWith("ss") && lower.length > 3) {
    return word.slice(0, -1);
  }
  return word;
}

function pluralize(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith("s") || lower.endsWith("data") || lower.endsWith("info") || lower.endsWith("auth")) {
    return word;
  }
  if (lower.endsWith("y") && !/[aeiou]y$/.test(lower)) {
    return `${word.slice(0, -1)}ies`;
  }
  return `${word}s`;
}

function cleanResourceName(raw: string): string {
  const cleaned = raw
    .replace(/Controller$/i, "")
    .replace(/Handler$/i, "")
    .replace(/Service$/i, "")
    .replace(/Repository$/i, "")
    .replace(/Resource$/i, "")
    .replace(/Page$/i, "")
    .replace(/View$/i, "")
    .replace(/Screen$/i, "")
    .replace(/Form$/i, "")
    .replace(/Modal$/i, "")
    .replace(/\.blade\.php$/i, "")
    .replace(/\.[^/.]+$/, "");
  const label = titleCase(cleaned);
  return label;
}

function normalizeModuleName(rawHint: string): string {
  const lower = rawHint.toLowerCase().trim();
  if (!lower) return "General";
  if (/^(auth|authentication|login|signin|sign-in|logout|register|signup|sign-up|password|forgot-password|reset-password|account)$/.test(lower)) {
    return "Authentication";
  }
  if (/^(home|landing|welcome|portfolio|hero|index|main)$/.test(lower)) {
    return "Home";
  }
  if (/^(dashboard|overview)$/.test(lower)) {
    return "Dashboard";
  }
  if (/^(setting|settings|config|preferences)$/.test(lower)) {
    return "Settings";
  }
  if (/^(profile|my-account)$/.test(lower)) {
    return "Profile";
  }
  if (/^(contact|contacts|inquiry|inquiries)$/.test(lower)) {
    return "Contact";
  }
  if (/^(about|bio|resume|cv)$/.test(lower)) {
    return "About";
  }
  const cleaned = cleanResourceName(rawHint);
  if (!cleaned || GENERIC_FOLDER_WORDS.has(cleaned.toLowerCase())) {
    return "General";
  }
  const words = cleaned.split(/\s+/);
  if (words.length === 1) {
    return pluralize(words[0]);
  }
  return cleaned;
}

function inferModuleFromPath(relPath: string): string {
  const segments = relPath.replace(/\\/g, "/").split("/").filter(Boolean);
  const fileName = segments[segments.length - 1] ?? "";
  const baseNoExt = fileName.replace(/\.blade\.php$/i, "").replace(/\.[^/.]+$/, "");

  const isIndexFile = /^(index|page|route|routes|web|api|controller|main|app)$/i.test(baseNoExt);
  if (!isIndexFile && !GENERIC_FOLDER_WORDS.has(baseNoExt.toLowerCase())) {
    const cleaned = cleanResourceName(baseNoExt);
    const words = cleaned.split(/\s+/);
    if (words.length >= 2 && ACTION_VERBS_REGEX.test(words[0])) {
      return normalizeModuleName(words.slice(1).join(" "));
    }
    if (cleaned) return normalizeModuleName(cleaned);
  }

  for (let i = segments.length - 2; i >= 0; i--) {
    const seg = segments[i];
    if (!GENERIC_FOLDER_WORDS.has(seg.toLowerCase()) && !seg.startsWith("[")) {
      return normalizeModuleName(seg);
    }
  }

  return "General";
}

function labelFromRoute(method: string, routePath: string): { moduleHint: string; label: string } | null {
  const upperMethod = method.toUpperCase();
  const cleanPath = routePath
    .split("?")[0]
    .replace(/^\/+|\/+$/g, "");
  const rawSegments = cleanPath.split("/").filter(Boolean);
  const nonParamSegments = rawSegments.filter(
    (s) => !s.startsWith(":") && !s.startsWith("{") && !s.startsWith("<") && !["api", "web", "v1", "v2", "v3", "admin"].includes(s.toLowerCase()),
  );

  if (nonParamSegments.length === 0) {
    if (cleanPath === "" || cleanPath === "/") {
      return { moduleHint: "Home", label: "View Home Page" };
    }
    return null;
  }

  const lastSeg = nonParamSegments[nonParamSegments.length - 1].toLowerCase();
  const firstSeg = nonParamSegments[0];
  const fullJoined = nonParamSegments.join("/").toLowerCase();
  const hasParamAfterFirst = rawSegments.length > 1 && rawSegments.slice(1).some((s) => s.startsWith(":") || s.startsWith("{") || s.startsWith("<"));

  if (/(^|\/)(login|signin|sign-in)$/.test(fullJoined)) {
    return { moduleHint: "Authentication", label: "User Login" };
  }
  if (/(^|\/)(logout|signout|sign-out)$/.test(fullJoined)) {
    return { moduleHint: "Authentication", label: "User Logout" };
  }
  if (/(^|\/)(register|signup|sign-up)$/.test(fullJoined)) {
    return { moduleHint: "Authentication", label: "Register Account" };
  }
  if (/(forgot|reset)[-_]?password/.test(fullJoined)) {
    return { moduleHint: "Authentication", label: "Reset Password" };
  }

  const moduleHint = normalizeModuleName(firstSeg);
  const singular = singularize(titleCase(firstSeg));
  const plural = pluralize(singular);

  if (nonParamSegments.length >= 2) {
    const actionWord = lastSeg.toLowerCase();
    const mappedVerb = CRUD_VERB_MAP[actionWord];
    if (mappedVerb) {
      return {
        moduleHint,
        label: mappedVerb === "View" && actionWord === "detail" ? `View ${singular} Details` : `${mappedVerb} ${singular}`,
      };
    }
    return {
      moduleHint,
      label: `${titleCase(lastSeg)} ${singular}`,
    };
  }

  if (upperMethod === "RESOURCE") {
    return { moduleHint, label: `Manage ${plural}` };
  }
  if (upperMethod === "POST") {
    return { moduleHint, label: `Create ${singular}` };
  }
  if (upperMethod === "PUT" || upperMethod === "PATCH") {
    return { moduleHint, label: `Update ${singular}` };
  }
  if (upperMethod === "DELETE") {
    return { moduleHint, label: `Delete ${singular}` };
  }
  if (hasParamAfterFirst) {
    return { moduleHint, label: `View ${singular} Details` };
  }
  return { moduleHint, label: `View ${plural}` };
}

function labelFromActionName(rawName: string, filePath: string): { moduleHint: string; label: string } | null {
  const lower = rawName.toLowerCase();
  if (lower.startsWith("_") || BOILERPLATE_METHODS.has(lower) || lower.length < 3) {
    return null;
  }

  const fileModule = inferModuleFromPath(filePath);
  const singular = singularize(fileModule === "General" ? "Item" : fileModule);
  const plural = pluralize(singular);

  if (lower === "login" || lower === "signin" || lower === "authenticate") {
    return { moduleHint: "Authentication", label: "User Login" };
  }
  if (lower === "logout" || lower === "signout") {
    return { moduleHint: "Authentication", label: "User Logout" };
  }
  if (lower === "register" || lower === "signup") {
    return { moduleHint: "Authentication", label: "Register Account" };
  }
  if (/resetpassword|forgotpassword/.test(lower)) {
    return { moduleHint: "Authentication", label: "Reset Password" };
  }

  if (CRUD_VERB_MAP[lower]) {
    const verb = CRUD_VERB_MAP[lower];
    if (lower === "index" || lower === "list" || lower === "getall") {
      return { moduleHint: fileModule, label: `${verb} ${plural}` };
    }
    if (lower === "show" || lower === "detail" || lower === "details") {
      return { moduleHint: fileModule, label: `View ${singular} Details` };
    }
    return { moduleHint: fileModule, label: `${verb} ${singular}` };
  }

  const words = splitWords(rawName);
  if (words.length >= 2 && ACTION_VERBS_REGEX.test(words[0])) {
    const firstVerb = CRUD_VERB_MAP[words[0].toLowerCase()] ?? titleCase(words[0]);
    const rest = words.slice(1).join(" ");
    const targetModule = normalizeModuleName(rest);
    const label = `${firstVerb} ${titleCase(rest)}`;
    return {
      moduleHint: targetModule === "General" ? fileModule : targetModule,
      label,
    };
  }

  return null;
}

function cleanHeadingText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\{\{[\s\S]*?\}\}/g, " ")
    .replace(/\{[\s\S]*?\}/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractFeatureCluesFromFile(relPath: string, content: string): FeatureClue[] {
  const clues: FeatureClue[] = [];
  const seen = new Set<string>();

  const pushClue = (clue: FeatureClue): void => {
    const key = `${clue.kind}|${clue.moduleHint.toLowerCase()}|${clue.label.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    clues.push(clue);
  };

  // 1. Laravel routes: Route::get('/orders', ...) and Route::resource('orders', ...)
  const laravelRouteRe = /Route::(get|post|put|patch|delete|any|resource|apiResource)\s*\(\s*['"]([^'"]+)['"]/gi;
  for (const match of content.matchAll(laravelRouteRe)) {
    const rawMethod = match[1].toLowerCase();
    const routePath = match[2];
    if (rawMethod === "resource" || rawMethod === "apiresource") {
      const resource = routePath.replace(/^\/+|\/+$/g, "").split("/").pop() ?? routePath;
      const moduleHint = normalizeModuleName(resource);
      const singular = singularize(titleCase(resource));
      pushClue({ path: relPath, kind: "route", moduleHint, label: `View ${pluralize(singular)}`, detail: `resource ${routePath}` });
      pushClue({ path: relPath, kind: "route", moduleHint, label: `Create ${singular}`, detail: `POST ${routePath}` });
      pushClue({ path: relPath, kind: "route", moduleHint, label: `Update ${singular}`, detail: `PUT ${routePath}` });
      pushClue({ path: relPath, kind: "route", moduleHint, label: `Delete ${singular}`, detail: `DELETE ${routePath}` });
      continue;
    }
    const mapped = labelFromRoute(rawMethod, routePath);
    if (mapped) {
      pushClue({ path: relPath, kind: "route", moduleHint: mapped.moduleHint, label: mapped.label, detail: `${rawMethod.toUpperCase()} ${routePath}` });
    }
  }

  // 2. Express / Fastify / Hono routes: router.post('/orders', ...) or app.get('/login', ...)
  const jsRouteRe = /\b(?:router|app|server)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
  for (const match of content.matchAll(jsRouteRe)) {
    const method = match[1].toUpperCase();
    const routePath = match[2];
    const mapped = labelFromRoute(method, routePath);
    if (mapped) {
      pushClue({ path: relPath, kind: "route", moduleHint: mapped.moduleHint, label: mapped.label, detail: `${method} ${routePath}` });
    }
  }

  // 3. Python Flask / FastAPI decorators: @app.post('/orders') or @router.get('/users')
  const pyRouteRe = /@(?:app|router|bp)\.(route|get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/gi;
  for (const match of content.matchAll(pyRouteRe)) {
    const method = match[1].toLowerCase() === "route" ? "GET" : match[1].toUpperCase();
    const routePath = match[2];
    const mapped = labelFromRoute(method, routePath);
    if (mapped) {
      pushClue({ path: relPath, kind: "route", moduleHint: mapped.moduleHint, label: mapped.label, detail: `${method} ${routePath}` });
    }
  }

  // 4. Django path('orders/', ...)
  const djangoRouteRe = /\bpath\s*\(\s*['"]([^'"]*)['"]\s*,/g;
  if (/urls\.py$/i.test(relPath)) {
    for (const match of content.matchAll(djangoRouteRe)) {
      const routePath = match[1] || "/";
      const mapped = labelFromRoute("GET", routePath);
      if (mapped) {
        pushClue({ path: relPath, kind: "route", moduleHint: mapped.moduleHint, label: mapped.label, detail: `GET ${routePath}` });
      }
    }
  }

  // 5. Vue Router / React Router paths
  const frontendRouteRe = /(?:path\s*:\s*['"]([^'"]+)['"]|<Route[^>]*path=["']([^"']+)["'])/g;
  if (!/\.json$/i.test(relPath) && /(router|routes?|app)\.(js|ts|jsx|tsx)$/i.test(relPath)) {
    for (const match of content.matchAll(frontendRouteRe)) {
      const routePath = match[1] || match[2];
      if (!routePath || routePath === "*") continue;
      const mapped = labelFromRoute("GET", routePath);
      if (mapped) {
        pushClue({ path: relPath, kind: "route", moduleHint: mapped.moduleHint, label: mapped.label, detail: `PAGE ${routePath}` });
      }
    }
  }

  // 6. Controller / handler / action methods
  const phpMethodRe = /\bpublic\s+function\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g;
  const jsFuncRe = /(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g;
  const pyDefRe = /^\s*(?:async\s+)?def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/gm;

  const isControllerLike = /(controller|handler|service|action|route|api)/i.test(relPath);
  const methodRegexes = relPath.endsWith(".php")
    ? [phpMethodRe]
    : relPath.endsWith(".py")
      ? [pyDefRe]
      : [jsFuncRe];

  for (const re of methodRegexes) {
    for (const match of content.matchAll(re)) {
      const name = match[1];
      if (!isControllerLike && !ACTION_VERBS_REGEX.test(name)) continue;
      const mapped = labelFromActionName(name, relPath);
      if (mapped) {
        pushClue({ path: relPath, kind: "action", moduleHint: mapped.moduleHint, label: mapped.label, detail: `${name}()` });
      }
    }
  }

  // 7. Page / View titles & headings
  const isPageLike =
    /(^|\/)(pages|views|screens|templates|sections)\//i.test(relPath) ||
    /\/page\.(tsx?|jsx?|vue|svelte)$/i.test(relPath) ||
    /\.html?$/i.test(relPath) ||
    /\.blade\.php$/i.test(relPath) ||
    /\.vue$/i.test(relPath);

  if (isPageLike) {
    const titleMatch = content.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const h1Match = content.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const heading = cleanHeadingText(h1Match?.[1] ?? titleMatch?.[1] ?? "");
    const moduleHint = inferModuleFromPath(relPath);

    if (heading && heading.length >= 2 && heading.length <= 50 && !/^document$/i.test(heading)) {
      pushClue({ path: relPath, kind: "page", moduleHint, label: heading, detail: "page heading" });
    } else if (!/\/components\//i.test(relPath)) {
      const base = relPath.split("/").pop() ?? relPath;
      const cleaned = cleanResourceName(base);
      if (cleaned && !GENERIC_FOLDER_WORDS.has(cleaned.toLowerCase())) {
        pushClue({ path: relPath, kind: "page", moduleHint, label: cleaned, detail: "page" });
      }
    }
  }

  return clues;
}

const MODULE_PRIORITY: Record<string, number> = {
  Authentication: 1,
  Home: 2,
  Dashboard: 3,
};

export function buildFeatureModulesFromClues(clues: FeatureClue[], fileList: string[]): ModuleEntry[] {
  const maxModules = 25;
  const maxFlowsPerModule = 15;
  const maxPathsPerModule = 25;

  interface FlowBucket {
    id: string;
    name: string;
    details: Set<string>;
    paths: Set<string>;
  }

  interface ModuleBucket {
    name: string;
    paths: Set<string>;
    flows: Map<string, FlowBucket>;
  }

  const moduleMap = new Map<string, ModuleBucket>();

  for (const clue of clues) {
    const moduleName = clue.moduleHint || "General";
    let mod = moduleMap.get(moduleName);
    if (!mod) {
      mod = { name: moduleName, paths: new Set(), flows: new Map() };
      moduleMap.set(moduleName, mod);
    }
    mod.paths.add(clue.path);

    const flowKey = clue.label.toLowerCase();
    let flow = mod.flows.get(flowKey);
    if (!flow) {
      flow = {
        id: toKebabId(clue.label),
        name: clue.label,
        details: new Set(),
        paths: new Set(),
      };
      mod.flows.set(flowKey, flow);
    }
    flow.paths.add(clue.path);
    flow.details.add(clue.detail);
  }

  if (moduleMap.size === 0) {
    const fallbackFiles = fileList.filter(isScannableCodeFile).slice(0, maxPathsPerModule);
    if (fallbackFiles.length === 0) return [];
    return [
      {
        id: "general",
        name: "General",
        description: `${fallbackFiles.length} source file(s)`,
        paths: fallbackFiles,
        roles: [],
        flows: [],
      },
    ];
  }

  const sortedModules = Array.from(moduleMap.values()).sort((a, b) => {
    const pa = MODULE_PRIORITY[a.name] ?? 99;
    const pb = MODULE_PRIORITY[b.name] ?? 99;
    if (pa !== pb) return pa - pb;
    return a.name.localeCompare(b.name);
  });

  return sortedModules.slice(0, maxModules).map((mod) => {
    const sortedFlows = Array.from(mod.flows.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, maxFlowsPerModule)
      .map((flow) => ({
        id: flow.id,
        name: flow.name,
        description: Array.from(flow.details).slice(0, 2).join(", "),
        paths: Array.from(flow.paths).slice(0, 12),
      }));

    return {
      id: toKebabId(mod.name),
      name: mod.name,
      description:
        sortedFlows.length > 0
          ? sortedFlows.slice(0, 4).map((f) => f.name).join(", ")
          : `${mod.paths.size} file(s)`,
      paths: Array.from(mod.paths).slice(0, maxPathsPerModule),
      roles: [],
      flows: sortedFlows,
    };
  });
}

export function formatFeatureCluesForPrompt(clues: FeatureClue[], maxLines: number = 120): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const clue of clues) {
    const line = `- [${clue.kind}] ${clue.moduleHint} -> ${clue.label} (${clue.detail}) @ ${clue.path}`;
    if (seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
    if (lines.length >= maxLines) break;
  }
  return lines.join("\n");
}
