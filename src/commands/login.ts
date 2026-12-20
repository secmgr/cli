import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { hostFor, request, USER_AGENT } from "../api.js";
import { CLIENT_ID, writeAuth } from "../config.js";
import { CliError, err, out } from "../output.js";
import { interactive } from "../prompt.js";

const GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";

type DeviceCode = {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
};
type DeviceToken = { access_token?: string; error?: string; error_description?: string };

async function post<T>(host: string, pathname: string, body: unknown) {
  try {
    const res = await fetch(new URL(pathname, host), {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": USER_AGENT },
      body: JSON.stringify(body),
    });
    return (await res.json()) as T;
  } catch {
    throw new CliError(`Could not reach ${host}. Check the address and your connection.`);
  }
}

function openBrowser(url: string) {
  const [cmd, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}

const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

export async function login(args: string[]) {
  const { values } = parseArgs({ args, options: { host: { type: "string" } } });
  const host = hostFor(values.host);
  const code = await post<DeviceCode & { error_description?: string }>(host, "/api/auth/device/code", {
    client_id: CLIENT_ID,
  });
  if (!code.device_code) throw new CliError(code.error_description ?? `${host} did not start a sign in.`);

  const shown = code.user_code.replace(/^(.{4})(.{4})$/, "$1-$2");
  err(`Your code is ${shown}. Approve it at ${code.verification_uri}`);
  if (interactive()) {
    err("Opening your browser…");
    openBrowser(code.verification_uri_complete);
  }

  // Poll as RFC 8628 says: wait the interval, back off 5s on slow_down, stop on anything final.
  let interval = code.interval;
  const deadline = Date.now() + code.expires_in * 1000;
  while (Date.now() < deadline) {
    await sleep(interval);
    const result = await post<DeviceToken>(host, "/api/auth/device/token", {
      grant_type: GRANT_TYPE,
      device_code: code.device_code,
      client_id: CLIENT_ID,
    });
    if (result.access_token) {
      const creds = { host, token: result.access_token, kind: "user" as const };
      const session = await request<{ user: { email: string } }>(creds, "GET", "/api/auth/get-session");
      writeAuth({ host, token: result.access_token, email: session.user.email });
      out(`Signed in as ${session.user.email}`);
      return;
    }
    if (result.error === "authorization_pending") continue;
    if (result.error === "slow_down") {
      interval += 5;
      continue;
    }
    if (result.error === "access_denied") throw new CliError("Sign in was denied in the browser.");
    if (result.error === "expired_token") break;
    throw new CliError(result.error_description ?? "Sign in failed. Run secmgr login again.");
  }
  throw new CliError("The code expired before it was approved. Run secmgr login again.");
}
