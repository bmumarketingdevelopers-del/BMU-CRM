// `pnpm dev`: creates env files, starts a database (no Docker needed), applies
// migrations, loads BMU data, then runs the website and API together.
// Safe to run every time; each step skips itself when there's nothing to do.
import { execSync, spawn, spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import net from "node:net";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const run = (cmd) => execSync(cmd, { cwd: root, stdio: "inherit" });
const say = (msg) => console.log(`\x1b[32m[bmu]\x1b[0m ${msg}`);
const fail = (msg) => {
  console.error(`\n\x1b[31m[bmu] ${msg}\x1b[0m\n`);
  process.exit(1);
};
const startServers = !process.argv.includes("--prepare-only");

// 1. Env files. Fallback contents in case an example file is missing (some unzip tools drop dotfiles).
const defaults = {
  "apps/api/.env": [
    'DATABASE_URL="postgresql://bmu:bmu@localhost:5432/bmu_hub?schema=public"',
    'REDIS_URL="redis://localhost:6379"',
    "PORT=4000",
    'CORS_ORIGINS="http://localhost:3000"',
    'JWT_SECRET="dev-only-change-me"',
    "NODE_ENV=development",
    "OWNER_EMAIL=bmumarketingpaidtools@gmail.com",
  ],
  "apps/web/.env.local": ["API_URL=http://localhost:4000"],
};

for (const [from, to] of [
  ["apps/api/.env.example", "apps/api/.env"],
  ["apps/web/.env.example", "apps/web/.env.local"],
]) {
  const target = join(root, to);
  const source = join(root, from);
  if (!existsSync(target)) {
    if (existsSync(source)) copyFileSync(source, target);
    else writeFileSync(target, defaults[to].join("\n") + "\n");
    say(`Created ${to}`);
    continue;
  }
  // Add settings introduced in newer versions without touching existing values.
  const current = readFileSync(target, "utf8");
  const lines = existsSync(source) ? readFileSync(source, "utf8").split(/\r?\n/) : defaults[to];
  const missing = lines.filter((l) => /^[A-Z_]+=/.test(l) && !new RegExp(`^${l.split("=")[0]}=`, "m").test(current));
  if (missing.length) {
    appendFileSync(target, (current.endsWith("\n") ? "" : "\n") + missing.join("\n") + "\n");
    say(`Added ${missing.map((l) => l.split("=")[0]).join(", ")} to ${to}`);
  }
}

// 2. Database. Uses one already running on the port (yours or Docker); otherwise
// starts a private Postgres stored in .bmu-data/ inside this folder.
const envText = readFileSync(join(root, "apps/api/.env"), "utf8");
const dbUrl = new URL((envText.match(/^DATABASE_URL="?([^"\r\n]+)"?/m) ?? [])[1] ?? "postgresql://bmu:bmu@localhost:5432/bmu_hub");
const db = {
  user: decodeURIComponent(dbUrl.username || "bmu"),
  password: decodeURIComponent(dbUrl.password || "bmu"),
  port: Number(dbUrl.port || 5432),
  name: dbUrl.pathname.slice(1) || "bmu_hub",
};

const portOpen = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
    socket.setTimeout(1500, () => (socket.destroy(), resolve(false)));
  });

// On Windows, stopping pnpm dev (Ctrl+C, closing the window) can kill the private database's main process but leave a
// helper behind that still holds the port, so the next run thinks a database is up and Prisma can't reach it.
// If the main process in .bmu-data is gone, stop this project's leftover postgres.exe helpers first.
function clearLeftoverDb() {
  const pidFile = join(root, ".bmu-data", "postgres", "postmaster.pid");
  if (process.platform !== "win32" || !existsSync(pidFile)) return;
  const pid = Number(readFileSync(pidFile, "utf8").split(/\r?\n/)[0]);
  try {
    if (pid) process.kill(pid, 0);
    return; // still running: a live database, leave it alone
  } catch (e) {
    if (e?.code === "EPERM") return; // exists, owned by someone else
  }
  const bin = `${root.replace(/\\/g, "/").replace(/\/$/, "")}/node_modules/*`;
  const ps = `Get-CimInstance Win32_Process -Filter "Name='postgres.exe'" | Where-Object { $_.CommandLine.Replace('\\','/') -like '*${bin}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }`;
  const out = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8" }).stdout?.trim();
  if (out) say("Cleared a database left over from the last run.");
}

let embedded;
const isLocalDb = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(dbUrl.hostname);
if (isLocalDb) clearLeftoverDb();
if (!isLocalDb) {
  say(`Using the database at ${dbUrl.hostname}.`);
} else if (await portOpen(db.port)) {
  say(`Using the database already running on port ${db.port}.`);
} else if (/^EMBEDDED_DB=["']?0/m.test(envText)) {
  // Set once the data lives in an installed PostgreSQL: starting the old private copy would show stale data.
  fail(
    `No database is running on port ${db.port}.\n` +
      `      Start your PostgreSQL service (as Administrator: Start-Service postgresql-x64-17), then run pnpm dev again.\n` +
      `      (EMBEDDED_DB=0 in apps/api/.env stops pnpm dev from using the old private database in .bmu-data.)`,
  );
} else {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const dataDir = join(root, ".bmu-data", "postgres");
  const fresh = !existsSync(join(dataDir, "PG_VERSION"));
  mkdirSync(join(root, ".bmu-data"), { recursive: true });
  // The library can report spawn failures as uncaught errors; show them as a normal failure.
  const onCrash = (e) => fail(`Could not start the database: ${e?.message ?? e}\n      Copy this message and send it to Claude.`);
  process.once("uncaughtException", onCrash);
  embedded = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: db.user,
    password: db.password,
    port: db.port,
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--no-locale"],
    // No separate I/O worker processes (Postgres 18 default), so stopping pnpm dev leaves nothing holding the port.
    postgresFlags: ["-c", "io_method=sync"],
    onLog: () => {},
    onError: (e) => process.env.BMU_DEBUG && console.error(String(e)),
  });
  try {
    if (fresh) {
      say("Setting up the database for the first time (about a minute)...");
      await embedded.initialise();
    }
    say("Starting the database...");
    await embedded.start();
    if (fresh) await embedded.createDatabase(db.name);
    process.removeListener("uncaughtException", onCrash);
  } catch (e) {
    fail(
      `Could not start the database: ${e?.message ?? e}\n` +
        `      Try again with: pnpm dev\n` +
        `      If it keeps failing, delete the .bmu-data folder in this project and run pnpm dev again.`,
    );
  }
}

let stopping = false;
async function stopDb() {
  if (stopping || !embedded) return;
  stopping = true;
  say("Stopping the database...");
  await embedded.stop().catch(() => {});
}

// 3. Tables and data.
try {
  say("Updating database tables...");
  run("pnpm --filter @bmu/api exec prisma migrate deploy");
  run("pnpm --filter @bmu/shared build");
  // Sample data is only for a database on this computer. A remote one (Supabase) is the live data: never seed it here.
  if (isLocalDb) {
    say("Loading BMU data...");
    run("pnpm --filter @bmu/api exec prisma db seed");
  } else {
    say(`Not loading sample data: the database at ${dbUrl.hostname} is not on this computer (it is your live data).`);
  }
} catch {
  await stopDb();
  fail("Setup failed. Copy the red lines above and send them to Claude.");
}

if (!startServers) {
  await stopDb();
  process.exit(0);
}

// 4. Website + API. Ctrl+C stops everything, including the database.
say("Starting the website and API. Website: http://localhost:3000  ·  API: http://localhost:4000/health");
// Windows Smart App Control can refuse to run turbo.exe (unsigned). Then run the same three dev scripts with pnpm:
// shared was already built above, which is all turbo's "^build" step would add.
const filters = ["--filter=@bmu/web", "--filter=@bmu/api", "--filter=@bmu/shared"];
const turboRuns = spawnSync("pnpm", ["exec", "turbo", "--version"], { cwd: root, shell: process.platform === "win32", stdio: "ignore" }).status === 0;
if (!turboRuns) say("Turborepo is blocked on this computer (Windows Smart App Control), so pnpm runs the apps instead.");
const child = spawn("pnpm", turboRuns ? ["exec", "turbo", "run", "dev", ...filters] : ["--parallel", ...filters, "run", "dev"], {
  cwd: root,
  stdio: "inherit",
  shell: process.platform === "win32",
});
const shutdown = async (code) => {
  await stopDb();
  process.exit(code ?? 0);
};
child.on("exit", (code) => shutdown(code));
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => {
    if (child.exitCode !== null) return shutdown(0);
    child.kill(sig);
    setTimeout(() => shutdown(0), 5000).unref();
  });
}
