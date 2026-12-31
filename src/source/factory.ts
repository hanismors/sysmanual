import type { SourceConfig } from "../config/schema.js";
import { LocalSourceAdapter } from "./local.js";
import { SshSourceAdapter } from "./ssh.js";
import type { SourceAdapter } from "./types.js";

export function createSourceAdapter(config: SourceConfig): SourceAdapter {
  if (config.type === "local") {
    return new LocalSourceAdapter(config.rootPath);
  }
  return new SshSourceAdapter(config);
}
