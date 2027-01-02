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
const BRANCH = "refs/heads/ci/actual-app-space-synthetic";
const PARENT = "d763d9cbfec7d552c841f34ed606f063608c156a";
const FIXTURE_FILE = "apps/api/tests/synthetic/actualAppSpaces.test.ts";
const CONFIG_FILE = "apps/api/tsconfig.actual-app-space-ci.json";
const ENTRY_FILE = "apps/api/dist-actual-app-space-ci/tests/synthetic/actualAppSpaces.test.js";
const PUBLIC_CLOSURE = new Map([
  ["tsconfig.base.json", "0e4bf7be327b4ea418f0a6921a15f3e2b0db4a97"],
  ["apps/api/src/auth/auth.ts", "5c09660268177a026ed169ba7d811da54723d7cb"],
  ["apps/api/src/auth/requiredAuthSecret.mjs", "01dae46072bae39e993cc6d938e0d454d833706e"],
  ["apps/api/src/auth/requiredAuthSecret.d.mts", "df54bdad26981bbaab442d50eaa8d6b66efab357"],
  ["apps/api/src/lib/logger.ts", "a482f206c8ec0c62fe4d9b267033fdd885059ea3"],
  ["apps/api/src/lib/mailer.ts", "4f43ef37178961a9b640c5010d81cb834eb7be7a"],
  ["apps/api/src/middleware/requireAuth.ts", "a10663c9da6db92f0f7b0c2f6f46dfa45c1b3c3d"],
  ["apps/api/src/middleware/cacheControl.ts", "6b11e4cebf537f5ad04e6e750fd50efeb7612274"],
  ["apps/api/src/app.ts", "308e5ca700be6edcaf729e51c05150aedcbeeaa7"],
  ["apps/api/src/routes/inviteRoutes.ts", "9d0d49cca4786d17b7c0993a0b73080ba2365b6b"],
  ["apps/api/src/routes/spaceRoutes.ts", "963af014be960a3dc9f1d9bb93fb6f5e1872910c"],
  ["apps/api/src/middleware/requireSpaceRole.ts", "1d155cd9b8ff860fd3c76b45595ba830edbd2a8b"],
  ["apps/api/src/services/inviteAndMemberService.ts", "21abf37343cf36d05adccc30dfb67962c70da632"],
  ["apps/api/src/services/spaceService.ts", "be520261228e0ac2a5786f887d0708b5137072ba"],
  ["apps/api/src/services/treeService.ts", "061e0e3d37f20a5eb5477fa07c95ef7b61d12968"],
  ["apps/api/src/db/models.ts", "2c0187a428438e96cf44ceeab56febc7a64dbce0"],
  ["apps/api/src/db/pairKey.ts", "c71c3157eb3df91b740ce4df8554401f21116e43"],
]);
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
  const labels = Object.freeze({ "org.branchnook.synthetic.kind": "actual-app-space-fixture",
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
    GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt, BRANCHNOOK_SESSION_NONCE: nonce, NODE_ENV: "test", HOME: "/tmp" };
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
    for(const [path,sha] of [...MANIFESTS,...PUBLIC_CLOSURE]){
      demand(hash(path,repo)===sha,"manifest-hash");
      const dest=join(stage,path); mkdirSync(dirname(dest),{recursive:true}); copyFileSync(join(repo,path),dest);
    }
    for(const path of [FIXTURE_FILE,CONFIG_FILE]){
      const dest=join(stage,path);mkdirSync(dirname(dest),{recursive:true});copyFileSync(join(repo,path),dest);
    }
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
    for(const [path,sha] of [...MANIFESTS,...PUBLIC_CLOSURE])demand(hash(path,stage)===sha,"staged-manifest");
    for(const path of [FIXTURE_FILE,CONFIG_FILE])demand(hash(path,stage)===hash(path,repo),"candidate-hash");
    function listRegular(path){
      const info=lstatSync(path);demand(!info.isSymbolicLink(),"source-link");
      if(info.isDirectory())return readdirSync(path).flatMap(name=>listRegular(join(path,name)));
      demand(info.isFile(),"source-file");return [path.slice(stage.length+1)];
    }
    const closure=[...PUBLIC_CLOSURE.keys()].filter(x=>x.startsWith("apps/api/src/")).sort();
    demand(eq(listRegular(join(stage,"apps/api/src")).sort(),closure),"auth-source-scope");
    demand(eq(listRegular(join(stage,"apps/api/tests")).sort(),[FIXTURE_FILE]),"fixture-scope");
    verifyStageTree(stage);
    console.log("LOCKED_STAGED_ACTUAL_APP_SEED_FREE_CLOSURE_VERIFIED");
    // Compile the exact source and fixture only; no app build or other test suites.
    const compiler=command("node",["node_modules/typescript/bin/tsc","--project",CONFIG_FILE,"--listEmittedFiles"],{
      cwd:stage,env:{PATH:runnerPath,HOME:npmHome,CI:"true"},timeout:60000,tolerate:true});
    if(!compiler.ok){
      const codes=[...new Set(compiler.out.match(/TS\d{4}/g)??[])].filter(x=>/^TS\d{4}$/.test(x)).slice(0,12);
      if(codes.length)console.log("ACTUAL_APP_SPACE_COMPILE_CODES "+codes.join(","));
      demand(false,"actual-app-space-compile");
    }
    const emitted=listRegular(join(stage,"apps/api/dist-actual-app-space-ci")).sort();
    const expectedEmit=[
      "apps/api/dist-actual-app-space-ci/src/auth/auth.js",
      "apps/api/dist-actual-app-space-ci/src/auth/requiredAuthSecret.mjs",
      "apps/api/dist-actual-app-space-ci/src/lib/logger.js",
      "apps/api/dist-actual-app-space-ci/src/lib/mailer.js",
      "apps/api/dist-actual-app-space-ci/src/middleware/requireAuth.js",
      "apps/api/dist-actual-app-space-ci/src/middleware/cacheControl.js",
      "apps/api/dist-actual-app-space-ci/src/app.js",
      "apps/api/dist-actual-app-space-ci/src/routes/inviteRoutes.js",
      "apps/api/dist-actual-app-space-ci/src/routes/spaceRoutes.js",
      "apps/api/dist-actual-app-space-ci/src/middleware/requireSpaceRole.js",
      "apps/api/dist-actual-app-space-ci/src/services/inviteAndMemberService.js",
      "apps/api/dist-actual-app-space-ci/src/services/spaceService.js",
      "apps/api/dist-actual-app-space-ci/src/services/treeService.js",
      "apps/api/dist-actual-app-space-ci/src/db/models.js",
      "apps/api/dist-actual-app-space-ci/src/db/pairKey.js",
      ENTRY_FILE
    ].sort();
    demand(eq(emitted,expectedEmit),"emitted-closure");
    verifyStageTree(stage);
    console.log("SYNTHETIC_ACTUAL_APP_NARROW_TYPECHECK_AND_EMIT_OK");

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
    // One execution. Only fixed non-sensitive phase and error codes may leave the client.
    const result=docker(["exec","--user",PROBE_USER,node,"/usr/local/bin/node","/opt/bnci/"+ENTRY_FILE],{timeout:120000,tolerate:true});
    const phases=["SYNTHETIC_ACTUAL_APP_HEALTH_READY_OK","SYNTHETIC_ACTUAL_APP_AUTH_AND_SPACE_ISOLATION_OK",
      "SYNTHETIC_ACTUAL_APP_VIEWER_ROLE_AND_LEAVE_OK","SYNTHETIC_ACTUAL_APP_SPACE_FIXTURE_COMPLETE"];
    const reasons=new Set(["runner","network-namespace","nonce","ambient-service","namespace-length",
      "mongo-identity","mongo-empty","disconnected","health","ready-down","ready-up","unauthenticated",
      "signup","otp","unverified","verify","signin","session-distinct","empty-list","invalid-name",
      "create-space","space-distinct","owner-list","foreign-list","foreign-denied","owner-rename",
      "owner-leave","invalid-space-id","viewer-list","viewer-denied","viewer-leave","revoked-list",
      "revoked-denied","final-count","no-person-collections","final-namespace","log-redaction",
      "payload","uid","cookie","fixture-member"]);
    const lines=result.out.split(/\r?\n/).map(x=>x.trim());
    for(const phase of phases)if(lines.includes(phase))console.log(phase);
    for(const line of lines){
      const match=line.match(/^Synthetic session invariant: ([a-z0-9-]+)$/);
      if(match&&reasons.has(match[1]))console.log("SYNTHETIC_ACTUAL_APP_SPACE_FIXTURE_FAILED "+match[1]);
      else if(line==="Synthetic session fixture failed: unexpected-error")console.log("SYNTHETIC_ACTUAL_APP_SPACE_FIXTURE_UNEXPECTED_ERROR");
    }
    demand(result.ok&&phases.every(p=>lines.includes(p)),"actual-app-space-fixture");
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
  console.log("SYNTHETIC_ACTUAL_APP_SPACE_CI_COMPLETE");
}
try{await main();}catch(error){
  const safe=error instanceof Error&&/^(Session launcher refused|Synthetic Mongo probe refused|Synthetic qualification refused): [a-z0-9-]+$/.test(error.message)
    ?error.message:"Session launcher refused: unexpected-error";
  console.error(safe);process.exitCode=1;
}
