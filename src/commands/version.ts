import { out } from "../output.js";
import { VERSION } from "../version.js";

export function version() {
  out(`secmgr ${VERSION} (node ${process.versions.node}, ${process.platform}-${process.arch})`);
}
