import { stderr, stdin } from "node:process";
import { createInterface } from "node:readline/promises";
import { CliError } from "./output.js";

export const interactive = () => Boolean(stdin.isTTY && stderr.isTTY);

export async function ask(question: string) {
  const rl = createInterface({ input: stdin, output: stderr });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

// Picks from a numbered list. Without a terminal it fails with a hint, so scripts never hang on a prompt.
export async function choose<T>(what: string, items: T[], label: (item: T) => string, flag: string): Promise<T> {
  if (items.length === 1) return items[0]!;
  if (!interactive()) throw new CliError(`Pick a ${what} with ${flag}: ${items.map(label).join(", ")}`);
  items.forEach((item, i) => {
    stderr.write(`  ${i + 1}) ${label(item)}\n`);
  });
  for (;;) {
    const answer = await ask(`Choose a ${what} [1-${items.length}]: `);
    const picked = items[Number(answer) - 1] ?? items.find((item) => label(item) === answer);
    if (picked) return picked;
  }
}
