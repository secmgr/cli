import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// Keep only what a shell needs to find programs, so the developer's own SECMGR_* never leaks in.
const baseEnv = Object.fromEntries(
  ["PATH", "Path", "PATHEXT", "SystemRoot", "ComSpec", "TEMP", "TMP"].flatMap((k) =>
    process.env[k] ? [[k, process.env[k]!]] : [],
  ),
);
const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), "index.js");
const SESSION = "session-token";
const TOKEN = "smg_live_test";

const VALUES: Record<string, Record<string, string>> = {
  development: { FOO: "dev", EMPTY: "" },
  staging: { FOO: "staging" },
  production: { FOO: "prod" },
};

type Seen = { method: string; url: URL; auth: string; agent: string; body: unknown };

// A stand-in for the secmgr API with just the routes the CLI calls.
function stubServer(seen: Seen[]) {
  let polls = 0;
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks).toString();
    const url = new URL(req.url!, "http://stub");
    const auth = req.headers.authorization ?? "";
    seen.push({
      method: req.method!,
      url,
      auth,
      agent: req.headers["user-agent"] ?? "",
      body: raw ? JSON.parse(raw) : null,
    });
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const route = `${req.method} ${url.pathname}`;
    if (route === "POST /api/auth/device/code")
      return json(200, {
        device_code: "dc",
        user_code: "ABCDEFGH",
        verification_uri: "http://stub/device",
        verification_uri_complete: "http://stub/device?user_code=ABCDEFGH",
        expires_in: 60,
        interval: 0,
      });
    if (route === "POST /api/auth/device/token")
      return polls++ === 0 ? json(400, { error: "authorization_pending" }) : json(200, { access_token: SESSION });
    if (route === "POST /api/auth/sign-out") return json(200, { success: true });
    const user = auth === `Bearer ${SESSION}`;
    const token = auth === `Bearer ${TOKEN}`;
    if (!user && !token) return json(401, { error: { code: "unauthorized", message: "Sign in to continue" } });
    if (route === "GET /api/auth/get-session") return json(200, { user: { email: "maya@lumen.dev" } });
    if (route === "GET /api/v1/workspaces") return json(200, { workspaces: [{ slug: "acme", name: "Acme" }] });
    if (route === "GET /api/v1/workspaces/acme/snapshot")
      return json(200, {
        projects: [{ id: "p1", name: "lumen-api", archived: false }],
        environments: ["development", "staging", "production"].map((name, order) => ({
          projectId: "p1",
          name,
          order,
          protected: name === "production",
        })),
      });
    const env = token ? "development" : (url.searchParams.get("env") ?? "");
    if (route === "GET /api/v1/secrets") {
      if (url.searchParams.get("format") === "dotenv") {
        res.writeHead(200, { "content-type": "text/plain" });
        return res.end(
          `${Object.entries(VALUES[env]!)
            .map(([k, v]) => `${k}=${v}`)
            .join("\n")}\n`,
        );
      }
      return json(200, { project: "lumen-api", environment: env, values: VALUES[env] });
    }
    if (route === "PUT /api/v1/secrets") {
      const body = JSON.parse(raw) as { changes: unknown[]; confirm?: string };
      if (env === "production" && body.confirm !== "production")
        return json(409, { error: { code: "confirm_required", message: "production is protected" } });
      return json(200, { changeSetId: "cs", count: body.changes.length });
    }
    json(404, { error: { code: "not_found", message: `${route} not found` } });
  });
}

describe("commands against a stub API", () => {
  const seen: Seen[] = [];
  const server = stubServer(seen);
  let host: string;
  let home: string;
  let app: string;

  const cli = (args: string[], env: Record<string, string> = {}, cwd = app) =>
    new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
      execFile(
        process.execPath,
        [bin, ...args],
        { cwd, env: { ...baseEnv, XDG_CONFIG_HOME: home, SECMGR_HOST: host, ...env } },
        (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, stdout, stderr }),
      );
    });

  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    home = mkdtempSync(path.join(tmpdir(), "secmgr-home-"));
    app = mkdtempSync(path.join(tmpdir(), "secmgr-app-"));
  });

  after(() => server.close());

  test("refuses to run before login", async () => {
    const { code, stderr } = await cli(["run", "--", "node", "-e", ""]);
    assert.equal(code, 1);
    assert.match(stderr, /Run secmgr login/);
  });

  test("login polls until approved and saves the session privately", async () => {
    const { code, stdout, stderr } = await cli(["login"]);
    assert.equal(code, 0, stderr);
    assert.match(stderr, /ABCD-EFGH/);
    assert.match(stdout, /Signed in as maya@lumen\.dev/);
    const file = path.join(home, "secmgr", "auth.json");
    assert.equal(JSON.parse(readFileSync(file, "utf8")).token, SESSION);
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.match(seen.at(-1)!.agent, /^secmgr-cli\//);
  });

  test("link writes .secmgr with the first environment", async () => {
    const { code, stderr } = await cli(["link", "lumen-api"]);
    assert.equal(code, 0, stderr);
    assert.deepEqual(JSON.parse(readFileSync(path.join(app, ".secmgr"), "utf8")), {
      workspace: "acme",
      project: "lumen-api",
      env: "development",
    });
  });

  test("run injects secrets over the shell's values and keeps the exit code", async () => {
    const sub = path.join(app, "packages", "api");
    mkdirSync(sub, { recursive: true });
    const script = "console.log(process.env.FOO); process.exit(7)";
    const { code, stdout, stderr } = await cli(["run", "--", "node", "-e", script], { FOO: "shell" }, sub);
    assert.equal(code, 7);
    assert.equal(stdout.trim(), "dev");
    assert.match(stderr, /Injected 2 secrets from lumen-api\/development/);
  });

  test("--env beats SECMGR_ENV, which beats .secmgr", async () => {
    const print = ["--", "node", "-e", "console.log(process.env.FOO)"];
    assert.equal((await cli(["run", ...print], { SECMGR_ENV: "staging" })).stdout.trim(), "staging");
    assert.equal(
      (await cli(["run", "--env", "production", ...print], { SECMGR_ENV: "staging" })).stdout.trim(),
      "prod",
    );
  });

  test("env use changes the default and rejects unknown names", async () => {
    assert.equal((await cli(["env", "use", "staging"])).code, 0);
    assert.match((await cli(["env"])).stdout, /\* staging/);
    assert.equal((await cli(["env", "use", "nope"])).code, 1);
    await cli(["env", "use", "development"]);
  });

  test("export prints dotenv or JSON to stdout", async () => {
    assert.equal((await cli(["export"])).stdout, "FOO=dev\nEMPTY=\n");
    assert.deepEqual(JSON.parse((await cli(["export", "--format", "json"])).stdout), VALUES.development);
  });

  test("secrets get prints the bare value and set picks add or edit", async () => {
    assert.equal((await cli(["secrets", "get", "FOO"])).stdout, "dev");
    const { code } = await cli(["secrets", "set", "FOO=x", "NEW=a=b"]);
    assert.equal(code, 0);
    const put = seen.findLast((s) => s.method === "PUT")!;
    assert.deepEqual((put.body as { changes: unknown }).changes, [
      { op: "edit", key: "FOO", value: "x" },
      { op: "add", key: "NEW", value: "a=b" },
    ]);
  });

  test("a protected environment needs --confirm when there is no terminal", async () => {
    const refused = await cli(["secrets", "set", "--env", "production", "FOO=x"]);
    assert.equal(refused.code, 1);
    assert.match(refused.stderr, /--confirm production/);
    assert.equal((await cli(["secrets", "set", "--env", "production", "--confirm", "production", "FOO=x"])).code, 0);
  });

  test("SECMGR_TOKEN wins over the saved login and the linked env", async () => {
    const { stdout } = await cli(["run", "--env", "staging", "--", "node", "-e", "console.log(process.env.FOO)"], {
      SECMGR_TOKEN: TOKEN,
    });
    assert.equal(stdout.trim(), "dev");
    assert.equal(seen.at(-1)!.auth, `Bearer ${TOKEN}`);
  });

  test("run needs -- before the command and reports a missing command", async () => {
    assert.equal((await cli(["run", "node"])).code, 2);
    // cmd.exe reports an unknown command with exit code 1 instead of 127.
    const missing = await cli(["run", "--", "definitely-not-a-command"]);
    assert.equal(missing.code, process.platform === "win32" ? 1 : 127);
  });

  test("run passes awkward arguments through unchanged", async () => {
    const awkward = ["a b", 'say "hi"', "x&y|z", "(paren)", "semi;colon", "back\\slash\\"];
    const { stdout } = await cli([
      "run",
      "--",
      "node",
      "-e",
      "console.log(JSON.stringify(process.argv.slice(1)))",
      ...awkward,
    ]);
    assert.deepEqual(JSON.parse(stdout), awkward);
  });

  test("a bad .secmgr says how to fix it", async () => {
    const broken = mkdtempSync(path.join(tmpdir(), "secmgr-broken-"));
    writeFileSync(path.join(broken, ".secmgr"), "{nope");
    const { code, stderr } = await cli(["export"], {}, broken);
    assert.equal(code, 1);
    assert.match(stderr, /not valid JSON/);
  });

  test("logout forgets the session", async () => {
    assert.match((await cli(["logout"])).stdout, /Signed out maya@lumen\.dev/);
    assert.equal((await cli(["whoami"])).code, 1);
  });
});
