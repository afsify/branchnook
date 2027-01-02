import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, rmSync, writeFileSync } from "node:fs";
import { resolve, join, dirname, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  PROBE_IMAGE, PROBE_OPTIONS, PROBE_USER, PROBE_VERSION,
  assertNoAmbientProbeServices, mongoArgs, assertPinnedImage,
  assertProbeContainerIdentity, assertOwnedProbeContainer, assertProbeHello,
} from "./ci-synthetic-mongo-probe-policy.mjs";

const NODE_DIGEST = "sha256:3f85f6ebae3420802287ac84c5d8f12390b5b594d1348c23940151ea59a2e3e6";
const NODE_IMAGE = `docker.io/library/node@${NODE_DIGEST}`;
const BRANCH = "refs/heads/ci/synthetic-session-launcher";
const PARENT = "61ab3e1dc3a8c95e9886fd80585929e017acf118";
const PROBE_FILE = "tests/synthetic/ci-session-client-probe.mjs";
const MANIFESTS = new Map([
  ["package.json", "572803a3f62736669e24da51e564975139b1bddd"],
  ["package-lock.json", "c7adc27f405190254b2b3219413534efd9e0b4de"],
  ["apps/api/package.json", "b370d05224a120d6ec672e494bfd0a489b529f13"],
  ["apps/web/package.json", "369f65ba2cfeac8a7357b3902fa6ae80e157f2c6"],
]);
const TMP = "rw,nosuid,nodev,noexec,size=64m,mode=0700,uid=65534,gid=65534";
let interrupted = false;
process.once("SIGTERM", () => { interrupted = true; });
process.once("SIGINT", () => { interrupted = true; });
const demand = (condition, code) => { if (!condition) throw new Error("Session launcher refused: " + code); };
const id64 = x => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);
const imageId = x => typeof x === "string" && /^sha256:[0-9a-f]{64}$/.test(x);
const decimal = x => typeof x === "string" && /^[1-9][0-9]{0,19}$/.test(x);
const empty = x => x == null || Object.keys(x).length === 0;
const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const sameOptions = (x,y) => typeof x === "string" && eq(x.split(",").sort(), y.split(",").sort());

async function main() {
  const e = process.env;
  demand(e.CI === "true" && e.GITHUB_ACTIONS === "true" &&
    e.RUNNER_ENVIRONMENT === "github-hosted" && e.RUNNER_OS === "Linux" && e.RUNNER_ARCH === "X64" &&
    e.GITHUB_REPOSITORY === "afsify/branchnook" && e.GITHUB_REF === BRANCH &&
    e.GITHUB_EVENT_NAME === "push" && decimal(e.GITHUB_RUN_ID) && decimal(e.GITHUB_RUN_ATTEMPT),
    "runner");
  demand(process.platform === "linux" && process.arch === "x64" && process.argv.length === 2, "platform");
  assertNoAmbientProbeServices(e);
  for (const key of ["BETTER_AUTH_SECRETS", "AUTH_SECRET", "EMAIL_PROVIDER", "EMAIL_FROM",
    "RESEND_API_KEY", "NPM_TOKEN", "NODE_AUTH_TOKEN", "NPM_CONFIG_USERCONFIG",
    "NPM_CONFIG_GLOBALCONFIG", "NODE_OPTIONS"]) demand(e[key] === undefined, "ambient");
  const repo = realpathSync(process.cwd());
  demand(repo === realpathSync(e.GITHUB_WORKSPACE), "workspace");
  const nonce = randomBytes(8).toString("hex");
  const run = e.GITHUB_RUN_ID, attempt = e.GITHUB_RUN_ATTEMPT;
  const dbName = `bnci_${run}_${attempt}_${nonce}`, replicaSet = `bnci_${nonce}`, memberHost = "localhost:53001";
  demand(dbName.length <= 63, "namespace");
  const labels = Object.freeze({ "org.branchnook.synthetic.kind": "session-launcher-probe",
    "org.branchnook.synthetic.run": run, "org.branchnook.synthetic.attempt": attempt,
    "org.branchnook.synthetic.nonce": nonce });
  const spec = { nonce, dbName, replicaSet, memberHost, labels, name: `bnci-session-mongo-${nonce}`,
    uri: `mongodb://127.0.0.1:53001/${dbName}?replicaSet=${replicaSet}&directConnection=true&serverSelectionTimeoutMS=2000`,
    bootstrapUri: "mongodb://127.0.0.1:53001/admin?directConnection=true&serverSelectionTimeoutMS=2000" };
  const clientName = `bnci-session-node-${nonce}`;
  const home = mkdtempSync("/tmp/bnci-session-launcher-");
  const dockerConfig = join(home, "docker"); mkdirSync(dockerConfig);
  const context = join(home, "context"); mkdirSync(context);
  const stage = join(context, "stage"); mkdirSync(stage);
  const dockerEnv = { PATH: "/usr/bin:/bin", HOME: dockerConfig, DOCKER_CLI_HINTS: "false" };
  let mongo = null, mongoImage = null, node = null, built = null, failure = null, success = false, cleanupFailed = false;
  function command(exe, args, { cwd = repo, env = dockerEnv, timeout = 15000, tolerate = false, cleanup = false } = {}) {
    demand(!interrupted || cleanup, "interrupted");
    const result = spawnSync(exe, args, { cwd, env, timeout, encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    if (!tolerate) demand(!result.error && result.status === 0, "command-failed");
    return { ok: !result.error && result.status === 0, out: result.stdout ?? "" };
  }
  const docker = (args, opt) => command("/usr/bin/docker", ["--host", "unix:///var/run/docker.sock", "--config", dockerConfig, ...args], opt);
  function one(result) { const items = JSON.parse(result.out); demand(Array.isArray(items) && items.length === 1,"inspection"); return items[0]; }
  function inspectImage(id, cleanup = false) { return one(docker(["image", "inspect", id], { cleanup })); }
  function inspectMongo(running, cleanup = false) {
    demand(id64(mongo) && imageId(mongoImage), "mongo-id");
    const obj = one(docker(["container", "inspect", mongo], { cleanup }));
    if (cleanup) assertProbeContainerIdentity(obj, spec, mongo, mongoImage);
    else assertOwnedProbeContainer(obj, spec, mongo, mongoImage, running);
    return obj;
  }
  function inspectBuilt(cleanup = false) {
    demand(imageId(built), "built-id");
    const obj = inspectImage(built, cleanup);
    demand(obj.Id === built && obj.Os === "linux" && obj.Architecture === "amd64", "built-image");
    for (const [k,v] of Object.entries(labels)) demand(obj.Config?.Labels?.[k] === v, "built-label");
    demand(obj.Config?.Labels?.["org.branchnook.synthetic.base"] === NODE_DIGEST, "built-base");
    return obj;
  }
  const expectedNodeEnv = { CI: "true", GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "github-hosted",
    GITHUB_REPOSITORY: "afsify/branchnook", GITHUB_REF: BRANCH, GITHUB_EVENT_NAME: "push",
    GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt, BRANCHNOOK_SESSION_NONCE: nonce, HOME: "/tmp" };
  const stay = ["-e", "setTimeout(()=>{},180000)"];
  function inspectNode(running, cleanup = false) {
    demand(id64(node) && imageId(built), "node-id");
    const obj = one(docker(["container", "inspect", node], { cleanup }));
    demand(obj.Id === node && obj.Name === "/" + clientName && obj.Image === built && obj.Config?.Image === built, "node-identity");
    for (const [k,v] of Object.entries(labels)) demand(obj.Config.Labels?.[k] === v, "node-label");
    if (cleanup) return obj;
    const h = obj.HostConfig, c = obj.Config;
    demand(c.User === PROBE_USER && eq(c.Entrypoint, ["/usr/local/bin/node"]) && eq(c.Cmd, stay) &&
      c.WorkingDir === "/opt/bnci", "node-command");
    const expectedKeys = new Set(["PATH", "NODE_VERSION", "YARN_VERSION", ...Object.keys(expectedNodeEnv)]);
    demand(Array.isArray(c.Env) && c.Env.every(x => expectedKeys.has(x.split("=")[0])) &&
      Object.entries(expectedNodeEnv).every(([k,v])=>c.Env.includes(k+"="+v)), "node-environment");
    demand(h.NetworkMode === "container:" + mongo && !h.PublishAllPorts && empty(h.PortBindings) &&
      empty(obj.NetworkSettings?.Ports) && empty(h.Binds) && empty(h.VolumesFrom) &&
      empty(h.Devices) && h.PidMode !== "host" && h.IpcMode !== "host", "node-network-mount");
    demand(!h.Privileged && h.ReadonlyRootfs && h.CapDrop?.includes("ALL") &&
      h.SecurityOpt?.some(x=>x==="no-new-privileges"||x==="no-new-privileges=true"), "node-privileges");
    demand(eq(Object.keys(h.Tmpfs??{}),["/tmp"]) && sameOptions(h.Tmpfs["/tmp"], TMP) &&
      Array.isArray(obj.Mounts) && obj.Mounts.every(m=>m.Type==="tmpfs"&&m.Destination==="/tmp"), "node-tmpfs");
    if (running) demand(obj.State?.Running === true && !obj.State.Paused && !obj.State.Restarting, "node-running");
    return obj;
  }
  function shell(uri, code, tolerate = false) {
    inspectMongo(true);
    demand(uri === spec.uri || uri === spec.bootstrapUri,"mongo-uri");
    return docker(["exec","--user",PROBE_USER,mongo,"/usr/bin/mongosh","--norc","--quiet","--eval",code,uri], { tolerate,timeout:12000 });
  }
  function marker(r,m) { return r.ok && r.out.split(/\r?\n/).some(x=>x.trim()===m); }
  async function waitFor(fn) {
    const end=Date.now()+65000;
    while(Date.now()<end){ if(fn())return; await delay(1000); }
    demand(false,"mongo-ready-timeout");
  }
  function hash(path, cwd) { return command("/usr/bin/git",["hash-object","--no-filters",path],{cwd}).out.trim(); }
  function verifyStageTree(path) {
    const st=lstatSync(path);
    if(st.isSymbolicLink()) {
      const target=realpathSync(path);
      demand(target===stage||target.startsWith(stage+sep),"external-stage-link");
      return;
    }
    demand(st.isDirectory()||st.isFile(),"nonregular-stage-file");
    if(st.isDirectory()) for(const name of readdirSync(path)) verifyStageTree(join(path,name));
  }
  try {
    demand(command("/usr/bin/git",["rev-parse","HEAD^"]).out.trim()===PARENT,"parent");
    for(const [path,sha] of MANIFESTS){
      demand(hash(path,repo)===sha,"manifest-hash");
      const dest=join(stage,path); mkdirSync(dirname(dest),{recursive:true}); copyFileSync(join(repo,path),dest);
    }
    const probeDest=join(stage,PROBE_FILE);mkdirSync(dirname(probeDest),{recursive:true});
    copyFileSync(join(repo,PROBE_FILE),probeDest);
    const lock=JSON.parse(readFileSync(join(stage,"package-lock.json"),"utf8"));
    demand(lock.lockfileVersion===3 && lock.packages["node_modules/mongodb"].version==="7.9.1","locked-driver");
    for(const entry of Object.values(lock.packages)){
      if(entry.resolved && !entry.link) demand(entry.resolved.startsWith("https://registry.npmjs.org/") && typeof entry.integrity==="string","lock-origin");
    }
    // Fresh config and cache. Host runner restore ONLY, no workspace source beyond the manifests/probe.
    const npmHome=join(home,"npm");mkdirSync(npmHome);
    const userConfig=join(npmHome,"user.npmrc"), globalConfig=join(npmHome,"global.npmrc");
    writeFileSync(userConfig,""); writeFileSync(globalConfig,"");
    const runnerPath=String(e.PATH).split(":").filter(path=>path.startsWith("/")&&!path.includes("::")).join(":");
    command("npm",["ci","--workspace=@branchnook/api","--include-workspace-root","--include=dev",
      "--ignore-scripts","--no-audit","--no-fund","--registry=https://registry.npmjs.org",
      "--userconfig="+userConfig,"--globalconfig="+globalConfig,"--cache="+join(npmHome,"cache")],
      { cwd:stage, env:{PATH:runnerPath, HOME:npmHome, CI:"true"}, timeout:180000 });
    for(const [path,sha] of MANIFESTS)demand(hash(path,stage)===sha,"staged-manifest");
    demand(hash(PROBE_FILE,stage)===hash(PROBE_FILE,repo),"probe-hash");
    verifyStageTree(stage);
    demand(!readdirSync(join(stage,"apps","api")).includes("src"),"unexpected-app-source");
    console.log("LOCKED_STAGED_DRIVER_NO_APP_SOURCE_VERIFIED");

    docker(["image","pull","--platform","linux/amd64",PROBE_IMAGE],{timeout:180000});
    mongoImage=assertPinnedImage(inspectImage(PROBE_IMAGE));
    docker(["image","pull","--platform","linux/amd64",NODE_IMAGE],{timeout:180000});
    const base=inspectImage(NODE_IMAGE);
    demand(imageId(base.Id)&&base.Os==="linux"&&base.Architecture==="amd64"&&
      base.RepoDigests?.some(x=>[NODE_IMAGE,"library/node@"+NODE_DIGEST,"node@"+NODE_DIGEST].includes(x)),"node-image");
    // No RUN, no remote ADD, no build args/secrets or mounts. Context contains only stage and this Dockerfile.
    const file=join(context,"Dockerfile");
    writeFileSync(file,`FROM ${NODE_IMAGE}\nCOPY --chown=65534:65534 stage/ /opt/bnci/\nWORKDIR /opt/bnci\nUSER 65534:65534\n`);
    const iid=join(home,"image-id");
    const buildArgs=["build","--platform","linux/amd64","--network","none","--pull=false","--iidfile",iid];
    for(const [k,v] of Object.entries(labels))buildArgs.push("--label",k+"="+v);
    buildArgs.push("--label","org.branchnook.synthetic.base="+NODE_DIGEST,context);
    docker(buildArgs,{timeout:180000});
    built=readFileSync(iid,"utf8").trim();inspectBuilt();

    const createMongo=["container","create","--pull","never","--platform","linux/amd64","--name",spec.name,
      "--network","none","--read-only","--user",PROBE_USER,"--cap-drop","ALL","--security-opt","no-new-privileges=true",
      "--memory","1536m","--cpus","1","--pids-limit","256","--env","HOME=/tmp"];
    for(const [k,v] of Object.entries(labels))createMongo.push("--label",k+"="+v);
    for(const [k,v] of Object.entries(PROBE_OPTIONS))createMongo.push("--tmpfs",k+":"+v);
    createMongo.push("--entrypoint","/usr/bin/mongod",PROBE_IMAGE,...mongoArgs(spec));
    mongo=docker(createMongo).out.trim();demand(id64(mongo),"mongo-create");
    inspectMongo(false);docker(["container","start",mongo]);
    await waitFor(()=>marker(shell(spec.bootstrapUri,'if(db.adminCommand({ping:1}).ok!==1)throw Error("ping"); print("PING_OK");',true),"PING_OK"));
    const init={_id:replicaSet,members:[{_id:0,host:memberHost}]};
    demand(marker(shell(spec.bootstrapUri,`if(db.adminCommand({replSetInitiate:${JSON.stringify(init)}}).ok!==1)throw Error("init"); print("INIT_OK");`),"INIT_OK"),"init");
    await waitFor(()=>{
      const result=shell(spec.uri,'const h=db.adminCommand({hello:1}); print("HELLO:"+JSON.stringify({ok:h.ok,isWritablePrimary:h.isWritablePrimary,setName:h.setName,hosts:h.hosts,primary:h.primary,me:h.me,version:db.version(),dbName:db.getName()}));',true);
      const line=result.out.split(/\r?\n/).find(x=>x.startsWith("HELLO:"));
      if(!result.ok||!line)return false;
      const obj=JSON.parse(line.slice(6));if(!obj.isWritablePrimary)return false;
      assertProbeHello(obj,spec);return true;
    });
    console.log("OWNED_MONGO_NETWORK_NONE_PRIMARY_VERIFIED");

    inspectMongo(true);inspectBuilt();
    const createNode=["container","create","--pull","never","--platform","linux/amd64","--name",clientName,
      "--network","container:"+mongo,"--read-only","--user",PROBE_USER,"--cap-drop","ALL","--security-opt","no-new-privileges=true",
      "--memory","768m","--cpus","1","--pids-limit","128","--tmpfs","/tmp:"+TMP,"--workdir","/opt/bnci"];
    for(const [k,v] of Object.entries(labels))createNode.push("--label",k+"="+v);
    for(const [k,v] of Object.entries(expectedNodeEnv))createNode.push("--env",k+"="+v);
    createNode.push("--entrypoint","/usr/local/bin/node",built,...stay);
    node=docker(createNode).out.trim();demand(id64(node),"node-create");
    inspectNode(false);inspectMongo(true);docker(["container","start",node]);inspectNode(true);inspectMongo(true);
    // Check actual namespace inode, not only Docker's configuration string.
    const mongoNs=docker(["exec","--user",PROBE_USER,mongo,"/usr/bin/readlink","/proc/self/ns/net"]).out.trim();
    const nodeNs=docker(["exec","--user",PROBE_USER,node,"/usr/local/bin/node","-e","console.log(require('node:fs').readlinkSync('/proc/self/ns/net'))"]).out.trim();
    demand(/^net:\[\d+\]$/.test(mongoNs)&&mongoNs===nodeNs,"network-namespace");
    console.log("EXACT_OWNED_CLIENT_SHARED_NAMESPACE_VERIFIED");
    inspectMongo(true);inspectNode(true);
    // One execution; no fixture/auth invocation in this prerequisite. Raw child output is never emitted.
    demand(marker(docker(["exec","--user",PROBE_USER,node,"/usr/local/bin/node","/opt/bnci/"+PROBE_FILE],{timeout:30000}),"SYNTHETIC_LOCKED_DRIVER_NETWORK_NONE_READ_OK"),"client-probe");
    console.log("SYNTHETIC_LOCKED_DRIVER_NETWORK_NONE_READ_OK");
    success=true;
  } catch (error) { failure=error; }
  finally {
    // Reverse order, exact owned IDs only. Never prune, remove by name, drop databases, or touch other containers.
    for(const [id,verify] of [[node,inspectNode],[mongo,inspectMongo]])if(id){
      try{
        verify(false,true);
        docker(["container","rm","--force",id],{cleanup:true,timeout:20000});
        demand(docker(["container","ls","--all","--no-trunc","--quiet","--filter","id="+id],{cleanup:true}).out.trim()==="","container-remains");
      }catch{cleanupFailed=true;}
    }
    if(built){
      try{inspectBuilt(true);docker(["image","rm",built],{cleanup:true,timeout:20000});
        demand(!docker(["image","inspect",built],{cleanup:true,tolerate:true}).ok,"image-remains");
      }catch{cleanupFailed=true;}
    }
    try{rmSync(home,{recursive:true,force:false});}catch{cleanupFailed=true;}
    if(!cleanupFailed)console.log("OWNED_CLIENT_MONGO_IMAGE_AND_STAGE_REMOVAL_VERIFIED");
  }
  if(failure)throw failure;
  demand(success&&!cleanupFailed&&!interrupted,"cleanup-or-probe");
  console.log("SYNTHETIC_SESSION_LAUNCHER_PROBE_COMPLETE");
}
try{await main();}catch(error){
  const safe=error instanceof Error&&/^(Session launcher refused|Synthetic Mongo probe refused|Synthetic qualification refused): [a-z0-9-]+$/.test(error.message)
    ?error.message:"Session launcher refused: unexpected-error";
  console.error(safe);process.exitCode=1;
}
