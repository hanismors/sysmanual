import path from "node:path";
import { describe, expect, it } from "vitest";
import { getOutputDir } from "../src/config/store.js";
import type { ProjectConfig } from "../src/config/schema.js";

describe("getOutputDir", () => {
  it("writes outputs into .sysmanual inside local project root", () => {
    const config: ProjectConfig = {
      name: "my-app",
      displayName: "My App",
      source: { type: "local", rootPath: "C:\\path\\to\\my-app" },
      excludes: [],
      defaultLanguage: "en",
      ai: { provider: "gemini" },
    };
    expect(getOutputDir(config, "C:\\sysmanual\\projects")).toBe(
      path.join(path.resolve(config.source.rootPath), ".sysmanual"),
    );
  });

  it("keeps SSH project outputs under local projects dir", () => {
    const config: ProjectConfig = {
      name: "prod-app",
      displayName: "Prod App",
      source: {
        type: "ssh",
        host: "example.com",
        user: "deploy",
        port: 22,
        remotePath: "/var/www/app",
        strictHostKeyChecking: "accept-new",
      },
      excludes: [],
      defaultLanguage: "en",
      ai: { provider: "gemini" },
    };
    expect(getOutputDir(config, "C:\\sysmanual\\projects")).toBe(
      path.join(path.resolve("C:\\sysmanual\\projects"), "prod-app"),
    );
  });
});
