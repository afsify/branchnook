import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import {
  PROBE_IMAGE, PROBE_OPTIONS, PROBE_USER, PROBE_VERSION,
  PROBE_COLLECTION, PROBE_DOCUMENT_ID,
  assertProbeContext, assertNoAmbientProbeServices, deriveProbeSpec, mongoArgs,
  assertPinnedImage, assertProbeContainerIdentity, assertOwnedProbeContainer, assertProbeHello,
} from "./ci-synthetic-mongo-probe-policy.mjs";

const DOCKER = "/usr/bin/docker";
const DOCKER_SOCKET = "unix:///var/run/docker.sock";
let stopRequested = false;
function refuse(reason) {
  throw new Error(`Synthetic Mongo probe failed: ${reason}`);
}
function jsonOne(stdout, reason) {
  let value;
  try { value = JSON.parse(stdout); } catch { refuse(reason); }
  if (!Array.isArray(value) || value.length !== 1) refuse(reason);
  return value[0];
}
function exactMarker(result, marker) {
  return !result.error && result.status === 0 &&
    result.stdout.split(/\r?\n/).some(line => line.trim() === marker);
}
function parseMarker(result, marker) {
  if (result.error || result.status !== 0) return null;
  const lines = result.stdout.split(/\r?\n/).filter(line => line.startsWith(marker));
  if (lines.length !== 1) refuse("unexpected-marker");
  try { return JSON.parse(lines[0].slice(marker.length)); }
  catch { refuse("invalid-marker-json"); }
}

/**
 * This launcher never accepts a URI, Docker context, credentials, old container
 * or app suite from arguments or ambient configuration. Hosted CI only.
 * The Docker network namespace has loopback only; mongosh runs via docker exec.
 */
async function main() {
  assertProbeContext(process.env);
  assertNoAmbientProbeServices(process.env);
  if (process.platform !== "linux" || process.arch !== "x64") refuse("unexpected-platform");
  if (process.argv.length !== 2) refuse("unexpected-arguments");
  const spec = deriveProbeSpec(process.env, randomBytes(8).toString("hex"));
  const configDir = mkdtempSync("/tmp/bnci-mongo-probe-");
  let id = null;
  let pinnedImageId = null;
  let failure = null;
  let cleanupFailed = false;
  let probePassed = false;

  // Use only the local socket and a brand-new empty Docker CLI configuration.
  // No process.env spread, Docker credentials, registry login, or proxy env.
  function docker(args, { timeout = 10000, tolerate = false, cleanup = false } = {}) {
    if (stopRequested && !cleanup) refuse("interrupted");
    const result = spawnSync(DOCKER, ["--host", DOCKER_SOCKET, "--config", configDir, ...args], {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin", HOME: configDir, DOCKER_CLI_HINTS: "false" },
      timeout,
      maxBuffer: 2 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (!tolerate && (result.error || result.status !== 0)) refuse(`docker-${args[0]}-failed`);
    return { status: result.status, error: result.error, stdout: result.stdout ?? "" };
  }
  function inspectOwned(running = false, cleanup = false) {
    if (!id || !pinnedImageId) refuse("missing-owned-container");
    const result = docker(["container", "inspect", id], { cleanup });
    const info = jsonOne(result.stdout, "invalid-container-inspection");
    if (cleanup) assertProbeContainerIdentity(info, spec, id, pinnedImageId);
    else assertOwnedProbeContainer(info, spec, id, pinnedImageId, running);
    return info;
  }
  function shell(uri, source, tolerate = false) {
    inspectOwned(true);
    // Only the two internally constructed loopback URIs are legal.
    if (uri !== spec.uri && uri !== spec.bootstrapUri) refuse("shell-uri-mismatch");
    return docker([
      "exec", "--user", PROBE_USER, id,
      "/usr/bin/mongosh", "--norc", "--quiet", "--eval", source, uri,
    ], { timeout: 12000, tolerate });
  }
  async function untilReady(fn, reason) {
    const deadline = Date.now() + 65000;
    while (Date.now() < deadline) {
      if (stopRequested) refuse("interrupted");
      const value = fn();
      if (value) return value;
      await delay(1000);
    }
    refuse(reason);
  }

  try {
    // This is the ONLY network pull: one exact official public platform digest.
    // The container is created with --pull never and can never access the network.
    docker(["image", "pull", "--platform", "linux/amd64", PROBE_IMAGE], { timeout: 180000 });
    pinnedImageId = assertPinnedImage(jsonOne(
      docker(["image", "inspect", PROBE_IMAGE]).stdout, "invalid-image-inspection",
    ));
    const createArgs = [
      "container", "create", "--pull", "never", "--platform", "linux/amd64",
      "--name", spec.name, "--network", "none", "--read-only",
      "--user", PROBE_USER, "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges=true",
      "--memory", "1536m", "--cpus", "1", "--pids-limit", "256",
      "--env", "HOME=/tmp",
    ];
    for (const [key, value] of Object.entries(spec.labels)) createArgs.push("--label", `${key}=${value}`);
    for (const [destination, options] of Object.entries(PROBE_OPTIONS)) createArgs.push("--tmpfs", `${destination}:${options}`);
    createArgs.push("--entrypoint", "/usr/bin/mongod", PROBE_IMAGE, ...mongoArgs(spec));
    const created = docker(createArgs).stdout.trim();
    if (!/^[a-f0-9]{64}$/.test(created)) refuse("invalid-new-container-id");
    id = created;
    inspectOwned(false);
    docker(["container", "start", id]);
    console.log("PINNED_IMAGE_AND_OWNED_NETWORK_NONE_CONTAINER_VERIFIED");

    await untilReady(() => exactMarker(shell(
      spec.bootstrapUri,
      'if (db.adminCommand({ping:1}).ok !== 1) throw new Error("ping"); print("SYNTHETIC_PING_OK");',
      true,
    ), "SYNTHETIC_PING_OK"), "mongo-ping-timeout");

    const init = { _id: spec.replicaSet, members: [{ _id: 0, host: spec.memberHost }] };
    if (!exactMarker(shell(spec.bootstrapUri,
      `const r=db.adminCommand({replSetInitiate:${JSON.stringify(init)}}); if(r.ok!==1) throw new Error("init"); print("SYNTHETIC_REPLICA_INIT_OK");`),
      "SYNTHETIC_REPLICA_INIT_OK")) refuse("replica-init-failed");

    const helloSource = `const h=db.adminCommand({hello:1}); print("SYNTHETIC_HELLO:"+JSON.stringify({ok:h.ok,isWritablePrimary:h.isWritablePrimary,setName:h.setName,hosts:h.hosts,primary:h.primary,me:h.me,version:db.version(),dbName:db.getName()}));`;
    await untilReady(() => {
      const info = parseMarker(shell(spec.uri, helloSource, true), "SYNTHETIC_HELLO:");
      if (!info) return false;
      if (info.version !== PROBE_VERSION || info.dbName !== spec.dbName) refuse("hello-version-or-namespace-mismatch");
      if (info.setName && info.setName !== spec.replicaSet) refuse("hello-replica-mismatch");
      if (info.isWritablePrimary !== true) return false;
      assertProbeHello(info, spec);
      return true;
    }, "replica-primary-timeout");
    console.log("EXACT_REPLICA_PRIMARY_VERSION_NAMESPACE_VERIFIED");

    // Recheck primary/namespace and emptiness immediately before the single
    // synthetic application-like insert. Replica initialization itself created
    // Mongo's own system metadata; no prior/non-system DB is permitted.
    const document = { _id: PROBE_DOCUMENT_ID, purpose: "synthetic-only", runNonce: spec.nonce };
    const probeSource = `
      const expectedDb=${JSON.stringify(spec.dbName)};
      const expectedSet=${JSON.stringify(spec.replicaSet)};
      const expectedHost=${JSON.stringify(spec.memberHost)};
      const expectedVersion=${JSON.stringify(PROBE_VERSION)};
      const collectionName=${JSON.stringify(PROBE_COLLECTION)};
      const expected=${JSON.stringify(document)};
      const systemNames=["admin","config","local"];
      function check(x){if(!x) throw new Error("synthetic-probe-invariant");}
      const h=db.adminCommand({hello:1});
      check(h.ok===1 && h.isWritablePrimary===true && h.setName===expectedSet);
      check(Array.isArray(h.hosts) && h.hosts.length===1 && h.hosts[0]===expectedHost &&
        h.primary===expectedHost && h.me===expectedHost);
      check(db.version()===expectedVersion && db.getName()===expectedDb);
      const before=db.adminCommand({listDatabases:1,nameOnly:true});
      check(before.ok===1 && before.databases.every(x=>systemNames.includes(x.name)));
      check(db.getCollectionNames().length===0);
      const coll=db.getCollection(collectionName);
      const inserted=coll.insertOne(expected,{writeConcern:{w:"majority",wtimeout:5000}});
      check(inserted.acknowledged===true && inserted.insertedId===expected._id);
      const read=coll.findOne({_id:expected._id});
      check(read && Object.keys(read).sort().join(",")==="_id,purpose,runNonce");
      check(read._id===expected._id && read.purpose===expected.purpose && read.runNonce===expected.runNonce);
      check(coll.countDocuments({})===1);
      const names=db.getCollectionNames();
      check(names.length===1 && names[0]===collectionName);
      const after=db.adminCommand({listDatabases:1,nameOnly:true});
      const userDbs=after.databases.filter(x=>!systemNames.includes(x.name));
      check(after.ok===1 && userDbs.length===1 && userDbs[0].name===expectedDb);
      print("SYNTHETIC_ONE_DOCUMENT_MAJORITY_READBACK_OK");
    `;
    // Deliberately no retry for the write, even after an ambiguous failure.
    if (!exactMarker(shell(spec.uri, probeSource), "SYNTHETIC_ONE_DOCUMENT_MAJORITY_READBACK_OK")) {
      refuse("probe-readback-failed");
    }
    probePassed = true;
    console.log("SYNTHETIC_ONE_DOCUMENT_MAJORITY_READBACK_OK");
  } catch (err) {
    failure = err;
  } finally {
    if (id) {
      try {
        inspectOwned(false, true);
        docker(["container", "rm", "--force", id], { cleanup: true, timeout: 20000 });
        const remaining = docker(["container", "ls", "--all", "--no-trunc", "--quiet", "--filter", `id=${id}`], { cleanup: true });
        if (remaining.stdout.trim() !== "") refuse("owned-container-remains");
        console.log("OWNED_CONTAINER_REMOVAL_VERIFIED");
      } catch {
        cleanupFailed = true;
        // Never fall back to removal by name, broad prune, or a different ID.
        console.error("OWNED_CONTAINER_CLEANUP_UNVERIFIED");
      }
    }
    // This directory was created by mkdtemp for this process; no shared path.
    try { rmSync(configDir, { recursive: true, force: false }); }
    catch { cleanupFailed = true; console.error("OWNED_TEMP_CLEANUP_UNVERIFIED"); }
  }
  if (failure) throw failure;
  if (cleanupFailed || !probePassed || stopRequested) refuse("cleanup-or-probe-unverified");
  console.log("SYNTHETIC_MONGO_PROBE_COMPLETE");
}
process.once("SIGINT", () => { stopRequested = true; });
process.once("SIGTERM", () => { stopRequested = true; });
try {
  await main();
} catch (err) {
  // Only our controlled reason codes are emitted; raw Docker/DB output omitted.
  const message = err instanceof Error && /^Synthetic (?:Mongo probe (?:failed|refused)|qualification refused): [a-z0-9-]+$/.test(err.message)
    ? err.message : "Synthetic Mongo probe failed: unexpected-error";
  console.error(message);
  process.exitCode = 1;
}
