import { describe, expect, it } from "vitest";
import { buildDiscoveryPrompt } from "../src/ai/prompts.js";
import { buildAutoIndex, type DiscoverySnapshot } from "../src/scanner/discovery.js";

describe("buildAutoIndex", () => {
  it("builds user-facing modules and flows instead of raw folder names", () => {
    const snapshot: DiscoverySnapshot = {
      sourceDescription: "local:/tmp/sample-app",
      totalFiles: 4,
      fileList: [
        "package.json",
        "routes/web.php",
        "src/pages/Login.vue",
        "src/pages/CreateFile.vue",
      ],
      manifestSnippets: [
        {
          path: "package.json",
          content: JSON.stringify({
            dependencies: { vue: "^3.4.0" },
            devDependencies: { vite: "^5.0.0", tailwindcss: "^3.4.0" },
          }),
          redactedCount: 0,
        },
      ],
      routeSnippets: [],
      featureClues: [
        {
          path: "routes/web.php",
          kind: "route",
          moduleHint: "Authentication",
          label: "User Login",
          detail: "POST /login",
        },
        {
          path: "src/pages/Login.vue",
          kind: "page",
          moduleHint: "Authentication",
          label: "User Login",
          detail: "page heading",
        },
        {
          path: "src/pages/CreateFile.vue",
          kind: "page",
          moduleHint: "Files",
          label: "Create New File",
          detail: "page heading",
        },
      ],
      totalRedactions: 0,
    };

    const index = buildAutoIndex("sample-app", snapshot);
    expect(index.projectName).toBe("sample-app");
    expect(index.detectedStack).toContain("Vue");
    expect(index.detectedStack).toContain("Vite");
    expect(index.detectedStack).toContain("Tailwind CSS");

    expect(index.modules.map((m) => m.name)).toEqual(["Authentication", "Files"]);
    expect(index.modules[0].flows.map((f) => f.name)).toEqual(["User Login"]);
    expect(index.modules[0].flows[0].paths).toEqual(["routes/web.php", "src/pages/Login.vue"]);
    expect(index.modules[1].flows.map((f) => f.name)).toEqual(["Create New File"]);

    const prompt = buildDiscoveryPrompt("sample-app", snapshot);
    expect(prompt).toContain("EXTRACTED FEATURE CLUES");
    expect(prompt).toContain("Authentication -> User Login");
    expect(prompt).toContain("Files -> Create New File");
    expect(prompt).toContain("NEVER name modules or flows after raw code folders");
  });
});
