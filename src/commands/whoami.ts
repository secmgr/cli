import { credentials, request } from "../api.js";
import { findProject } from "../config.js";
import { out } from "../output.js";

export async function whoami() {
  const creds = credentials();
  if (creds.kind === "token") {
    out(`Using the service token in SECMGR_TOKEN on ${creds.host}`);
    return;
  }
  const session = await request<{ user: { email: string } } | null>(creds, "GET", "/api/auth/get-session");
  if (!session) {
    out("Your session expired. Run secmgr login.");
    process.exitCode = 1;
    return;
  }
  out(`${session.user.email} on ${creds.host}`);
  const linked = findProject();
  if (linked) out(`Linked to ${linked.project.workspace}/${linked.project.project}, env ${linked.project.env}`);
}
