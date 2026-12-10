import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import path from "node:path";
import { PassThrough } from "node:stream";
import { createVivliostyleRunner } from "../src/vivliostyle-runner";

const cwd = path.resolve("runner-test");
const spawnCalls: Array<{ command: string; args: string[]; options: Record<string, unknown> }> = [];
const child = new EventEmitter() as EventEmitter & { pid: number };
child.pid = 321;
const runner = createVivliostyleRunner({
  cliPath: path.join(cwd, "cli.js"),
  nodePath: "node-test",
  spawnProcess: ((command: string, args: string[], options: Record<string, unknown>) => {
    spawnCalls.push({ command, args, options });
    return child as never;
  }) as never,
});
const run = runner({ inputFile: path.join(cwd, "book.html"), outputFile: path.join(cwd, "book.pdf"), cwd, timeoutMs: 2_000, browserPath: path.join(cwd, "browser.exe") });
assert.deepEqual(spawnCalls[0]?.args, [
  path.join(cwd, "cli.js"), "build", path.join(cwd, "book.html"), "--output", path.join(cwd, "book.pdf"),
  "--viewer-param", "allowScripts=false", "--executable-browser", path.join(cwd, "browser.exe"),
]);
assert.equal(spawnCalls[0]?.options.shell, false);
assert.equal((spawnCalls[0]?.options.env as NodeJS.ProcessEnv).NODE_ENV, "production");
child.emit("close", 0, null);
await run;

let terminated = false;
const timeoutRunner = createVivliostyleRunner({
  cliPath: path.join(cwd, "cli.js"),
  spawnProcess: (() => child) as never,
  terminateProcess: async (pid) => { assert.equal(pid, 321); terminated = true; },
});
await assert.rejects(timeoutRunner({ inputFile: path.join(cwd, "book.html"), outputFile: path.join(cwd, "book.pdf"), cwd, timeoutMs: 1_000 }), (error: Error & { code?: string }) => error.code === "TIMEOUT");
assert.equal(terminated, true, "timeout must terminate the process tree");

const failedChild = new EventEmitter() as EventEmitter & { pid: number; stderr: PassThrough };
failedChild.pid = 654;
failedChild.stderr = new PassThrough();
const failedRunner = createVivliostyleRunner({
  cliPath: path.join(cwd, "cli.js"),
  spawnProcess: (() => failedChild) as never,
});
const failedRun = failedRunner({ inputFile: path.join(cwd, "book.html"), outputFile: path.join(cwd, "book.pdf"), cwd, timeoutMs: 2_000 });
failedChild.stderr.write("diagnóstico curto");
failedChild.emit("close", 1, null);
await assert.rejects(failedRun, (error: Error & { code?: string; stderrTail?: string }) => error.code === "VIVLIOSTYLE_FAILED" && error.stderrTail === "diagnóstico curto");
process.stdout.write("✓ runner usa argumentos separados, limita stderr e cobre timeout/falha do processo\n");
