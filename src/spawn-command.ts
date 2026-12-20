import { type ChildProcess, type SpawnOptions, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

// Windows can only run .cmd/.bat files (npm, pnpm, node_modules/.bin shims) through cmd.exe, and cmd.exe
// needs its own escaping. This follows cross-spawn (MIT, github.com/moxystudio/node-cross-spawn).
const META = /([()\][%!^"`<>&|;, *?])/g;
const SHIM = /node_modules[\\/]\.bin[\\/][^\\/]+\.cmd$/i;

function escapeArgument(arg: string, doubleEscape: boolean) {
  let escaped = arg.replace(/(?=(\\+?)?)\1"/g, '$1$1\\"').replace(/(?=(\\+?)?)\1$/, "$1$1");
  escaped = `"${escaped}"`.replace(META, "^$1");
  return doubleEscape ? escaped.replace(META, "^$1") : escaped;
}

function resolveWindows(command: string) {
  const exts = (process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";");
  const dirs = /[\\/]/.test(command) ? [""] : (process.env.PATH ?? "").split(path.delimiter);
  for (const dir of dirs) {
    for (const ext of path.extname(command) ? [""] : exts) {
      const file = path.join(dir, command + ext);
      if (existsSync(file)) return file;
    }
  }
  return null;
}

export function spawnCommand(command: string, args: string[], options: SpawnOptions): ChildProcess {
  if (process.platform !== "win32") return spawn(command, args, options);
  const file = resolveWindows(command);
  if (file && /\.(exe|com)$/i.test(file)) return spawn(file, args, options);
  // A command cmd.exe can't find still goes through it, so the user sees cmd's own "not recognized" error.
  const line = [
    command.replace(META, "^$1"),
    ...args.map((arg) => escapeArgument(arg, Boolean(file && SHIM.test(file)))),
  ].join(" ");
  return spawn(process.env.comspec || "cmd.exe", ["/d", "/s", "/c", `"${line}"`], {
    ...options,
    windowsVerbatimArguments: true,
  });
}
