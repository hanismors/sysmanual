import { spawn } from "node:child_process";
import { mkdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function getDefaultSshKeyPath(): string {
  return path.join(os.homedir(), ".ssh", "id_ed25519");
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

function runProcess(command: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
      });
    });
  });
}

export async function checkOpenSshAvailable(): Promise<{ available: boolean; version: string }> {
  try {
    const res = await runProcess("ssh", ["-V"]);
    const version = (res.stderr || res.stdout).trim();
    return { available: version.toLowerCase().includes("openssh"), version };
  } catch {
    return { available: false, version: "" };
  }
}

export async function ensureEd25519Key(keyPath: string = getDefaultSshKeyPath(), comment: string = "sysmanual"): Promise<{
  keyPath: string;
  publicKeyPath: string;
  publicKey: string;
  created: boolean;
}> {
  const publicKeyPath = `${keyPath}.pub`;
  const hasPriv = await fileExists(keyPath);
  const hasPub = await fileExists(publicKeyPath);

  if (!hasPriv && !hasPub) {
    await mkdir(path.dirname(keyPath), { recursive: true });
    const res = await runProcess("ssh-keygen", ["-t", "ed25519", "-C", comment, "-f", keyPath, "-N", ""]);
    if (res.code !== 0) {
      throw new Error(`ssh-keygen failed: ${res.stderr || res.stdout}`);
    }
    const publicKey = (await readFile(publicKeyPath, "utf8")).trim();
    return { keyPath, publicKeyPath, publicKey, created: true };
  }

  if (!hasPub) {
    throw new Error(`Private key exists at ${keyPath}, but public key ${publicKeyPath} is missing.`);
  }

  const publicKey = (await readFile(publicKeyPath, "utf8")).trim();
  return { keyPath, publicKeyPath, publicKey, created: false };
}

export function buildServerInstallInstructions(options: {
  publicKey: string;
  user: string;
  host: string;
  port: number;
  keyPath: string;
}): string[] {
  const safePort = options.port !== 22 ? ` -p ${options.port}` : "";
  const escapedKey = options.publicKey.replace(/'/g, "'\\''");
  return [
    "1. Log in to your Linux server once (or ask the server admin) and run:",
    `   mkdir -p ~/.ssh && chmod 700 ~/.ssh && echo '${escapedKey}' >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys`,
    "",
    "2. Test read-only login from this PC:",
    `   ssh -i "${options.keyPath}"${safePort} ${options.user}@${options.host} "echo ok"`,
    "",
    "Tip: Ask your admin for a dedicated read-only user if this is a production server.",
  ];
}
