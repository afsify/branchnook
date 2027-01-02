/**
 * Synthetic hosted-CI-only fixture. The reviewed launcher must
 * create and verify an owned loopback-only Mongo replica set and execute
 * this exact file in its network namespace. Never run locally.
 */
import { randomBytes } from "node:crypto";
import { createServer, type Socket } from "node:net";
import { networkInterfaces } from "node:os";
import { Writable } from "node:stream";
import { once } from "node:events";
import type { Server } from "node:http";

function check(condition: unknown, code: string): asserts condition {
  if (!condition) throw new Error("Synthetic session invariant: " + code);
}
const env = process.env;
const branch = "refs/heads/ci/actual-app-space-synthetic";
const run = env.GITHUB_RUN_ID;
const attempt = env.GITHUB_RUN_ATTEMPT;
const nonce = env.BRANCHNOOK_SESSION_NONCE;
check(env.CI === "true" && env.GITHUB_ACTIONS === "true" &&
  env.RUNNER_ENVIRONMENT === "github-hosted" && env.GITHUB_REPOSITORY === "afsify/branchnook" &&
  env.GITHUB_REF === branch && env.GITHUB_EVENT_NAME === "push" && env.NODE_ENV === "test",
  "runner");
check(process.platform === "linux" && process.arch === "x64" &&
  Object.keys(networkInterfaces()).every(key => key === "lo"), "network-namespace");
check(run && /^[1-9][0-9]{0,19}$/.test(run) && attempt && /^[1-9][0-9]{0,19}$/.test(attempt) &&
  nonce && /^[0-9a-f]{16}$/.test(nonce), "nonce");
for (const key of ["MONGODB_URI", "TEST_MONGODB_URI", "DATABASE_URL", "BETTER_AUTH_SECRET",
  "BETTER_AUTH_SECRETS", "AUTH_SECRET", "BETTER_AUTH_URL", "TRUSTED_ORIGINS", "APP_ORIGIN",
  "EMAIL_PROVIDER", "EMAIL_FROM", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD",
  "RESEND_API_KEY", "PLATFORM_OPERATOR_USER_ID", "NPM_TOKEN", "NODE_AUTH_TOKEN"]) {
  check(env[key] === undefined, "ambient-service");
}
const dbName = `bnci_${run}_${attempt}_${nonce}`;
check(dbName.length <= 63, "namespace-length");
const replica = `bnci_${nonce}`;
const member = "localhost:53001";
const uri = `mongodb://127.0.0.1:53001/${dbName}?replicaSet=${replica}&directConnection=true&serverSelectionTimeoutMS=2000`;
const origin = "http://127.0.0.1:53002";
const signingSecret = randomBytes(32).toString("hex");
env.BETTER_AUTH_SECRET = signingSecret;
env.BETTER_AUTH_URL = origin;
env.TRUSTED_ORIGINS = origin;
const names = (id: number) => "Fictional Person " + (2000 + id);
const email = (id: number) => "fixture-s00200-p" + String(id).padStart(4, "0") + "@example.test";
const password = () => randomBytes(24).toString("hex");

type Delivery = { to: string; otp: string };
const deliveries: Delivery[] = [];
const sockets = new Set<Socket>();
const smtp = createServer(socket => {
  sockets.add(socket);
  socket.on("close", () => sockets.delete(socket));
  socket.setTimeout(5000, () => socket.destroy());
  socket.on("error", () => {});
  let buffer = "", recipient = "", message = "";
  let reading = false;
  socket.write("220 fictional.invalid ESMTP\r\n");
  socket.on("data", chunk => {
    buffer += chunk.toString("utf8");
    if (buffer.length + message.length > 32768) { socket.destroy(); return; }
    let end: number;
    while ((end = buffer.indexOf("\r\n")) !== -1) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (reading) {
        if (line !== ".") { message += line + "\n"; continue; }
        reading = false;
        const code = message.match(/\b(\d{6})\b/);
        if (!recipient || !code) { socket.write("554 synthetic fixture rejected\r\n"); continue; }
        deliveries.push({ to: recipient, otp: code[1]! });
        socket.write("250 accepted\r\n"); recipient = ""; message = "";
      } else if (/^(EHLO|HELO) /i.test(line)) socket.write("250 fictional.invalid\r\n");
      else if (/^MAIL FROM:/i.test(line)) { recipient = ""; message = ""; socket.write("250 accepted\r\n"); }
      else if (/^RCPT TO:/i.test(line)) {
        const m = line.match(/^RCPT TO:<([^>]+)>$/i);
        if (!m || !/^fixture-s00200-p\d{4}@example\.test$/.test(m[1]!) || recipient) {
          socket.write("550 rejected\r\n"); continue;
        }
        recipient = m[1]!; socket.write("250 accepted\r\n");
      } else if (/^DATA$/i.test(line) && recipient) { reading = true; message = ""; socket.write("354 end with dot\r\n"); }
      else if (/^QUIT$/i.test(line)) { socket.end("221 closing\r\n"); }
      else if (/^RSET$/i.test(line)) { recipient = ""; message = ""; socket.write("250 reset\r\n"); }
      else socket.write("500 unsupported\r\n");
    }
  });
});

async function main() {
  const { MongoClient } = await import("mongodb");
  const { default: mongoose, Types } = await import("mongoose");
  const { createAuth } = await import("../../src/auth/auth.js");
  const { createApp } = await import("../../src/app.js");
  const { createRedactedLogger } = await import("../../src/lib/logger.js");
  const { FamilySpaceModel, MembershipModel, PersonModel, RelationshipModel, InviteModel } = await import("../../src/db/models.js");
  const preflight = new MongoClient(uri);
  let server: Server | undefined;
  const logs: string[] = [];
  const logger = createRedactedLogger(new Writable({write(chunk,_encoding,cb){logs.push(String(chunk));cb();}}));
  async function closeServer(){if(server?.listening){server.closeAllConnections();server.close();await once(server,"close");}server=undefined;}
  async function listen(app:ReturnType<typeof createApp>){server=app.listen(53002,"127.0.0.1");await once(server,"listening");}
  function obj(x:unknown){check(typeof x==="object"&&x!==null&&!Array.isArray(x),"payload");return x as Record<string,unknown>;}
  async function call(path:string,method="GET",body?:object,cookie?:string,ip="192.0.2.40"){
    const res=await fetch(origin+path,{method,headers:{origin,"x-forwarded-for":ip,
      ...(body?{"content-type":"application/json"}:{}),...(cookie?{cookie}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(10000)});
    return {status:res.status,cache:res.headers.get("cache-control"),robots:res.headers.get("x-robots-tag"),
      referrer:res.headers.get("referrer-policy"),payload:obj(await res.json()),cookies:res.headers.getSetCookie()};
  }
  function list(res:Awaited<ReturnType<typeof call>>,reason:string){
    check(res.status===200&&res.cache==="no-store, private"&&Array.isArray(res.payload.spaces),reason);
    return res.payload.spaces.map(obj);
  }
  function exact(actual:Record<string,unknown>[],expected:Array<{id:string;name:string;role:string}>){
    return actual.length===expected.length&&expected.every(e=>actual.some(a=>a.id===e.id&&a.name===e.name&&a.role===e.role));
  }
  const secrets=[signingSecret];
  try{
    check(mongoose.connection.readyState===0,"disconnected");
    await preflight.connect();
    const initial=preflight.db(dbName);
    const h=await initial.admin().command({hello:1}),info=await initial.admin().command({buildInfo:1});
    const before=await initial.admin().listDatabases({nameOnly:true});
    check(h.ok===1&&h.isWritablePrimary===true&&h.setName===replica&&h.hosts.length===1&&h.hosts[0]===member&&
      h.primary===member&&h.me===member&&info.version==="8.0.40"&&initial.databaseName===dbName,"mongo-identity");
    check(before.databases.every(x=>["admin","config","local"].includes(x.name))&&
      (await initial.listCollections().toArray()).length===0,"mongo-empty");
    await preflight.close();
    await listen(createApp());
    const health=await call("/api/healthz");
    check(health.status===200&&health.payload.ok===true&&health.payload.service==="branchnook-api"&&
      typeof health.payload.timestamp==="string"&&Number.isFinite(Date.parse(health.payload.timestamp))&&
      health.robots==="noindex, nofollow"&&health.referrer==="no-referrer","health");
    const down=await call("/api/readyz");
    check(down.status===503&&down.payload.ok===false&&down.payload.db==="down"&&down.cache==="no-store, private","ready-down");
    await closeServer();
    await mongoose.connect(uri,{autoCreate:false,autoIndex:false});
    const db=mongoose.connection.db!;
    check(db.databaseName===dbName&&Number(mongoose.connection.readyState)===1,"mongo-identity");
    await FamilySpaceModel.createCollection();await FamilySpaceModel.createIndexes();
    await MembershipModel.createCollection();await MembershipModel.createIndexes();
    smtp.listen(53003,"127.0.0.1");await once(smtp,"listening");
    const auth=createAuth({db,client:mongoose.connection.getClient(),logger,
      smtpConfig:{host:"127.0.0.1",port:53003,from:"synthetic@example.test",provider:"smtp"},
      otpRateLimitMax:20,relaxAuthRateLimitForTests:true});
    await listen(createApp(auth,logger));
    const up=await call("/api/readyz");
    check(up.status===200&&up.payload.ok===true&&up.payload.db==="up"&&up.cache==="no-store, private","ready-up");
    console.log("SYNTHETIC_ACTUAL_APP_HEALTH_READY_OK");
    const unauth=await call("/api/spaces");
    check(unauth.status===401&&unauth.cache==="no-store, private"&&unauth.payload.code==="UNAUTHORIZED","unauthenticated");
    check((await call("/api/spaces","POST",{name:"Fictional Space Unauthorized"})).status===401,"unauthenticated");
    async function register(id:number){
      const mail=email(id),pass=password(),ip="192.0.2."+String(40+id),count=deliveries.length;
      secrets.push(mail,pass);
      const post=(path:string,body:object)=>call("/api/auth/"+path,"POST",body,undefined,ip);
      const signup=await post("sign-up/email",{name:names(id),email:mail,password:pass});
      check(signup.status===200&&signup.cache==="no-store, private"&&deliveries.length===count+1,"signup");
      const delivery=deliveries[count]!;
      check(delivery.to===mail&&/^\d{6}$/.test(delivery.otp),"otp");secrets.push(delivery.otp);
      check((await post("sign-in/email",{email:mail,password:pass})).status===403,"unverified");
      check((await post("email-otp/verify-email",{email:mail,otp:delivery.otp})).status===200,"verify");
      const signed=await post("sign-in/email",{email:mail,password:pass});
      check(signed.status===200&&signed.cookies.length>0,"signin");
      const user=obj(signed.payload.user);
      check(typeof user.id==="string"&&user.id.length>0,"uid");
      const cookie=signed.cookies.map(x=>x.split(";")[0]).join("; ");
      check(cookie.length>0,"cookie");secrets.push(cookie);
      return {uid:user.id,cookie};
    }
    const a=await register(1),b=await register(2);
    check(a.uid!==b.uid&&a.cookie!==b.cookie,"session-distinct");
    const spaces=(cookie:string)=>call("/api/spaces","GET",undefined,cookie);
    check(list(await spaces(a.cookie),"empty-list").length===0&&list(await spaces(b.cookie),"empty-list").length===0,"empty-list");
    check((await call("/api/spaces","POST",{name:" "},a.cookie)).status===400,"invalid-name");
    async function createSpace(name:string,cookie:string){
      const result=await call("/api/spaces","POST",{name},cookie),sp=obj(result.payload.space);
      check(result.status===201&&result.cache==="no-store, private"&&typeof sp.id==="string"&&/^[0-9a-f]{24}$/.test(sp.id)&&sp.name===name&&sp.role==="owner","create-space");
      return {id:sp.id,name,role:"owner"};
    }
    const first=await createSpace("Fictional Space A",a.cookie),second=await createSpace("Fictional Space B",b.cookie);
    check(first.id!==second.id,"space-distinct");
    check(exact(list(await spaces(a.cookie),"owner-list"),[first]),"owner-list");
    check(exact(list(await spaces(b.cookie),"foreign-list"),[second]),"foreign-list");
    const patch=(id:string,name:string,cookie:string)=>call("/api/spaces/"+id,"PATCH",{name},cookie);
    const denied=await patch(first.id,"Fictional Space Denied",b.cookie);
    check(denied.status===403&&denied.payload.code==="FORBIDDEN"&&denied.cache==="no-store, private","foreign-denied");
    check((await patch(second.id,"Fictional Space Denied",a.cookie)).status===403,"foreign-denied");
    check((await patch("invalid-id","Fictional Space Denied",a.cookie)).status===400,"invalid-space-id");
    const renamed={...first,name:"Fictional Space A Renamed"};
    const rename=await patch(first.id,renamed.name,a.cookie),rp=obj(rename.payload.space);
    check(rename.status===200&&rp.id===first.id&&rp.name===renamed.name,"owner-rename");
    check(exact(list(await spaces(a.cookie),"owner-list"),[renamed])&&exact(list(await spaces(b.cookie),"foreign-list"),[second]),"owner-list");
    const leave=(id:string,cookie:string)=>call("/api/spaces/"+id+"/leave","POST",{},cookie);
    const ownerDenied=await leave(first.id,a.cookie);
    check(ownerDenied.status===409&&ownerDenied.payload.code==="SOLE_OWNER_CANNOT_LEAVE","owner-leave");
    console.log("SYNTHETIC_ACTUAL_APP_AUTH_AND_SPACE_ISOLATION_OK");
    // Synthetic setup grant only; no invite or person API.
    const mid=new Types.ObjectId();
    await MembershipModel.create({_id:mid,familySpaceId:new Types.ObjectId(first.id),userId:b.uid,
      role:"viewer",status:"active",linkedPersonId:null,invitedByUserId:null,joinedAt:new Date(),revokedAt:null});
    const viewer={...renamed,role:"viewer"};
    check(exact(list(await spaces(b.cookie),"viewer-list"),[second,viewer]),"viewer-list");
    const viewerDenied=await patch(first.id,"Fictional Space Viewer Denied",b.cookie);
    check(viewerDenied.status===403&&viewerDenied.payload.code==="FORBIDDEN","viewer-denied");
    check(exact(list(await spaces(a.cookie),"owner-list"),[renamed]),"owner-list");
    const left=await leave(first.id,b.cookie);
    check(left.status===200&&left.payload.leftSpaceId===first.id,"viewer-leave");
    check(exact(list(await spaces(b.cookie),"revoked-list"),[second]),"revoked-list");
    check((await patch(first.id,"Fictional Space Revoked Denied",b.cookie)).status===403,"revoked-denied");
    const membership=await MembershipModel.findById(mid).lean();
    check(membership?.status==="revoked"&&membership.linkedPersonId===null&&membership.revokedAt instanceof Date,"fixture-member");
    check(await FamilySpaceModel.countDocuments({})===2&&await MembershipModel.countDocuments({})===3,"final-count");
    const coll=(await db.listCollections({}, {nameOnly:true}).toArray()).map(c=>c.name);
    check(![PersonModel.collection.name,RelationshipModel.collection.name,InviteModel.collection.name].some(n=>coll.includes(n)),"no-person-collections");
    const after=await db.admin().listDatabases({nameOnly:true});
    check(after.databases.filter(x=>!["admin","config","local"].includes(x.name)).map(x=>x.name).join()===dbName,"final-namespace");
    const joined=logs.join("");for(const value of secrets)check(!joined.includes(value),"log-redaction");
    console.log("SYNTHETIC_ACTUAL_APP_VIEWER_ROLE_AND_LEAVE_OK");
  }finally{
    for(const socket of sockets)socket.destroy();
    if(smtp.listening){smtp.close();await once(smtp,"close");}
    await closeServer();await preflight.close();await mongoose.disconnect();
    delete env.BETTER_AUTH_SECRET;delete env.BETTER_AUTH_URL;delete env.TRUSTED_ORIGINS;
  }
}
try{await main();console.log("SYNTHETIC_ACTUAL_APP_SPACE_FIXTURE_COMPLETE");}
catch(error){
  const safe=error instanceof Error&&/^Synthetic session invariant: [a-z0-9-]+$/.test(error.message)?error.message:"Synthetic session fixture failed: unexpected-error";
  console.log(safe);process.exitCode=1;
}
