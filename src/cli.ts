#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";
import { confirm, input, select } from "@inquirer/prompts";
import {
  parseManualDraftReply,
  parseProjectIndexReply,
  slugify,
  writePromptBundleFile,
} from "./ai/bundle.js";
import { buildDiscoveryPrompt, buildManualGenerationPrompt } from "./ai/prompts.js";
import { getDefaultModel, requestJsonCompletion } from "./ai/provider.js";
import {
  type AiProviderName,
  AiProviderNameSchema,
  type ModuleEntry,
  type ProjectConfig,
  type ProjectIndex,
} from "./config/schema.js";
import {
  ensureOutputDir,
  getApiKeyEnvName,
  listProjects,
  loadProjectConfig,
  loadProjectIndex,
  saveProjectConfig,
  saveProjectIndex,
} from "./config/store.js";
import { writeManualDocxFile } from "./doc/docxBuilder.js";
import { buildAutoIndex, scanProjectForDiscovery } from "./scanner/discovery.js";
import { extractScopedFiles } from "./scanner/extractor.js";
import { createSourceAdapter } from "./source/factory.js";
import {
  buildServerInstallInstructions,
  checkOpenSshAvailable,
  ensureEd25519Key,
  getDefaultSshKeyPath,
} from "./source/sshSetup.js";

const program = new Command();

program
  .name("sysmanual")
  .description("Generate simple end-user step-by-step manuals (.docx) from local folders or read-only SSH servers.")
  .version("0.1.0");

function resolveProvider(raw?: string, fallback: AiProviderName = "gemini"): AiProviderName {
  if (!raw) return fallback;
  return AiProviderNameSchema.parse(raw);
}

async function resolveProjectName(raw?: string): Promise<string> {
  if (raw) return raw;
  const projects = await listProjects();
  if (projects.length === 0) {
    throw new Error("No projects found. Run `sysmanual init` (or just `sysmanual`) first.");
  }
  return select({
    message: "Select a project:",
    choices: projects.map((name) => ({ name, value: name })),
  });
}

async function tryLoadIndex(projectName: string): Promise<ProjectIndex | null> {
  try {
    return await loadProjectIndex(projectName);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

interface InitOptions {
  name?: string;
  displayName?: string;
  type?: string;
  path?: string;
  host?: string;
  user?: string;
  port?: string;
  keyPath?: string;
  lang?: string;
  provider?: string;
  exclude?: string;
}

async function runInitFlow(opts: InitOptions): Promise<ProjectConfig> {
  const name = opts.name ?? (await input({ message: "Project ID (e.g. order-app):" }));
  const displayName = opts.displayName ?? (await input({ message: "System display name:", default: name }));
  const sourceType =
    (opts.type as "local" | "ssh" | undefined) ??
    (await select<"local" | "ssh">({
      message: "Where is the target project located?",
      choices: [
        { name: "Local folder on this PC", value: "local" },
        { name: "Remote Linux server via SSH (read-only)", value: "ssh" },
      ],
    }));

  if (sourceType !== "local" && sourceType !== "ssh") {
    throw new Error("Source type must be 'local' or 'ssh'.");
  }

  let source: ProjectConfig["source"];
  if (sourceType === "local") {
    const rootPath = opts.path ?? (await input({ message: "Local project folder path:" }));
    source = { type: "local", rootPath: path.resolve(rootPath) };
  } else {
    const host = opts.host ?? (await input({ message: "SSH host or IP:" }));
    const user = opts.user ?? (await input({ message: "SSH username:" }));
    const port = Number.parseInt(opts.port ?? "22", 10);
    const remotePath = opts.path ?? (await input({ message: "Remote project path (e.g. /var/www/app):" }));
    const keyPath =
      opts.keyPath ??
      (await input({ message: "SSH private key path (optional):", default: getDefaultSshKeyPath() }));
    source = {
      type: "ssh",
      host,
      user,
      port,
      remotePath,
      keyPath: keyPath.trim() ? keyPath.trim() : undefined,
      strictHostKeyChecking: "accept-new",
    };
  }

  const defaultLanguage =
    opts.lang ??
    (await select({
      message: "Default manual language:",
      choices: [
        { name: "English (en)", value: "en" },
        { name: "Bahasa Melayu (ms)", value: "ms" },
      ],
    }));

  const provider = resolveProvider(opts.provider, "gemini");
  const excludes = opts.exclude
    ? String(opts.exclude)
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

  const config: ProjectConfig = {
    name,
    displayName,
    source,
    excludes,
    defaultLanguage,
    ai: { provider },
  };

  const savedPath = await saveProjectConfig(config);
  console.log(`Saved project config: ${savedPath}`);
  return config;
}

interface IndexOptions {
  project?: string;
  mode?: string;
  provider?: string;
  model?: string;
  maxFiles?: string;
}

async function runIndexFlow(opts: IndexOptions): Promise<ProjectIndex | null> {
  const projectName = await resolveProjectName(opts.project);
  const config = await loadProjectConfig(projectName);
  const adapter = createSourceAdapter(config.source);
  const maxFiles = Number.parseInt(opts.maxFiles ?? "400", 10);
  const mode = opts.mode ?? "auto";

  console.log(`Scanning ${adapter.describe()} ...`);
  const snapshot = await scanProjectForDiscovery(adapter, {
    extraExcludes: config.excludes,
    maxFiles,
  });
  console.log(
    `Scanned ${snapshot.totalFiles} file(s), found ${snapshot.featureClues.length} feature clue(s) (redactions: ${snapshot.totalRedactions}).`,
  );

  if (mode === "auto") {
    const autoIndex = buildAutoIndex(config.name, snapshot);
    const indexPath = await saveProjectIndex(autoIndex);
    console.log(
      `Index saved (auto, no AI): ${indexPath} (${autoIndex.modules.length} module(s), ${autoIndex.modules.reduce((n, m) => n + m.flows.length, 0)} feature(s)).`,
    );
    return autoIndex;
  }

  const prompt = buildDiscoveryPrompt(config.name, snapshot);
  const outputDir = await ensureOutputDir(config);

  if (mode === "bundle") {
    const bundlePath = path.join(outputDir, "index-bundle.md");
    await writePromptBundleFile(
      bundlePath,
      `Project Index Bundle: ${config.displayName}`,
      prompt,
      `sysmanual import-index --project ${config.name} --file reply.json`,
    );
    console.log(`Bundle written: ${bundlePath}`);
    return null;
  }

  if (mode !== "api") {
    throw new Error("Mode must be 'auto', 'bundle', or 'api'.");
  }

  const provider = resolveProvider(opts.provider, config.ai.provider);
  const model = opts.model ?? config.ai.model ?? getDefaultModel(provider);
  console.log(`Calling ${provider} (${model}) ...`);
  const reply = await requestJsonCompletion({ provider, model, prompt });
  const parsed: ProjectIndex = parseProjectIndexReply(reply);
  parsed.projectName = config.name;
  parsed.generatedAt = parsed.generatedAt || new Date().toISOString();
  const indexPath = await saveProjectIndex(parsed);
  console.log(`Index saved: ${indexPath} (${parsed.modules.length} module(s) detected).`);
  return parsed;
}

interface FeatureChoiceValue {
  scopeName: string;
  paths: string[];
  roles: string[];
}

function buildFeatureChoices(index: ProjectIndex): Array<{ name: string; value: FeatureChoiceValue }> {
  const choices: Array<{ name: string; value: FeatureChoiceValue }> = [];

  for (const mod of index.modules) {
    if (mod.flows.length > 0) {
      for (const flow of mod.flows) {
        const desc = flow.description ? ` (${flow.description})` : "";
        choices.push({
          name: `${mod.name} -> ${flow.name}${desc}`,
          value: {
            scopeName: `${mod.name} / ${flow.name}`,
            paths: flow.paths.length > 0 ? flow.paths : mod.paths,
            roles: mod.roles,
          },
        });
      }
      if (mod.flows.length > 1) {
        choices.push({
          name: `${mod.name} -> [All features in ${mod.name}]`,
          value: {
            scopeName: mod.name,
            paths: mod.paths,
            roles: mod.roles,
          },
        });
      }
    } else {
      const desc = mod.description ? ` (${mod.description})` : "";
      choices.push({
        name: `${mod.name}${desc}`,
        value: {
          scopeName: mod.name,
          paths: mod.paths,
          roles: mod.roles,
        },
      });
    }
  }

  return choices;
}

interface GenerateOptions {
  project?: string;
  module?: string;
  flow?: string;
  paths?: string;
  role?: string;
  lang?: string;
  mode?: string;
  provider?: string;
  model?: string;
  out?: string;
}

async function runGenerateFlow(opts: GenerateOptions): Promise<void> {
  const projectName = await resolveProjectName(opts.project);
  const config = await loadProjectConfig(projectName);

  let scopeName = "";
  let targetPaths: string[] = [];
  let roleHints: string[] = [];

  if (opts.paths) {
    targetPaths = String(opts.paths)
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    scopeName = opts.flow || opts.module || "Custom Flow";
  } else {
    const index = await tryLoadIndex(config.name);
    if (!index) {
      throw new Error(
        `No index.json found for "${config.name}". Run "sysmanual index --project ${config.name}" first, or pass --paths file1,file2.`,
      );
    }
    if (index.modules.length === 0) {
      throw new Error(`No features found in index.json for ${config.name}. Re-run index or pass --paths.`);
    }

    if (opts.module) {
      const mod: ModuleEntry | undefined = index.modules.find(
        (m) =>
          m.id.toLowerCase() === String(opts.module).toLowerCase() ||
          m.name.toLowerCase() === String(opts.module).toLowerCase(),
      );
      if (!mod) {
        throw new Error(`Module not found: ${opts.module}`);
      }
      roleHints = mod.roles;

      if (opts.flow) {
        const flow = mod.flows.find(
          (f) =>
            f.id.toLowerCase() === String(opts.flow).toLowerCase() ||
            f.name.toLowerCase() === String(opts.flow).toLowerCase(),
        );
        if (!flow) {
          throw new Error(`Feature/flow not found in module ${mod.name}: ${opts.flow}`);
        }
        scopeName = `${mod.name} / ${flow.name}`;
        targetPaths = flow.paths.length > 0 ? flow.paths : mod.paths;
      } else {
        scopeName = mod.name;
        targetPaths = mod.paths;
      }
    } else {
      const featureChoices = buildFeatureChoices(index);
      const picked = await select<FeatureChoiceValue>({
        message: "Select the feature / function to document:",
        choices: featureChoices,
        pageSize: 15,
      });
      scopeName = picked.scopeName;
      targetPaths = picked.paths;
      roleHints = picked.roles;
    }
  }

  if (targetPaths.length === 0) {
    throw new Error(`No source file paths found for "${scopeName}". Pass --paths file1,file2.`);
  }

  const targetRole =
    opts.role ??
    (roleHints.length > 0
      ? await input({ message: `Target user role (detected: ${roleHints.join(", ")}):`, default: roleHints[0] })
      : await input({ message: "Target user role (e.g. Staff, Admin, Customer):", default: "User" }));

  const language =
    opts.lang ??
    (await select({
      message: "Output language:",
      choices: [
        { name: "English (en)", value: "en" },
        { name: "Bahasa Melayu (ms)", value: "ms" },
      ],
      default: config.defaultLanguage,
    }));

  const provider = resolveProvider(opts.provider, config.ai.provider);
  const mode: "api" | "bundle" =
    (opts.mode as "api" | "bundle" | undefined) ??
    (await select<"bundle" | "api">({
      message: "Generation mode:",
      choices: [
        { name: "Bundle file (use with any AI chat or AI agent, no API key needed)", value: "bundle" },
        { name: `API call (${provider}, requires ${getApiKeyEnvName(provider)})`, value: "api" },
      ],
    }));

  const adapter = createSourceAdapter(config.source);
  const extracted = await extractScopedFiles(adapter, targetPaths, {
    extraExcludes: config.excludes,
  });
  if (extracted.snippets.length === 0) {
    throw new Error("No readable source files remained after filtering.");
  }
  console.log(
    `Extracted ${extracted.snippets.length} file(s), ${extracted.totalBytes} bytes, ${extracted.totalRedactions} secret redaction(s), ${extracted.skipped.length} skipped.`,
  );

  const prompt = buildManualGenerationPrompt({
    systemName: config.displayName,
    scopeName,
    targetRole,
    language,
    snippets: extracted.snippets,
  });

  const outputDir = await ensureOutputDir(config);
  const slug = slugify(`${scopeName}-${targetRole}-${language}`);

  if (mode === "bundle") {
    const bundlePath = opts.out ? path.resolve(opts.out) : path.join(outputDir, `bundle-${slug}.md`);
    await writePromptBundleFile(
      bundlePath,
      `Manual Bundle: ${config.displayName} — ${scopeName} (${targetRole}, ${language})`,
      prompt,
      `sysmanual build reply.json --out "${path.join(outputDir, `${slug}.docx`)}"`,
    );
    console.log(`Bundle written: ${bundlePath}`);
    return;
  }

  if (mode !== "api") {
    throw new Error("Mode must be 'api' or 'bundle'.");
  }

  const model = opts.model ?? config.ai.model ?? getDefaultModel(provider);
  const sendConfirmed = await confirm({
    message: `Send ${extracted.snippets.length} filtered file(s) (${extracted.totalBytes} bytes) to ${provider} (${model})?`,
    default: true,
  });
  if (!sendConfirmed) {
    console.log("Cancelled.");
    return;
  }

  const reply = await requestJsonCompletion({ provider, model, prompt });
  const draft = parseManualDraftReply(reply);
  const draftPath = path.join(outputDir, `draft-${slug}.json`);
  await writeFile(draftPath, `${JSON.stringify(draft, null, 2)}\n`, "utf8");

  const docxPath = opts.out ? path.resolve(opts.out) : path.join(outputDir, `${slug}.docx`);
  const result = await writeManualDocxFile(draft, docxPath);
  console.log(`Draft saved: ${draftPath}`);
  console.log(
    `Manual built: ${result.outputPath} (Word comments: ${result.commentCount}, extra screenshots trimmed: ${result.droppedScreenshots}).`,
  );
}

async function runGuidedFlow(): Promise<void> {
  const projects = await listProjects();
  let projectName: string;

  if (projects.length === 0) {
    console.log("No projects configured yet. Let's add one.");
    const created = await runInitFlow({});
    projectName = created.name;
  } else {
    const picked = await select({
      message: "Select a project (or add a new one):",
      choices: [
        ...projects.map((name) => ({ name, value: name })),
        { name: "+ Add a new project", value: "__NEW__" },
      ],
    });
    if (picked === "__NEW__") {
      const created = await runInitFlow({});
      projectName = created.name;
    } else {
      projectName = picked;
    }
  }

  let index = await tryLoadIndex(projectName);
  if (!index) {
    index = await runIndexFlow({ project: projectName, mode: "auto" });
  } else {
    const action = await select<"use" | "rescan-auto" | "rescan-bundle" | "rescan-api">({
      message: `Found ${index.modules.length} module(s) / ${index.modules.reduce((n, m) => n + m.flows.length, 0)} feature(s) for "${projectName}". What next?`,
      choices: [
        { name: "Pick a feature and generate a manual", value: "use" },
        { name: "Re-scan features automatically (no AI)", value: "rescan-auto" },
        { name: "Export AI discovery bundle (best feature list, no API key)", value: "rescan-bundle" },
        { name: "Re-scan features using AI API", value: "rescan-api" },
      ],
    });
    if (action === "rescan-auto") {
      index = await runIndexFlow({ project: projectName, mode: "auto" });
    } else if (action === "rescan-bundle") {
      await runIndexFlow({ project: projectName, mode: "bundle" });
      return;
    } else if (action === "rescan-api") {
      index = await runIndexFlow({ project: projectName, mode: "api" });
    }
  }

  if (!index || index.modules.length === 0) {
    console.log("No features detected yet. Re-run with `sysmanual index --mode bundle` or pass `--paths`.");
    return;
  }

  await runGenerateFlow({ project: projectName });
}

program.action(async () => {
  await runGuidedFlow();
});

program
  .command("ssh-setup")
  .description("Guided helper to create an SSH key and print the one-line Linux server setup command.")
  .option("--key-path <path>", "SSH private key path", getDefaultSshKeyPath())
  .option("--user <user>", "Remote SSH username")
  .option("--host <host>", "Remote server host or IP")
  .option("--port <port>", "Remote SSH port", "22")
  .action(async (opts) => {
    const check = await checkOpenSshAvailable();
    if (!check.available) {
      throw new Error("OpenSSH (ssh) was not found on PATH. Enable OpenSSH Client for your OS.");
    }
    console.log(`OpenSSH detected: ${check.version}`);

    const keyInfo = await ensureEd25519Key(opts.keyPath, "sysmanual");
    console.log(
      keyInfo.created
        ? `Created new SSH key pair at ${keyInfo.keyPath}`
        : `Using existing SSH key at ${keyInfo.keyPath}`,
    );

    const user = opts.user ?? (await input({ message: "Remote Linux username:", default: "deploy" }));
    const host = opts.host ?? (await input({ message: "Remote server host or IP:" }));
    const portNum = Number.parseInt(opts.port, 10);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error(`Invalid port: ${opts.port}`);
    }

    console.log("");
    for (const line of buildServerInstallInstructions({
      publicKey: keyInfo.publicKey,
      user,
      host,
      port: portNum,
      keyPath: keyInfo.keyPath,
    })) {
      console.log(line);
    }
  });

program
  .command("list")
  .description("List saved project profiles.")
  .action(async () => {
    const projects = await listProjects();
    if (projects.length === 0) {
      console.log("No projects configured yet. Run `sysmanual` or `sysmanual init`.");
      return;
    }
    for (const name of projects) {
      console.log(`- ${name}`);
    }
  });

program
  .command("init")
  .description("Create a project profile (local folder or SSH Linux server).")
  .option("--name <id>", "Project ID (letters, numbers, -, _, .)")
  .option("--display-name <name>", "Display name used on manuals")
  .option("--type <type>", "Source type: local or ssh")
  .option("--path <dir>", "Local project folder or remote Linux path")
  .option("--host <host>", "SSH host or IP (when --type ssh)")
  .option("--user <user>", "SSH username (when --type ssh)")
  .option("--port <port>", "SSH port (when --type ssh)", "22")
  .option("--key-path <path>", "SSH private key path (when --type ssh)")
  .option("--lang <lang>", "Default manual language (en or ms)")
  .option("--provider <provider>", "Default AI provider: gemini, groq, openrouter")
  .option("--exclude <list>", "Comma-separated extra folders/globs to ignore")
  .action(async (opts: InitOptions) => {
    const config = await runInitFlow(opts);
    console.log(`Next: sysmanual index --project ${config.name}`);
  });

program
  .command("index")
  .description("Phase 1: scan project files and list user-facing modules and functions into index.json.")
  .option("--project <id>", "Project ID")
  .option("--mode <mode>", "auto (no AI, default), bundle, or api", "auto")
  .option("--provider <provider>", "gemini, groq, or openrouter")
  .option("--model <model>", "Override model ID")
  .option("--max-files <n>", "Max files to list during scan", "400")
  .action(async (opts: IndexOptions) => {
    const result = await runIndexFlow(opts);
    if (result && opts.project) {
      console.log(`Next: sysmanual generate --project ${opts.project}`);
    }
  });

program
  .command("import-index")
  .description("Import an AI JSON reply from index-bundle.md into index.json.")
  .requiredOption("--project <id>", "Project ID")
  .requiredOption("--file <path>", "Path to JSON/markdown reply file")
  .action(async (opts) => {
    const config = await loadProjectConfig(opts.project);
    const raw = await readFile(path.resolve(opts.file), "utf8");
    const parsed = parseProjectIndexReply(raw);
    parsed.projectName = config.name;
    parsed.generatedAt = parsed.generatedAt || new Date().toISOString();
    const saved = await saveProjectIndex(parsed);
    console.log(`Index imported: ${saved} (${parsed.modules.length} modules).`);
  });

program
  .command("generate")
  .description("Phase 2: generate a simple end-user manual for one module or feature.")
  .option("--project <id>", "Project ID")
  .option("--module <nameOrId>", "Module name or ID from index.json")
  .option("--flow <nameOrId>", "Feature/flow name or ID within the selected module")
  .option("--paths <csv>", "Comma-separated relative file paths (bypass index.json)")
  .option("--role <role>", "Target user role (e.g. Admin, Staff, Customer)")
  .option("--lang <lang>", "Output language (en, ms, or custom)")
  .option("--mode <mode>", "api or bundle")
  .option("--provider <provider>", "gemini, groq, or openrouter")
  .option("--model <model>", "Override model ID")
  .option("--out <path>", "Output file path (.docx in api mode, .md in bundle mode)")
  .action(async (opts: GenerateOptions) => {
    await runGenerateFlow(opts);
  });

program
  .command("build")
  .description("Convert an AI draft JSON (or markdown reply containing JSON) into an editable .docx manual.")
  .argument("<draftFile>", "Path to draft JSON or AI reply file")
  .option("--out <path>", "Output .docx path")
  .action(async (draftFile: string, opts: { out?: string }) => {
    const resolvedInput = path.resolve(draftFile);
    const raw = await readFile(resolvedInput, "utf8");
    const draft = parseManualDraftReply(raw);
    const defaultOut = path.join(
      path.dirname(resolvedInput),
      `${slugify(`${draft.systemName}-${draft.scopeName}-${draft.targetRole}-${draft.language}`)}.docx`,
    );
    const outputPath = opts.out ? path.resolve(opts.out) : defaultOut;
    const result = await writeManualDocxFile(draft, outputPath);
    console.log(
      `Manual built: ${result.outputPath} (Word comments: ${result.commentCount}, extra screenshots trimmed: ${result.droppedScreenshots}).`,
    );
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
