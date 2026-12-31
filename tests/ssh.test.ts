import { describe, expect, it } from "vitest";
import { buildRemoteListCommand, buildRemoteReadCommand, posixSingleQuote } from "../src/source/ssh.js";

describe("SSH read-only command builders", () => {
  it("quotes single quotes safely for POSIX shells", () => {
    expect(posixSingleQuote("/var/www/it's-app")).toBe("'/var/www/it'\\''s-app'");
  });

  it("builds read-only find list command with pruned dirs", () => {
    const cmd = buildRemoteListCommand("/var/www/app", 200);
    expect(cmd).toContain("find '/var/www/app'");
    expect(cmd).toContain("-prune");
    expect(cmd).toContain("node_modules");
    expect(cmd).toContain("vendor");
    expect(cmd).toContain("head -n 200");
  });

  it("builds read-only head command and rejects traversal", () => {
    const cmd = buildRemoteReadCommand("/var/www/app/", "routes/web.php", 4096);
    expect(cmd).toBe("head -c 4096 -- '/var/www/app/routes/web.php'");
    expect(() => buildRemoteReadCommand("/var/www/app", "../../etc/passwd", 4096)).toThrow(/traversal/i);
  });
});
