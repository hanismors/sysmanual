import { z } from "zod";

export const LocalSourceSchema = z.object({
  type: z.literal("local"),
  rootPath: z.string().min(1),
});

export const SshSourceSchema = z.object({
  type: z.literal("ssh"),
  host: z.string().min(1).regex(/^[a-zA-Z0-9._-]+$/, "Invalid SSH host"),
  user: z.string().min(1).regex(/^[a-zA-Z0-9._-]+$/, "Invalid SSH user"),
  port: z.number().int().min(1).max(65535).default(22),
  keyPath: z.string().min(1).optional(),
  remotePath: z.string().min(1).refine(
    (p) => !p.includes("\0") && !p.includes("\n") && !p.includes("\r"),
    "Invalid remote path",
  ),
  strictHostKeyChecking: z.enum(["yes", "accept-new"]).default("accept-new"),
});

export const SourceConfigSchema = z.discriminatedUnion("type", [
  LocalSourceSchema,
  SshSourceSchema,
]);

export const AiProviderNameSchema = z.enum(["gemini", "groq", "openrouter"]);

export const ProjectConfigSchema = z.object({
  name: z.string().min(1).regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dots, underscores, or hyphens"),
  displayName: z.string().min(1),
  source: SourceConfigSchema,
  excludes: z.array(z.string()).default([]),
  defaultLanguage: z.string().min(2).default("en"),
  ai: z.object({
    provider: AiProviderNameSchema.default("gemini"),
    model: z.string().min(1).optional(),
  }).default({ provider: "gemini" }),
});

export const ModuleEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(""),
  paths: z.array(z.string()).default([]),
  roles: z.array(z.string()).default([]),
  flows: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      description: z.string().default(""),
      paths: z.array(z.string()).default([]),
    }),
  ).default([]),
});

export const ProjectIndexSchema = z.object({
  generatedAt: z.string(),
  projectName: z.string(),
  detectedStack: z.array(z.string()).default([]),
  summary: z.string().default(""),
  modules: z.array(ModuleEntrySchema).default([]),
});

export type LocalSourceConfig = z.infer<typeof LocalSourceSchema>;
export type SshSourceConfig = z.infer<typeof SshSourceSchema>;
export type SourceConfig = z.infer<typeof SourceConfigSchema>;
export type AiProviderName = z.infer<typeof AiProviderNameSchema>;
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;
export type ModuleEntry = z.infer<typeof ModuleEntrySchema>;
export type ProjectIndex = z.infer<typeof ProjectIndexSchema>;
