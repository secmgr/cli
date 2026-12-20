import { stdout } from "node:process";
import { parseArgs } from "node:util";
import { fetchSecrets, request, target } from "../api.js";
import { CliError } from "../output.js";

export async function exportSecrets(args: string[]) {
  const { values } = parseArgs({
    args,
    options: { env: { type: "string", short: "e" }, format: { type: "string", short: "f", default: "dotenv" } },
  });
  const t = target(values.env);
  if (values.format === "json") {
    stdout.write(`${JSON.stringify((await fetchSecrets(t)).values, null, 2)}\n`);
    return;
  }
  if (values.format !== "dotenv") throw new CliError(`Unknown format "${values.format}". Use dotenv or json.`, 2);
  stdout.write(await request<string>(t.creds, "GET", "/api/v1/secrets", { query: { ...t.query, format: "dotenv" } }));
}
