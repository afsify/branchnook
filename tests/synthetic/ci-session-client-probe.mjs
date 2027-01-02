/* Actual locked driver, no auth or app imports. Only the new private namespace. */
import { networkInterfaces } from "node:os";
import { MongoClient } from "mongodb";
function requireCheck(condition, reason) {
  if (!condition) throw new Error(reason);
}
let client;
try {
  const env = process.env;
  const run = env.GITHUB_RUN_ID, attempt = env.GITHUB_RUN_ATTEMPT, nonce = env.BRANCHNOOK_SESSION_NONCE;
  requireCheck(env.GITHUB_ACTIONS === "true" && env.CI === "true" &&
    env.RUNNER_ENVIRONMENT === "github-hosted" && env.GITHUB_REPOSITORY === "afsify/branchnook" &&
    env.GITHUB_REF === "refs/heads/ci/synthetic-session-launcher" && env.GITHUB_EVENT_NAME === "push", "runner");
  requireCheck(process.platform === "linux" && process.arch === "x64" &&
    process.versions.node === "22.24.0" && process.getuid() === 65534 &&
    Object.keys(networkInterfaces()).length === 1 && Object.keys(networkInterfaces())[0] === "lo", "runtime");
  requireCheck(run && /^[1-9][0-9]{0,19}$/.test(run) && attempt && /^[1-9][0-9]{0,19}$/.test(attempt) &&
    nonce && /^[0-9a-f]{16}$/.test(nonce), "nonce");
  for (const key of ["MONGODB_URI", "TEST_MONGODB_URI", "DATABASE_URL", "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL", "SMTP_HOST", "SMTP_PORT", "RESEND_API_KEY", "NPM_TOKEN", "NODE_AUTH_TOKEN"]) {
    requireCheck(env[key] === undefined, "ambient");
  }
  const name = `bnci_${run}_${attempt}_${nonce}`, set = `bnci_${nonce}`, member = "localhost:53001";
  requireCheck(name.length <= 63, "name");
  client = new MongoClient(`mongodb://127.0.0.1:53001/${name}?replicaSet=${set}&directConnection=true&serverSelectionTimeoutMS=2000`);
  await client.connect();
  const db = client.db(name);
  const hello = await db.admin().command({ hello: 1 });
  const build = await db.admin().command({ buildInfo: 1 });
  const list = await db.admin().listDatabases({ nameOnly: true });
  requireCheck(hello.ok === 1 && hello.isWritablePrimary === true && hello.setName === set &&
    hello.hosts.length === 1 && hello.hosts[0] === member && hello.primary === member &&
    hello.me === member && build.version === "8.0.40" && db.databaseName === name, "identity");
  requireCheck(list.databases.every(item => ["admin", "config", "local"].includes(item.name)) &&
    (await db.listCollections().toArray()).length === 0, "empty");
  // Read only: future auth fixture must begin against an empty database.
  console.log("SYNTHETIC_LOCKED_DRIVER_NETWORK_NONE_READ_OK");
} catch {
  console.error("SYNTHETIC_LOCKED_DRIVER_PROBE_FAILED");
  process.exitCode = 1;
} finally {
  if (client) await client.close();
}
