const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { spawn, execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const dataDir = path.join(root, "server", "data", "local-current");
const runtimeDir = path.join(root, "server", "data", "local-runtime");
const pidFile = path.join(runtimeDir, "server.json");
const logFile = path.join(runtimeDir, "server.log");
const entry = path.join(root, "server", "server.js");

function runningServer() {
  try {
    const record = JSON.parse(fs.readFileSync(pidFile, "utf8"));
    if (!Number.isInteger(record.pid) || record.pid <= 0) return null;
    process.kill(record.pid, 0);
    const command = execFileSync("ps", ["-p", String(record.pid), "-o", "command="], { encoding: "utf8" });
    return command.includes(entry) ? record : null;
  } catch { return null; }
}

function portAvailable(port) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", (error) => {
      if (error.code === "EADDRINUSE") resolve(false);
      else reject(error);
    });
    probe.listen(port, "127.0.0.1", () => probe.close((error) => error ? reject(error) : resolve(true)));
  });
}

async function start() {
  const existing = runningServer();
  if (existing) {
    console.log(`Local planner is running: ${existing.url}`);
    return;
  }
  for (const file of ["planner.sqlite", "users.json", "session-secret"]) {
    if (!fs.existsSync(path.join(dataDir, file))) throw new Error(`Missing restored data: ${file}`);
  }
  if (!fs.existsSync(path.join(root, "dist", "index.html"))) throw new Error("Run npm run build first");
  if (!fs.existsSync(path.join(root, ".server-dist", "shared", "domain.js"))) throw new Error("Run npm run build first");
  let port = 3001;
  while (!(await portAvailable(port))) {
    port += 1;
    if (port > 3010) throw new Error("No free local port in 3001-3010");
  }
  fs.mkdirSync(runtimeDir, { recursive: true, mode: 0o700 });
  const output = fs.openSync(logFile, "a", 0o600);
  const child = spawn(process.execPath, [entry], {
    cwd: root,
    detached: true,
    stdio: ["ignore", output, output],
    env: {
      ...process.env,
      API_HOST: "127.0.0.1",
      API_PORT: String(port),
      WOW_DATA_DIR: dataDir,
      WOW_USERS_FILE: path.join(dataDir, "users.json"),
      WOW_SESSION_SECRET_FILE: path.join(dataDir, "session-secret"),
      // Локальная копия содержит боевой вебхук: публикация в Discord только по явному WOW_LOCAL_DISCORD=enabled.
      WOW_DISCORD_WEBHOOK_FILE: process.env.WOW_LOCAL_DISCORD === "enabled"
        ? path.join(dataDir, "discord-webhook-url")
        : path.join(runtimeDir, "discord-disabled"),
      WOW_ARMORY_AUTOMATIC_REFRESH: "disabled"
    }
  });
  fs.closeSync(output);
  await new Promise((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  const record = { pid: child.pid, port, url: `http://127.0.0.1:${port}`, dataDir };
  fs.writeFileSync(pidFile, JSON.stringify(record, null, 2) + "\n", { mode: 0o600 });
  child.unref();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (!runningServer()) throw new Error(`Local server stopped; see ${logFile}`);
    try {
      const response = await fetch(`${record.url}/api/auth/session`, { signal: AbortSignal.timeout(1000) });
      if (response.status === 401 || response.ok) {
        console.log(`Local planner is running: ${record.url}`);
        console.log(`Data: ${dataDir}`);
        return;
      }
    } catch { /* The service may still be initializing. */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Local server did not become ready; see ${logFile}`);
}

async function main() {
  const action = process.argv[2] || "start";
  if (action === "start") return start();
  const record = runningServer();
  if (action === "status") {
    console.log(record ? `Local planner is running: ${record.url}` : "Local planner is stopped");
    return;
  }
  if (action === "stop") {
    if (record) {
      process.kill(record.pid, "SIGTERM");
      for (let attempt = 0; attempt < 40 && runningServer(); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (runningServer()) throw new Error("Local server is still stopping; try again shortly");
    }
    fs.rmSync(pidFile, { force: true });
    console.log("Local planner is stopped");
    return;
  }
  throw new Error("Use start, stop or status");
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
