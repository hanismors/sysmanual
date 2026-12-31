import { describe, expect, it } from "vitest";
import { isIgnoredRelativePath, normalizeRelativePath, redactSecrets } from "../src/scanner/filter.js";

describe("normalizeRelativePath", () => {
  it("normalizes slashes and leading dot-slash", () => {
    expect(normalizeRelativePath(".\\app\\Http\\Controllers\\OrderController.php")).toBe(
      "app/Http/Controllers/OrderController.php",
    );
  });

  it("rejects path traversal", () => {
    expect(() => normalizeRelativePath("../.env")).toThrow(/traversal/i);
    expect(() => normalizeRelativePath("app/../../etc/passwd")).toThrow(/traversal/i);
  });

  it("rejects null bytes and newlines", () => {
    expect(() => normalizeRelativePath("a\0b")).toThrow(/unsafe/i);
    expect(() => normalizeRelativePath("a\nb")).toThrow(/unsafe/i);
  });
});

describe("isIgnoredRelativePath", () => {
  it("blocks env, keys, secrets, and heavy folders", () => {
    expect(isIgnoredRelativePath(".env")).toBe(true);
    expect(isIgnoredRelativePath(".env.production")).toBe(true);
    expect(isIgnoredRelativePath("config/id_ed25519")).toBe(true);
    expect(isIgnoredRelativePath("certs/server.pem")).toBe(true);
    expect(isIgnoredRelativePath("vendor/autoload.php")).toBe(true);
    expect(isIgnoredRelativePath("node_modules/pkg/index.js")).toBe(true);
    expect(isIgnoredRelativePath("storage/logs/app.log")).toBe(true);
    expect(isIgnoredRelativePath(".sysmanual/bundle-home.md")).toBe(true);
  });

  it("allows normal source files", () => {
    expect(isIgnoredRelativePath("app/Http/Controllers/OrderController.php")).toBe(false);
    expect(isIgnoredRelativePath("src/pages/Login.vue")).toBe(false);
    expect(isIgnoredRelativePath("routes/web.php")).toBe(false);
  });

  it("supports custom extra exclude folders and extensions", () => {
    expect(isIgnoredRelativePath("legacy/old.php", ["legacy"])).toBe(true);
    expect(isIgnoredRelativePath("exports/dump.csv", ["*.csv"])).toBe(true);
  });
});

describe("redactSecrets", () => {
  it("redacts private keys, API keys, and password assignments", () => {
    const sample = [
      "-----BEGIN PRIVATE KEY-----",
      "MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBK",
      "-----END PRIVATE KEY-----",
      'const apiKey = "super_secret_value_123";',
      "DB_PASSWORD=myRealDbPassword99",
      "const token = 'AIzaSyFakeKeyValue1234567890abcd';",
    ].join("\n");

    const { text, redactedCount } = redactSecrets(sample);
    expect(redactedCount).toBeGreaterThanOrEqual(3);
    expect(text).not.toContain("MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBK");
    expect(text).not.toContain("super_secret_value_123");
    expect(text).not.toContain("myRealDbPassword99");
    expect(text).not.toContain("AIzaSyFakeKeyValue1234567890abcd");
    expect(text).toContain("[REDACTED_PRIVATE_KEY]");
    expect(text).toContain("[REDACTED]");
  });
});
