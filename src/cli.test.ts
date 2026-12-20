import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), "index.js");

test("prints the version", async () => {
  const { stdout } = await run(process.execPath, [bin, "version"]);
  assert.match(stdout, /^secmgr \d+\.\d+\.\d+/);
});

test("prints help with no command", async () => {
  const { stdout } = await run(process.execPath, [bin]);
  assert.match(stdout, /Usage: secmgr <command>/);
});

test("exits 2 on an unknown command", async () => {
  await assert.rejects(run(process.execPath, [bin, "nope"]), (error: { code: number; stderr: string }) => {
    assert.equal(error.code, 2);
    assert.match(error.stderr, /Unknown command "nope"/);
    return true;
  });
});
