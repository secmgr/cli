import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { CliError } from "./output.js";

export const DEFAULT_HOST = "https://app.secmgr.xyz";
export const CLIENT_ID = "secmgr-cli";
export const PROJECT_FILE = ".secmgr";

export type Auth = { host: string; token: string; email: string };
export type Project = { workspace: string; project: string; env: string };

const configDir = () => path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "secmgr");
const authPath = () => path.join(configDir(), "auth.json");

export function readAuth(): Auth | null {
  if (!existsSync(authPath())) return null;
  return JSON.parse(readFileSync(authPath(), "utf8")) as Auth;
}

export function writeAuth(auth: Auth) {
  mkdirSync(configDir(), { recursive: true, mode: 0o700 });
  writeFileSync(authPath(), `${JSON.stringify(auth, null, 2)}\n`, { mode: 0o600 });
  // writeFileSync only applies the mode when it creates the file.
  chmodSync(authPath(), 0o600);
}

export function clearAuth() {
  rmSync(authPath(), { force: true });
}

// Walks up from dir to the filesystem root, like git does for .git.
export function findProject(dir = process.cwd()): { path: string; project: Project } | null {
  for (let current = path.resolve(dir); ; current = path.dirname(current)) {
    const file = path.join(current, PROJECT_FILE);
    if (existsSync(file)) {
      try {
        return { path: file, project: JSON.parse(readFileSync(file, "utf8")) as Project };
      } catch {
        throw new CliError(`${file} is not valid JSON. Fix it or run secmgr link again.`);
      }
    }
    if (path.dirname(current) === current) return null;
  }
}

export function writeProject(file: string, project: Project) {
  writeFileSync(file, `${JSON.stringify(project, null, 2)}\n`);
}
