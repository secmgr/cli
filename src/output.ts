import { stderr, stdout } from "node:process";

export const out = (line = "") => {
  stdout.write(`${line}\n`);
};

export const err = (line = "") => {
  stderr.write(`${line}\n`);
};

export class CliError extends Error {
  constructor(
    message: string,
    readonly exitCode = 1,
  ) {
    super(message);
  }
}
