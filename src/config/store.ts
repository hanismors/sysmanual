import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  type AiProviderName,
  type ProjectConfig,
  ProjectConfigSchema,
  type ProjectIndex,
  ProjectIndexSchema,
} from "./schema.js";

const DEFAULT_BASE_DIR = path.resolve(process.cwd(), "projects");

export function getProjectsRoot(baseDir: string = DEFAULT_BASE_DIR): string {
  return path.resolve(baseDir);
}

export function getProjectDir(projectName: string, baseDir: string = DEFAULT_BASE_DIR): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(projectName)) {
    throw new Error(`Invalid project name: ${projectName}`);
  }
  return path.join(getProjectsRoot(baseDir), projectName);
}

export function getOutputDir(config: ProjectConfig, baseDir: string = DEFAULT_BASE_DIR): string {
  if (config.source.type === "local") {
    return path.join(path.resolve(config.source.rootPath), ".sysmanual");
  }
  return getProjectDir(config.name, baseDir);
}

export async function ensureOutputDir(config: ProjectConfig, baseDir: string = DEFAULT_BASE_DIR): Promise<string> {
  const dir = getOutputDir(config, baseDir);
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function ensureProjectDir(projectName: string, baseDir: string = DEFAULT_BASE_DIR): Promise<string> {
  const dir = getProjectDir(projectName, baseDir);
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function saveProjectConfig(config: ProjectConfig, baseDir: string = DEFAULT_BASE_DIR): Promise<string> {
  const validated = ProjectConfigSchema.parse(config);
  const dir = await ensureProjectDir(validated.name, baseDir);
  const configPath = path.join(dir, "sysmanual.config.json");
  await writeFile(configPath, `${JSON.stringify(validated, null, 2)}\n`, "utf8");
  return configPath;
}

export async function loadProjectConfig(projectName: string, baseDir: string = DEFAULT_BASE_DIR): Promise<ProjectConfig> {
  const configPath = path.join(getProjectDir(projectName, baseDir), "sysmanual.config.json");
  const raw = await readFile(configPath, "utf8");
  return ProjectConfigSchema.parse(JSON.parse(raw));
}

export async function listProjects(baseDir: string = DEFAULT_BASE_DIR): Promise<string[]> {
  try {
    const entries = await readdir(getProjectsRoot(baseDir), { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

export async function saveProjectIndex(index: ProjectIndex, baseDir: string = DEFAULT_BASE_DIR): Promise<string> {
  const validated = ProjectIndexSchema.parse(index);
  const dir = await ensureProjectDir(validated.projectName, baseDir);
  const indexPath = path.join(dir, "index.json");
  await writeFile(indexPath, `${JSON.stringify(validated, null, 2)}\n`, "utf8");
  return indexPath;
}

export async function loadProjectIndex(projectName: string, baseDir: string = DEFAULT_BASE_DIR): Promise<ProjectIndex> {
  const indexPath = path.join(getProjectDir(projectName, baseDir), "index.json");
  const raw = await readFile(indexPath, "utf8");
  return ProjectIndexSchema.parse(JSON.parse(raw));
}

export function getApiKeyEnvName(provider: AiProviderName): string {
  switch (provider) {
    case "gemini":
      return "GEMINI_API_KEY";
    case "groq":
      return "GROQ_API_KEY";
    case "openrouter":
      return "OPENROUTER_API_KEY";
  }
}

export function readApiKeyFromEnv(provider: AiProviderName): string | undefined {
  const key = process.env[getApiKeyEnvName(provider)];
  return key && key.trim().length > 0 ? key.trim() : undefined;
}
