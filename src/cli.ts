import { env } from "./commands/env.js";
import { exportSecrets } from "./commands/export.js";
import { link } from "./commands/link.js";
import { login } from "./commands/login.js";
import { logout } from "./commands/logout.js";
import { run } from "./commands/run.js";
import { secrets } from "./commands/secrets.js";
import { version } from "./commands/version.js";
import { whoami } from "./commands/whoami.js";
import { CliError, out } from "./output.js";

type Command = {
  summary: string;
  usage: string;
  run: (args: string[]) => Promise<void> | void;
};

const COMMANDS: Record<string, Command> = {
  login: {
    summary: "Sign in through your browser",
    usage: "secmgr login [--host <url>]\n\nSelf-hosting? Pass your instance, e.g. --host http://localhost:3000.",
    run: login,
  },
  logout: { summary: "Sign out and forget the saved session", usage: "secmgr logout", run: logout },
  whoami: { summary: "Show who you are signed in as", usage: "secmgr whoami", run: whoami },
  link: {
    summary: "Link this folder to a project",
    usage: "secmgr link [project] [--workspace <slug>] [--env <name>]\n\nWrites .secmgr here. Commit it.",
    run: link,
  },
  env: {
    summary: "List environments, or pick the default",
    usage: "secmgr env\nsecmgr env use <name>",
    run: env,
  },
  run: {
    summary: "Run a command with secrets injected",
    usage:
      "secmgr run [--env <name>] -- <command> [args...]\n\nExample: secmgr run --env staging -- npm run dev\nWith SECMGR_TOKEN set, uses that token's environment.",
    run,
  },
  secrets: {
    summary: "Read or change single secrets",
    usage:
      "secmgr secrets get <KEY> [--env <name>]\nsecmgr secrets set <KEY=value>... [--env <name>] [--confirm <env>]",
    run: secrets,
  },
  export: {
    summary: "Print secrets as dotenv or JSON",
    usage: "secmgr export [--env <name>] [--format dotenv|json]\n\nPrints to stdout. Example: secmgr export > .env",
    run: exportSecrets,
  },
  version: { summary: "Print the CLI version", usage: "secmgr version", run: version },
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
  // Flags after -- belong to the command secmgr runs, so --help there is not ours.
  const own = rest.includes("--") ? rest.slice(0, rest.indexOf("--")) : rest;
  if (own.includes("--help") || own.includes("-h")) {
    out(`Usage: ${command.usage}`);
    return;
  }
  try {
    await command.run(rest);
  } catch (error) {
    // parseArgs throws TypeErrors with a code for unknown or malformed flags.
    if (error instanceof TypeError && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS")) {
      throw new CliError(`${error.message}. Run secmgr ${name} --help.`, 2);
    }
    throw error;
  }
}
