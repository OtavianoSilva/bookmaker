import { execFile, spawn } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
export const VIVLIOSTYLE_VERSION = "11.6.0";

export type VivliostyleRun = {
  inputFile: string;
  outputFile: string;
  cwd: string;
  timeoutMs: number;
  browserPath?: string;
};

export type VivliostyleRunner = (input: VivliostyleRun) => Promise<void>;

export function createVivliostyleRunner(options: { cliPath: string; nodePath?: string; spawnProcess?: typeof spawn; terminateProcess?: (pid?: number) => Promise<void> }): VivliostyleRunner {
  const cliPath = path.resolve(options.cliPath);
  const nodePath = options.nodePath ?? process.execPath;
  return async ({ inputFile, outputFile, cwd, timeoutMs, browserPath }) => {
    const safeCwd = path.resolve(cwd);
    const safeInput = path.resolve(inputFile);
    const safeOutput = path.resolve(outputFile);
    if (!isInside(safeCwd, safeInput) || !isInside(safeCwd, safeOutput)) throw new Error("Export paths must be inside the controlled working directory.");
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000) throw new Error("Invalid export timeout.");

    const selectedBrowser = browserPath ?? process.env.BOOKMAKER_BROWSER_PATH;
    const env = minimalEnvironment(selectedBrowser);
    const args = [cliPath, "build", safeInput, "--output", safeOutput, "--viewer-param", "allowScripts=false"];
    if (selectedBrowser) args.push("--executable-browser", path.resolve(selectedBrowser));
    const child = (options.spawnProcess ?? spawn)(nodePath, args, {
      cwd: safeCwd,
      env,
      shell: false,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: ["ignore", "ignore", "pipe"],
    });

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let stderrTail = "";
      child.stderr?.on("data", (chunk: Buffer | string) => {
        stderrTail = `${stderrTail}${chunk.toString("utf8")}`.slice(-4_096);
      });
      const runnerError = (message: string, code: string, details: Record<string, unknown> = {}) =>
        Object.assign(new Error(message), { code, ...details, stderrTail });
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error); else resolve();
      };
      const timer = setTimeout(() => {
        void (options.terminateProcess ?? terminateTree)(child.pid).finally(() => finish(runnerError("Vivliostyle timed out.", "TIMEOUT")));
      }, timeoutMs);
      child.once("error", (error) => finish(runnerError("Vivliostyle could not start.", "RUNNER_START", { cause: error })));
      child.once("close", (code, signal) => {
        if (code === 0) finish();
        else finish(runnerError("Vivliostyle failed.", "VIVLIOSTYLE_FAILED", { exitCode: code, signal }));
      });
    });
  };
}

export function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function minimalEnvironment(browserPath?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH ?? "", NODE_ENV: "production" };
  for (const key of ["SystemRoot", "WINDIR", "COMSPEC", "TEMP", "TMP", "HOME", "LANG", "LC_ALL"]) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  if (browserPath) {
    const resolvedBrowser = path.resolve(browserPath);
    env.PUPPETEER_EXECUTABLE_PATH = resolvedBrowser;
    env.BOOKMAKER_BROWSER_PATH = resolvedBrowser;
  }
  return env;
}

async function terminateTree(pid?: number): Promise<void> {
  if (!pid) return;
  if (process.platform === "win32") {
    try { await execFileAsync("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true, timeout: 10_000 }); } catch { /* already exited */ }
    return;
  }
  try { process.kill(-pid, "SIGKILL"); } catch { /* already exited */ }
}
