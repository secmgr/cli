import { DEFAULT_HOST, findProject, type Project, readAuth } from "./config.js";
import { CliError } from "./output.js";
import { VERSION } from "./version.js";

export const USER_AGENT = `secmgr-cli/${VERSION}`;

export type Credentials = { host: string; token: string; kind: "user" | "token" };
type Query = Record<string, string | undefined>;

export const hostFor = (saved?: string) => (process.env.SECMGR_HOST || saved || DEFAULT_HOST).replace(/\/+$/, "");

// A SECMGR_TOKEN service token wins over the saved login, so CI never depends on a person's session.
export function credentials(): Credentials {
  const token = process.env.SECMGR_TOKEN;
  if (token) return { host: hostFor(), token, kind: "token" };
  const auth = readAuth();
  if (!auth) throw new CliError("You are not signed in. Run secmgr login.");
  return { host: hostFor(auth.host), token: auth.token, kind: "user" };
}

export class ApiError extends CliError {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

export async function request<T>(
  creds: Credentials,
  method: string,
  pathname: string,
  { query, body }: { query?: Query; body?: unknown } = {},
): Promise<T> {
  const url = new URL(pathname, creds.host);
  for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, value);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        "user-agent": USER_AGENT,
        authorization: `Bearer ${creds.token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new CliError(`Could not reach ${creds.host}. Check your connection or the --host you signed in with.`);
  }
  if (res.ok) return (res.headers.get("content-type")?.includes("json") ? res.json() : res.text()) as Promise<T>;
  if (res.status === 401) {
    throw new ApiError(
      creds.kind === "token"
        ? "SECMGR_TOKEN was not accepted. It may be revoked or expired."
        : "Your session expired. Run secmgr login.",
      401,
      "unauthorized",
    );
  }
  const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  throw new ApiError(
    data?.error?.message ?? `${method} ${pathname} failed with ${res.status}`,
    res.status,
    data?.error?.code ?? "",
  );
}

export type Target = { creds: Credentials; query: Query; label?: string };

// What run, export and secrets act on: the token's own environment, or the linked project's.
export function target(envFlag?: string): Target {
  const creds = credentials();
  if (creds.kind === "token") return { creds, query: {} };
  const linked = findProject();
  if (!linked) throw new CliError("This folder is not linked to a project. Run secmgr link.");
  const env = envFlag || process.env.SECMGR_ENV || linked.project.env;
  const p: Project = { ...linked.project, env };
  return { creds, query: { workspace: p.workspace, project: p.project, env }, label: `${p.project}/${env}` };
}

export type Secrets = { project: string; environment: string; values: Record<string, string> };

export const fetchSecrets = (t: Target) => request<Secrets>(t.creds, "GET", "/api/v1/secrets", { query: t.query });
