import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kids = [];

function run(command, args) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  kids.push(child);
  child.on("exit", (code, signal) => {
    if (signal) return;
    for (const k of kids) {
      if (k !== child && !k.killed) k.kill("SIGTERM");
    }
    process.exit(code ?? 0);
  });
}

function shutdown() {
  for (const k of kids) {
    if (!k.killed) k.kill("SIGTERM");
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

run(process.execPath, ["--watch", path.join(root, "server/api.js")]);
run(path.join(root, "node_modules/.bin/vite"), []);
