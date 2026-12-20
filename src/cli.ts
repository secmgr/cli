import { version } from "./commands/version.js";
import { CliError, out } from "./output.js";

type Command = {
  summary: string;
  run: (args: string[]) => Promise<void> | void;
};

const COMMANDS: Record<string, Command> = {
  version: { summary: "Print the CLI version", run: version },
};

export function help() {
  const width = Math.max(...Object.keys(COMMANDS).map((name) => name.length));
  out("The open source secret manager for teams.");
  out();
  out("Usage: secmgr <command> [options]");
  out();
  out("Commands:");
  for (const [name, command] of Object.entries(COMMANDS)) {
    out(`  ${name.padEnd(width)}  ${command.summary}`);
  }
  out();
  out("Run secmgr <command> --help for details on a command.");
}

export async function main(argv: string[]) {
  const [name, ...rest] = argv;
  if (!name || name === "help" || name === "--help" || name === "-h") {
    help();
    return;
  }
  if (name === "--version" || name === "-v") {
    version();
    return;
  }
  const command = COMMANDS[name];
  if (!command) {
    throw new CliError(`Unknown command "${name}". Run secmgr --help to see every command.`, 2);
  }
  await command.run(rest);
}
