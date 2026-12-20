import { request } from "../api.js";
import { findProject, writeProject } from "../config.js";
import { CliError, out } from "../output.js";
import { environmentsOf, type Snapshot, userCredentials } from "./link.js";

export async function env(args: string[]) {
  const [action, name] = args;
  if (action && action !== "use")
    throw new CliError(`Unknown env action "${action}". Use secmgr env or secmgr env use <name>.`, 2);
  if (action === "use" && !name) throw new CliError("Name the environment: secmgr env use <name>", 2);

  const creds = userCredentials();
  const linked = findProject();
  if (!linked) throw new CliError("This folder is not linked to a project. Run secmgr link.");
  const { workspace, project } = linked.project;
  const snapshot = await request<Snapshot>(creds, "GET", `/api/v1/workspaces/${workspace}/snapshot`);
  const found = snapshot.projects.find((p) => p.name === project);
  if (!found) throw new CliError(`Project ${project} is gone or you lost access. Run secmgr link again.`);
  const envs = environmentsOf(snapshot, found.id);

  if (action === "use") {
    if (!envs.some((e) => e.name === name))
      throw new CliError(`No environment "${name}" in ${project}. Environments: ${envs.map((e) => e.name).join(", ")}`);
    writeProject(linked.path, { ...linked.project, env: name! });
    out(`Now using ${project}/${name}`);
    return;
  }
  for (const e of envs) {
    out(`${e.name === linked.project.env ? "*" : " "} ${e.name}${e.protected ? "  (protected)" : ""}`);
  }
}
