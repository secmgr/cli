import { stdout } from "node:process";
import { parseArgs } from "node:util";
import { ApiError, fetchSecrets, request, type Target, target } from "../api.js";
import { CliError, out } from "../output.js";
import { ask, interactive } from "../prompt.js";

const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

export async function secrets(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { env: { type: "string", short: "e" }, confirm: { type: "string" } },
  });
  const [action, ...rest] = positionals;
  const t = target(values.env);
  if (action === "get") return get(t, rest);
  if (action === "set") return set(t, rest, values.confirm);
  throw new CliError("Use secmgr secrets get <KEY> or secmgr secrets set <KEY=value>...", 2);
}

async function get(t: Target, keys: string[]) {
  if (keys.length !== 1) throw new CliError("Name one key: secmgr secrets get <KEY>", 2);
  const { values, project, environment } = await fetchSecrets(t);
  const value = values[keys[0]!];
  if (value === undefined) throw new CliError(`${keys[0]} is not set in ${project}/${environment}`);
  // No trailing newline, so $(secmgr secrets get KEY) gives the exact value.
  stdout.write(value);
}

async function set(t: Target, pairs: string[], confirm?: string) {
  if (!pairs.length) throw new CliError("Give at least one KEY=value: secmgr secrets set API_KEY=abc", 2);
  const entries = pairs.map((pair) => {
    const at = pair.indexOf("=");
    const key = pair.slice(0, at);
    if (at < 1 || !KEY.test(key)) throw new CliError(`"${pair}" is not KEY=value. Keys use letters, digits and _.`, 2);
    return { key, value: pair.slice(at + 1) };
  });
  const { values: current, environment } = await fetchSecrets(t);
  const changes = entries.map(({ key, value }) => ({ op: key in current ? "edit" : "add", key, value }));
  const save = (confirmName?: string) =>
    request<{ count: number }>(t.creds, "PUT", "/api/v1/secrets", {
      query: t.query,
      body: { changes, confirm: confirmName, message: "Set from the CLI" },
    });

  let result: { count: number };
  try {
    result = await save(confirm);
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "confirm_required") || !interactive()) {
      if (error instanceof ApiError && error.code === "confirm_required")
        throw new CliError(`${environment} is protected. Pass --confirm ${environment} to save.`);
      throw error;
    }
    const typed = await ask(`${environment} is protected. Type its name to save: `);
    if (typed !== environment) throw new CliError("Name did not match. Nothing was saved.");
    result = await save(typed);
  }
  out(`Saved ${result.count} ${result.count === 1 ? "change" : "changes"} to ${environment}`);
}
