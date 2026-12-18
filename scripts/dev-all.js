const { spawn } = require("child_process");

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
let children = [];
let stopping = false;

function run(command, args) {
  return spawn(command, args, { stdio: "inherit", env: process.env });
}

function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(exitCode), 250);
}

const build = run(npmCommand, ["run", "build:shared"]);
children = [build];
build.on("exit", (code) => {
  if (code !== 0) return stop(code || 1);

  const api = run(process.execPath, ["server/server.js"]);
  const client = run(npmCommand, ["run", "dev", "--", "--host", "127.0.0.1"]);
  children = [api, client];

  api.on("exit", (exitCode) => stop(exitCode || 0));
  client.on("exit", (exitCode) => stop(exitCode || 0));
});

build.on("error", () => stop(1));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
