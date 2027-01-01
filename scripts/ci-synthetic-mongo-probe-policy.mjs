import { assertNoAmbientServices } from "./ci-synthetic-db-guard.mjs";

export const PROBE_BRANCH = "refs/heads/ci/synthetic-mongo-probe";
export const PROBE_IMAGE_DIGEST = "sha256:1330e3debc7dd71e268736767218376a66726de6bd8a0c401eaf15291204b181";
export const PROBE_IMAGE = `docker.io/library/mongo@${PROBE_IMAGE_DIGEST}`;
export const PROBE_VERSION = "8.0.40";
export const PROBE_PORT = 53001;
export const PROBE_USER = "65534:65534";
export const PROBE_COLLECTION = "fictional_probe_0001";
export const PROBE_DOCUMENT_ID = "fictional-probe-0001";
const PROBE_TMPFS = Object.freeze({
  "/data/db": "rw,nosuid,nodev,noexec,size=768m,mode=0700,uid=65534,gid=65534",
  "/data/configdb": "rw,nosuid,nodev,noexec,size=16m,mode=0700,uid=65534,gid=65534",
  "/tmp": "rw,nosuid,nodev,noexec,size=64m,mode=0700,uid=65534,gid=65534",
});
export const PROBE_OPTIONS = PROBE_TMPFS;

function demand(condition, code) {
  if (!condition) throw new Error(`Synthetic Mongo probe refused: ${code}`);
}
const decimal = (v) => typeof v === "string" && /^[1-9][0-9]{0,19}$/.test(v);
const objectEmpty = (v) => v == null || (typeof v === "object" && Object.keys(v).length === 0);
const arrayEmpty = (v) => v == null || (Array.isArray(v) && v.length === 0);
const sameArray = (a, b) => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i]);
const containerId = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const imageId = (v) => typeof v === "string" && /^sha256:[a-f0-9]{64}$/.test(v);

/**
 * Separate narrow guard for the standalone probe. The existing full-app guard
 * and its exact suite allowlist remain entirely unchanged.
 */
export function assertProbeContext(env) {
  demand(env.CI === "true" && env.GITHUB_ACTIONS === "true", "actions-only");
  demand(env.RUNNER_ENVIRONMENT === "github-hosted", "hosted-runner-only");
  demand(env.RUNNER_OS === "Linux" && env.RUNNER_ARCH === "X64", "linux-amd64-only");
  demand(env.GITHUB_REPOSITORY === "afsify/branchnook", "repository-mismatch");
  demand(env.GITHUB_REF === PROBE_BRANCH, "probe-branch-only");
  demand(env.GITHUB_EVENT_NAME === "push", "push-only");
  demand(decimal(env.GITHUB_RUN_ID), "invalid-run-id");
  demand(decimal(env.GITHUB_RUN_ATTEMPT), "invalid-run-attempt");
}

export function assertNoAmbientProbeServices(env) {
  assertNoAmbientServices(env);
  for (const key of [
    "MONGO_URI", "MONGO_URL", "MONGODB_URL", "MONGODB_USERNAME", "MONGODB_PASSWORD",
    "MONGO_INITDB_ROOT_USERNAME", "MONGO_INITDB_ROOT_PASSWORD",
    "MONGO_INITDB_ROOT_USERNAME_FILE", "MONGO_INITDB_ROOT_PASSWORD_FILE",
    "MONGO_INITDB_DATABASE", "MONGO_REPLICA_SET_NAME",
    "DB_HOST", "DB_USER", "DB_PASSWORD",
    "DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG", "DOCKER_TLS_VERIFY",
    "DOCKER_CERT_PATH", "DOCKER_AUTH_CONFIG", "DOCKER_API_VERSION",
  ]) {
    demand(env[key] === undefined, "ambient-probe-service-config");
  }
}

export function deriveProbeSpec(env, nonce) {
  assertProbeContext(env);
  assertNoAmbientProbeServices(env);
  demand(typeof nonce === "string" && /^[a-f0-9]{16}$/.test(nonce), "invalid-nonce");
  const dbName = `bnci_${env.GITHUB_RUN_ID}_${env.GITHUB_RUN_ATTEMPT}_${nonce}`;
  demand(dbName.length <= 63, "database-name-too-long");
  const replicaSet = `bnci_${nonce}`;
  const memberHost = `localhost:${PROBE_PORT}`;
  const uri = `mongodb://127.0.0.1:${PROBE_PORT}/${dbName}?replicaSet=${replicaSet}&directConnection=true&serverSelectionTimeoutMS=2000&connectTimeoutMS=2000`;
  const bootstrapUri = `mongodb://127.0.0.1:${PROBE_PORT}/admin?directConnection=true&serverSelectionTimeoutMS=2000&connectTimeoutMS=2000`;
  const labels = Object.freeze({
    "org.branchnook.synthetic.kind": "mongo-probe",
    "org.branchnook.synthetic.run": env.GITHUB_RUN_ID,
    "org.branchnook.synthetic.attempt": env.GITHUB_RUN_ATTEMPT,
    "org.branchnook.synthetic.nonce": nonce,
  });
  return Object.freeze({
    nonce, dbName, replicaSet, memberHost, uri, bootstrapUri, labels,
    name: `bnci-probe-${nonce}`,
  });
}

export function mongoArgs(spec) {
  return [
    "--bind_ip", "127.0.0.1", "--port", String(PROBE_PORT),
    "--replSet", spec.replicaSet, "--dbpath", "/data/db",
    "--nounixsocket", "--oplogSize", "64", "--wiredTigerCacheSizeGB", "0.3",
  ];
}

export function assertPinnedImage(info) {
  demand(imageId(info?.Id), "image-id-invalid");
  demand(info.Os === "linux" && info.Architecture === "amd64", "image-platform-mismatch");
  const aliases = [
    PROBE_IMAGE,
    `library/mongo@${PROBE_IMAGE_DIGEST}`,
    `mongo@${PROBE_IMAGE_DIGEST}`,
  ];
  demand(Array.isArray(info.RepoDigests) && info.RepoDigests.some(x => aliases.includes(x)), "image-digest-mismatch");
  return info.Id;
}

/**
 * Verify exact full container ID, ownership labels and pinned local image before
 * START, every shell exec, and cleanup. No fallback
 * by name. Refuse to remove an unknown/mismatched container even on failure.
 */
export function assertProbeContainerIdentity(info, spec, expectedId, expectedImageId) {
  demand(containerId(expectedId) && info?.Id === expectedId, "container-id-mismatch");
  demand(imageId(expectedImageId) && info.Image === expectedImageId, "container-image-mismatch");
  demand(info.Name === `/${spec.name}`, "container-name-mismatch");
  const config = info.Config;
  demand(config?.Image === PROBE_IMAGE, "container-image-reference-mismatch");
  for (const [name, value] of Object.entries(spec.labels)) {
    demand(config.Labels?.[name] === value, "container-label-mismatch");
  }
}

/** Full isolation inspection before start and every shell exec. Cleanup may
 * use identity-only verification to remove its own container after a failed
 * isolation check; it still refuses any mismatched ID/image/name/label. */
export function assertOwnedProbeContainer(info, spec, expectedId, expectedImageId, running = false) {
  assertProbeContainerIdentity(info, spec, expectedId, expectedImageId);
  const config = info.Config;
  const host = info.HostConfig;
  demand(config.User === PROBE_USER, "container-user-mismatch");
  demand(sameArray(config.Entrypoint, ["/usr/bin/mongod"]) && sameArray(config.Cmd, mongoArgs(spec)), "container-command-mismatch");
  demand(Array.isArray(config.Env) && config.Env.includes("HOME=/tmp"), "container-home-mismatch");
  demand(config.Env.every(x => !/^MONGO_INITDB_|^MONGODB_URI=|^TEST_MONGODB_URI=|^BETTER_AUTH_SECRET=/.test(x)), "container-ambient-config");
  demand(host?.NetworkMode === "none" && !host.PublishAllPorts && objectEmpty(host.PortBindings), "container-network-mismatch");
  demand(!host.Privileged && host.ReadonlyRootfs === true && host.CapDrop?.includes("ALL"), "container-isolation-mismatch");
  demand(host.SecurityOpt?.some(x => x === "no-new-privileges" || x === "no-new-privileges=true"), "container-isolation-mismatch");
  demand(arrayEmpty(host.Binds) && arrayEmpty(host.VolumesFrom) && arrayEmpty(host.Devices), "container-host-mount-mismatch");
  demand(host.PidMode !== "host" && host.IpcMode !== "host", "container-host-namespace-mismatch");
  const mounts = host.Tmpfs;
  demand(mounts && sameArray(Object.keys(mounts).sort(), Object.keys(PROBE_TMPFS).sort()), "container-tmpfs-mismatch");
  for (const [destination, options] of Object.entries(PROBE_TMPFS)) {
    demand(typeof mounts[destination] === "string" &&
      sameArray(mounts[destination].split(",").sort(), options.split(",").sort()), "container-tmpfs-mismatch");
  }
  demand(Array.isArray(info.Mounts) && info.Mounts.every(m => m.Type === "tmpfs" && Object.hasOwn(PROBE_TMPFS, m.Destination)), "container-persistent-mount");
  const networks = info.NetworkSettings?.Networks;
  demand((!running && networks == null) || (networks && Object.keys(networks).every(n => n === "none")), "container-network-mismatch");
  const ports = info.NetworkSettings?.Ports;
  demand(ports == null || Object.values(ports).every(p => p == null || (Array.isArray(p) && p.length === 0)), "container-published-port");
  if (running) demand(info.State?.Running === true && !info.State.Paused && !info.State.Restarting, "container-not-running");
}

export function assertProbeHello(info, spec) {
  demand(info?.ok === 1 && info.isWritablePrimary === true, "primary-not-ready");
  demand(info.setName === spec.replicaSet, "replica-name-mismatch");
  demand(sameArray(info.hosts, [spec.memberHost]) &&
    info.primary === spec.memberHost && info.me === spec.memberHost, "replica-host-mismatch");
  demand(info.version === PROBE_VERSION, "server-version-mismatch");
  demand(info.dbName === spec.dbName, "database-namespace-mismatch");
}
