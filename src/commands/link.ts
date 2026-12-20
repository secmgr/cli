import path from "node:path";
import { parseArgs } from "node:util";
import { type Credentials, credentials, request } from "../api.js";
import { PROJECT_FILE, writeProject } from "../config.js";
import { CliError, out } from "../output.js";
import { choose } from "../prompt.js";

type Workspace = { slug: string; name: string };
export type Snapshot = {
  projects: { id: string; name: string; archived: boolean }[];
  environments: { projectId: string; name: string; order: number; protected: boolean }[];
};

export const userCredentials = (): Credentials => {
  const creds = credentials();
  if (creds.kind === "token") throw new CliError("This command needs a signed in user, not SECMGR_TOKEN.");
  return creds;
};

export const environmentsOf = (snapshot: Snapshot, projectId: string) =>
  snapshot.environments.filter((e) => e.projectId === projectId).sort((a, b) => a.order - b.order);

export async function link(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { workspace: { type: "string", short: "w" }, env: { type: "string", short: "e" } },
  });
  const creds = userCredentials();

  const { workspaces } = await request<{ workspaces: Workspace[] }>(creds, "GET", "/api/v1/workspaces");
  if (!workspaces.length) throw new CliError("You are not in any workspace yet. Create one at secmgr first.");
  const workspace = values.workspace
    ? workspaces.find((w) => w.slug === values.workspace)
    : await choose("workspace", workspaces, (w) => w.slug, "--workspace");
  if (!workspace)
    throw new CliError(`No workspace "${values.workspace}". Yours: ${workspaces.map((w) => w.slug).join(", ")}`);

  const snapshot = await request<Snapshot>(creds, "GET", `/api/v1/workspaces/${workspace.slug}/snapshot`);
  const projects = snapshot.projects.filter((p) => !p.archived);
  if (!projects.length) throw new CliError(`${workspace.slug} has no projects yet.`);
  const wanted = positionals[0];
  const project = wanted
    ? projects.find((p) => p.name === wanted)
    : await choose("project", projects, (p) => p.name, "secmgr link <project>");
  if (!project)
    throw new CliError(
      `No project "${wanted}" in ${workspace.slug}. Projects: ${projects.map((p) => p.name).join(", ")}`,
    );

  const envs = environmentsOf(snapshot, project.id);
  const env = values.env ?? envs[0]?.name;
  if (!env || !envs.some((e) => e.name === env))
    throw new CliError(
      `No environment "${env}" in ${project.name}. Environments: ${envs.map((e) => e.name).join(", ")}`,
    );

  const file = path.join(process.cwd(), PROJECT_FILE);
  writeProject(file, { workspace: workspace.slug, project: project.name, env });
  out(`Linked ${project.name} (env ${env}). Wrote ${PROJECT_FILE}, commit it so your team gets the same setup.`);
}
