import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PROBE_BRANCH, PROBE_IMAGE, PROBE_VERSION, PROBE_PORT, PROBE_USER,
  PROBE_COLLECTION, PROBE_DOCUMENT_ID, PROBE_OPTIONS,
  assertProbeContext, assertNoAmbientProbeServices, deriveProbeSpec, mongoArgs,
  assertPinnedImage, assertProbeContainerIdentity, assertOwnedProbeContainer, assertProbeHello,
} from "../../scripts/ci-synthetic-mongo-probe-policy.mjs";

const ctx = Object.freeze({
  CI: "true", GITHUB_ACTIONS: "true",
  RUNNER_ENVIRONMENT: "github-hosted", RUNNER_OS: "Linux", RUNNER_ARCH: "X64",
  GITHUB_REPOSITORY: "afsify/branchnook", GITHUB_REF: "refs/heads/ci/synthetic-mongo-probe",
  GITHUB_EVENT_NAME: "push", GITHUB_RUN_ID: "24680", GITHUB_RUN_ATTEMPT: "2",
});
const nonce = "0123456789abcdef";
const id = "b".repeat(64);
const imageId = "sha256:" + "a".repeat(64);
const imageRef = "docker.io/library/mongo@sha256:1330e3debc7dd71e268736767218376a66726de6bd8a0c401eaf15291204b181";
const expectedSpec = Object.freeze({
  nonce,
  dbName: "bnci_24680_2_0123456789abcdef",
  replicaSet: "bnci_0123456789abcdef",
  memberHost: "localhost:53001",
  uri: "mongodb://127.0.0.1:53001/bnci_24680_2_0123456789abcdef?replicaSet=bnci_0123456789abcdef&directConnection=true&serverSelectionTimeoutMS=2000&connectTimeoutMS=2000",
  bootstrapUri: "mongodb://127.0.0.1:53001/admin?directConnection=true&serverSelectionTimeoutMS=2000&connectTimeoutMS=2000",
  labels: {
    "org.branchnook.synthetic.kind": "mongo-probe",
    "org.branchnook.synthetic.run": "24680",
    "org.branchnook.synthetic.attempt": "2",
    "org.branchnook.synthetic.nonce": "0123456789abcdef",
  },
  name: "bnci-probe-0123456789abcdef",
});
const expectedArgs = [
  "--bind_ip", "127.0.0.1", "--port", "53001",
  "--replSet", "bnci_0123456789abcdef", "--dbpath", "/data/db",
  "--nounixsocket", "--oplogSize", "64", "--wiredTigerCacheSizeGB", "0.3",
];
const tmpfs = {
  "/data/db": "rw,nosuid,nodev,noexec,size=768m,mode=0700,uid=65534,gid=65534",
  "/data/configdb": "rw,nosuid,nodev,noexec,size=16m,mode=0700,uid=65534,gid=65534",
  "/tmp": "rw,nosuid,nodev,noexec,size=64m,mode=0700,uid=65534,gid=65534",
};
function refuses(fn, reason) {
  assert.throws(fn, { name: "Error", message: `Synthetic Mongo probe refused: ${reason}` });
}
const goodImage = () => ({ Id: imageId, Os: "linux", Architecture: "amd64", RepoDigests: [imageRef] });
function goodContainer() {
  return {
    Id: id, Image: imageId, Name: "/bnci-probe-0123456789abcdef",
    Config: {
      Image: imageRef, Labels: { ...expectedSpec.labels }, User: "65534:65534",
      Entrypoint: ["/usr/bin/mongod"], Cmd: [...expectedArgs],
      Env: ["HOME=/tmp", "MONGO_VERSION=8.0.40"],
    },
    HostConfig: {
      NetworkMode: "none", PortBindings: {}, PublishAllPorts: false,
      Privileged: false, ReadonlyRootfs: true, CapDrop: ["ALL"],
      SecurityOpt: ["no-new-privileges=true"], Binds: null, VolumesFrom: null,
      Devices: [], PidMode: "", IpcMode: "private", Tmpfs: { ...tmpfs },
    },
    Mounts: [{ Type: "tmpfs", Destination: "/data/db" }],
    NetworkSettings: { Networks: { none: {} }, Ports: { "27017/tcp": null } },
    State: { Running: true, Paused: false, Restarting: false },
  };
}
function changedContainer(change) {
  const c = goodContainer();
  change(c);
  return c;
}
const canonicalHello = Object.freeze({
  ok: 1, isWritablePrimary: true, setName: "bnci_0123456789abcdef",
  hosts: ["localhost:53001"], primary: "localhost:53001", me: "localhost:53001",
  version: "8.0.40", dbName: "bnci_24680_2_0123456789abcdef",
});

test("separate narrow probe guard rejects other CI branches/events and runner environments", () => {
  assert.doesNotThrow(() => assertProbeContext(ctx));
  for (const [field, value, reason] of [
    ["CI", "false", "actions-only"], ["GITHUB_ACTIONS", undefined, "actions-only"],
    ["RUNNER_ENVIRONMENT", "self-hosted", "hosted-runner-only"],
    ["RUNNER_OS", "Windows", "linux-amd64-only"], ["RUNNER_ARCH", "ARM64", "linux-amd64-only"],
    ["GITHUB_REPOSITORY", "fictional/other", "repository-mismatch"],
    ["GITHUB_REF", "refs/heads/ci/full-app-qualification", "probe-branch-only"],
    ["GITHUB_REF", "refs/heads/ci/synthetic-db-guard", "probe-branch-only"],
    ["GITHUB_REF", "refs/heads/main", "probe-branch-only"],
    ["GITHUB_EVENT_NAME", "workflow_dispatch", "push-only"],
    ["GITHUB_EVENT_NAME", "pull_request", "push-only"],
    ["GITHUB_RUN_ID", "024680", "invalid-run-id"],
    ["GITHUB_RUN_ATTEMPT", "", "invalid-run-attempt"],
  ]) {
    refuses(() => assertProbeContext({ ...ctx, [field]: value }), reason);
  }
});

test("probe rejects ambient database, secret, SMTP, operator, and Docker endpoint or auth variables", () => {
  assert.doesNotThrow(() => assertNoAmbientProbeServices(ctx));
  for (const field of [
    "MONGODB_URI", "TEST_MONGODB_URI", "DATABASE_URL", "BETTER_AUTH_SECRET",
    "SMTP_HOST", "PLATFORM_OPERATOR_USER_ID", "TRUSTED_ORIGINS",
  ]) {
    for (const value of ["", "synthetic-placeholder"]) {
      assert.throws(() => assertNoAmbientProbeServices({ ...ctx, [field]: value }),
        { name: "Error", message: "Synthetic qualification refused: ambient-service-config" });
    }
  }
  for (const field of [
    "MONGO_URI", "MONGO_URL", "MONGODB_URL", "MONGODB_USERNAME", "MONGODB_PASSWORD",
    "MONGO_INITDB_ROOT_USERNAME", "MONGO_INITDB_ROOT_PASSWORD",
    "MONGO_INITDB_ROOT_USERNAME_FILE", "MONGO_INITDB_ROOT_PASSWORD_FILE",
    "MONGO_INITDB_DATABASE", "MONGO_REPLICA_SET_NAME", "DB_HOST", "DB_USER", "DB_PASSWORD",
    "DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG", "DOCKER_TLS_VERIFY",
    "DOCKER_CERT_PATH", "DOCKER_AUTH_CONFIG", "DOCKER_API_VERSION",
  ]) {
    for (const value of ["", "synthetic-placeholder"]) {
      refuses(() => deriveProbeSpec({ ...ctx, [field]: value }, nonce), "ambient-probe-service-config");
    }
  }
});

test("exact independent probe constants, namespace, member address, tmpfs and command", () => {
  assert.equal(PROBE_BRANCH, ctx.GITHUB_REF);
  assert.equal(PROBE_IMAGE, imageRef);
  assert.equal(PROBE_PORT, 53001);
  assert.equal(PROBE_VERSION, "8.0.40");
  assert.equal(PROBE_USER, "65534:65534");
  assert.equal(PROBE_COLLECTION, "fictional_probe_0001");
  assert.equal(PROBE_DOCUMENT_ID, "fictional-probe-0001");
  assert.deepEqual(PROBE_OPTIONS, tmpfs);
  const spec = deriveProbeSpec(ctx, nonce);
  assert.deepEqual(spec, expectedSpec);
  assert.ok(Object.isFrozen(spec) && Object.isFrozen(spec.labels));
  assert.deepEqual(mongoArgs(spec), expectedArgs);
  for (const bad of [undefined, "", "a".repeat(15), "a".repeat(17), "g".repeat(16), "A".repeat(16)]) {
    refuses(() => deriveProbeSpec(ctx, bad), "invalid-nonce");
  }
  const max = deriveProbeSpec({
    ...ctx, GITHUB_RUN_ID: "12345678901234567890", GITHUB_RUN_ATTEMPT: "98765432109876543210",
  }, nonce);
  assert.equal(max.dbName.length, 63);
});

test("image policy requires exact official platform digest and valid local image ID", () => {
  assert.equal(assertPinnedImage(goodImage()), imageId);
  for (const change of [
    image => { image.RepoDigests = []; },
    image => { image.RepoDigests = ["mongo@sha256:" + "c".repeat(64)]; },
    image => { image.RepoDigests = [imageRef.replace("library/mongo", "fictional/mongo")]; },
  ]) {
    const image = goodImage(); change(image);
    refuses(() => assertPinnedImage(image), "image-digest-mismatch");
  }
  refuses(() => assertPinnedImage({ ...goodImage(), Id: "invalid" }), "image-id-invalid");
  refuses(() => assertPinnedImage({ ...goodImage(), Architecture: "arm64" }), "image-platform-mismatch");
  refuses(() => assertPinnedImage({ ...goodImage(), Os: "windows" }), "image-platform-mismatch");
});

test("ownership inspection refuses wrong identity, image, run labels, name, or entrypoint", () => {
  assert.doesNotThrow(() => assertOwnedProbeContainer(goodContainer(), expectedSpec, id, imageId, true));
  for (const [change, reason] of [
    [c => { c.Id = "c".repeat(64); }, "container-id-mismatch"],
    [c => { c.Image = "sha256:" + "c".repeat(64); }, "container-image-mismatch"],
    [c => { c.Name = "/other"; }, "container-name-mismatch"],
    [c => { c.Config.Image = "mongo:8.0"; }, "container-image-reference-mismatch"],
    [c => { c.Config.Labels["org.branchnook.synthetic.run"] = "1"; }, "container-label-mismatch"],
    [c => { delete c.Config.Labels["org.branchnook.synthetic.nonce"]; }, "container-label-mismatch"],
    [c => { c.Config.User = "0:0"; }, "container-user-mismatch"],
    [c => { c.Config.Entrypoint = ["sh"]; }, "container-command-mismatch"],
    [c => { c.Config.Cmd[1] = "0.0.0.0"; }, "container-command-mismatch"],
    [c => { c.Config.Env.push("MONGO_INITDB_ROOT_PASSWORD=fixture"); }, "container-ambient-config"],
  ]) {
    refuses(() => assertOwnedProbeContainer(changedContainer(change), expectedSpec, id, imageId, false), reason);
  }
});

test("isolation inspection refuses host networking/mounts, published ports, privilege or unexpected volumes", () => {
  for (const [change, reason] of [
    [c => { c.HostConfig.NetworkMode = "host"; }, "container-network-mismatch"],
    [c => { c.HostConfig.PublishAllPorts = true; }, "container-network-mismatch"],
    [c => { c.HostConfig.PortBindings = { "53001/tcp": [{ HostPort: "53001" }] }; }, "container-network-mismatch"],
    [c => { c.NetworkSettings.Networks.bridge = {}; }, "container-network-mismatch"],
    [c => { c.NetworkSettings.Ports["53001/tcp"] = [{ HostIp: "0.0.0.0" }]; }, "container-published-port"],
    [c => { c.HostConfig.Privileged = true; }, "container-isolation-mismatch"],
    [c => { c.HostConfig.ReadonlyRootfs = false; }, "container-isolation-mismatch"],
    [c => { c.HostConfig.CapDrop = []; }, "container-isolation-mismatch"],
    [c => { c.HostConfig.SecurityOpt = []; }, "container-isolation-mismatch"],
    [c => { c.HostConfig.Binds = ["/fictional:/data/db"]; }, "container-host-mount-mismatch"],
    [c => { c.HostConfig.Devices = [{ PathOnHost: "/fictional/device" }]; }, "container-host-mount-mismatch"],
    [c => { c.HostConfig.PidMode = "host"; }, "container-host-namespace-mismatch"],
    [c => { delete c.HostConfig.Tmpfs["/data/db"]; }, "container-tmpfs-mismatch"],
    [c => { c.HostConfig.Tmpfs["/tmp"] = "rw"; }, "container-tmpfs-mismatch"],
    [c => { c.Mounts.push({ Type: "volume", Destination: "/data/db" }); }, "container-persistent-mount"],
  ]) {
    refuses(() => assertOwnedProbeContainer(changedContainer(change), expectedSpec, id, imageId, true), reason);
  }
});

test("requires running state for commands but can identify a stopped owned container for cleanup", () => {
  const stopped = changedContainer(c => { c.State.Running = false; });
  refuses(() => assertOwnedProbeContainer(stopped, expectedSpec, id, imageId, true), "container-not-running");
  assert.doesNotThrow(() => assertOwnedProbeContainer(stopped, expectedSpec, id, imageId, false));
  const wronglyNetworked = changedContainer(c => { c.HostConfig.NetworkMode = "host"; });
  assert.doesNotThrow(() => assertProbeContainerIdentity(wronglyNetworked, expectedSpec, id, imageId));
  refuses(() => assertOwnedProbeContainer(wronglyNetworked, expectedSpec, id, imageId, true), "container-network-mismatch");
  const wronglyLabeled = changedContainer(c => { c.Config.Labels["org.branchnook.synthetic.nonce"] = "other"; });
  refuses(() => assertProbeContainerIdentity(wronglyLabeled, expectedSpec, id, imageId), "container-label-mismatch");
  const paused = changedContainer(c => { c.State.Paused = true; });
  refuses(() => assertOwnedProbeContainer(paused, expectedSpec, id, imageId, true), "container-not-running");
});

test("hello gate demands writable primary, exact sole member, replica, version and namespace", () => {
  assert.doesNotThrow(() => assertProbeHello(canonicalHello, expectedSpec));
  for (const [field, value, reason] of [
    ["ok", 0, "primary-not-ready"],
    ["isWritablePrimary", false, "primary-not-ready"],
    ["setName", "other", "replica-name-mismatch"],
    ["hosts", ["localhost:53001", "example.invalid:53001"], "replica-host-mismatch"],
    ["primary", "example.invalid:53001", "replica-host-mismatch"],
    ["me", "localhost:53002", "replica-host-mismatch"],
    ["version", "8.0.39", "server-version-mismatch"],
    ["dbName", "ordinary", "database-namespace-mismatch"],
  ]) {
    refuses(() => assertProbeHello({ ...canonicalHello, [field]: value }, expectedSpec), reason);
  }
});
