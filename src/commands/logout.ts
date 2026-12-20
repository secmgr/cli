import { hostFor, USER_AGENT } from "../api.js";
import { clearAuth, readAuth } from "../config.js";
import { out } from "../output.js";

export async function logout() {
  const auth = readAuth();
  if (!auth) {
    out("You are not signed in.");
    return;
  }
  // End the session on the server too. If that fails (offline, already expired), still forget it locally.
  await fetch(new URL("/api/auth/sign-out", hostFor(auth.host)), {
    method: "POST",
    headers: { authorization: `Bearer ${auth.token}`, "content-type": "application/json", "user-agent": USER_AGENT },
    body: "{}",
  }).catch(() => {});
  clearAuth();
  out(`Signed out ${auth.email}`);
}
