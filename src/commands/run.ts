import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { fetchSecrets, target } from "../api.js";
import { CliError, err } from "../output.js";

const FORWARDED = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

export async function run(args: string[]) {
  const split = args.indexOf("--");
  if (split === -1 || split === args.length - 1)
    throw new CliError("Put the command after --, for example: secmgr run -- npm run dev", 2);
  const { values } = parseArgs({ args: args.slice(0, split), options: { env: { type: "string", short: "e" } } });
  const [cmd, ...cmdArgs] = args.slice(split + 1);

  const secrets = await fetchSecrets(target(values.env));
  const count = Object.keys(secrets.values).length;
  err(`Injected ${count} ${count === 1 ? "secret" : "secrets"} from ${secrets.project}/${secrets.environment}`);

  // secmgr values win over the shell's, so the environment you picked is the one the process sees.
  const child = spawn(cmd!, cmdArgs, {
    stdio: "inherit",
    env: { ...process.env, ...secrets.values },
    shell: process.platform === "win32",
  });
  // The terminal already sends Ctrl-C to the whole process group; forward the rest and stay alive until the child exits.
  const forward = (signal: NodeJS.Signals) => child.kill(signal);
  for (const signal of FORWARDED) process.on(signal, forward);

  const { code, signal } = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolve, reject) => {
      child.on("error", (error: NodeJS.ErrnoException) =>
        reject(error.code === "ENOENT" ? new CliError(`Command not found: ${cmd}`, 127) : error),
      );
      child.on("exit", (code, signal) => resolve({ code, signal }));
    },
  );
  for (const s of FORWARDED) process.off(s, forward);
  if (signal) process.kill(process.pid, signal);
  process.exitCode = code ?? 1;
}
