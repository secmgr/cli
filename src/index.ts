#!/usr/bin/env node
import { main } from "./cli.js";
import { CliError, err } from "./output.js";

main(process.argv.slice(2)).catch((error: unknown) => {
  if (error instanceof CliError) {
    err(`Error: ${error.message}`);
    process.exit(error.exitCode);
  }
  err(error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exit(1);
});
