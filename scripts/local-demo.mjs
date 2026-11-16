// Windows rehearsal with an isolated Supabase Auth, PostgREST and PostgreSQL.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {spawn} from "node:child_process";
import {createHmac,randomBytes,randomUUID} from "node:crypto";
import {once} from "node:events";
import {pathToFileURL} from "node:url";
import {setTimeout as delay} from "node:timers/promises";

const nativeDir=process.env.NOTEWISE_NATIVE_DIR;
const pgRuntime=process.env.NOTEWISE_PG_RUNTIME;
if (!nativeDir || !pgRuntime) throw new Error("Set NOTEWISE_NATIVE_DIR and NOTEWISE_PG_RUNTIME as described in docs/INTEGRATED-DEMO-RUNBOOK.md.");
const root=process.cwd(), origin="http://127.0.0.1:3100", gateway="http://127.0.0.1:59550";
const authPort=59551, restPort=59552, dbPort=59549;
const password=randomUUID(), jwt=randomBytes(40).toString("hex"), writer=randomUUID();
const children=[];
let stopping=false;
let endSession;
const stopped=new Promise(resolve=>{endSession=resolve;});
for(const signal of ["SIGINT","SIGTERM"]) process.once(signal,()=>{stopping=true;endSession();});
const databaseDir=await fs.mkdtemp(path.join(os.tmpdir(),"nw-demo-db-"));
const {default:Postgres}=await import(pathToFileURL(pgRuntime).href);
const pg=new Postgres({databaseDir,port:dbPort,user:"postgres",password,persistent:true,
  postgresFlags:["-c","listen_addresses=127.0.0.1"],onLog:()=>{},onError:()=>{}});
const uri=user=>"postgres://"+user+":"+password+"@127.0.0.1:"+dbPort+"/postgres?sslmode=disable";
const encode=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
const unsigned=encode({alg:"HS256",typ:"JWT"})+"."+encode({role:"anon",exp:Math.floor(Date.now()/1000)+86400});
const anon=unsigned+"."+createHmac("sha256",jwt).update(unsigned).digest("base64url");
let db,proxy,started=false;

function launch(exe,args,env,cwd,visible=false) {
  const child=spawn(exe,args,{env:{...process.env,...env},cwd,windowsHide:true,stdio:visible?["ignore","inherit","inherit"]:"ignore"});
  children.push(child);
  child.on("error",()=>endSession());
  child.once("exit",()=>endSession());
  return child;
}
async function ready(service,url,name) {
  for(let i=0;i<140;i++) {
    if(stopping || service.exitCode!==null || !service.pid) break;
    try {if((await fetch(url,{signal:AbortSignal.timeout(500)})).ok)return;}catch{}
    await delay(150);
  }
  throw new Error(name+" did not start. Check the native paths, runtime libraries and loopback ports.");
}
function gatewayServer() {
  // Match the two URL prefixes used by supabase-js. Auth verifies credentials
  // and PostgREST independently verifies the JWT and sets the database role.
  return http.createServer((req,res)=>{
    const route=req.url.startsWith("/auth/v1/")?"/auth/v1":req.url.startsWith("/rest/v1/")?"/rest/v1":null;
    if(!route || req.headers.apikey!==anon){res.writeHead(403).end();return;}
    const local=http.request({hostname:"127.0.0.1",port:route==="/auth/v1"?authPort:restPort,
      path:req.url.slice(route.length),method:req.method,headers:req.headers},up=>{
      res.writeHead(up.statusCode,up.headers);up.pipe(res);
    });
    local.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(local);
  });
}
async function free(port) {
  const probe=http.createServer();
  probe.listen(port,"127.0.0.1");
  await once(probe,"listening");
  await new Promise(resolve=>probe.close(resolve));
}

try {
  for(const port of [dbPort,59550,authPort,restPort,3100,3188]) await free(port);
  await pg.initialise();await pg.start();started=true;
  db=pg.getPgClient();await db.connect();
  // Passwords here are process-generated UUIDs. Roles exist only in this new cluster.
  await db.query("create role authenticated; create role anon; create role supabase_auth_admin login password '"+password+
    "'; create schema auth authorization supabase_auth_admin; grant create on database postgres to supabase_auth_admin; "+
    "alter role supabase_auth_admin set search_path=auth; create role authenticator noinherit login password '"+password+
    "'; grant authenticated,anon to authenticator;");
  const auth=launch(path.join(nativeDir,"auth.exe"),[],{
    DATABASE_URL:uri("supabase_auth_admin"),GOTRUE_DB_DATABASE_URL:uri("supabase_auth_admin"),GOTRUE_DB_DRIVER:"postgres",
    DB_NAMESPACE:"auth",GOTRUE_DB_NAMESPACE:"auth",GOTRUE_JWT_SECRET:jwt,GOTRUE_JWT_AUD:"authenticated",
    GOTRUE_JWT_DEFAULT_GROUP_NAME:"authenticated",GOTRUE_SITE_URL:origin,GOTRUE_API_HOST:"127.0.0.1",
    PORT:String(authPort),GOTRUE_API_PORT:String(authPort),API_EXTERNAL_URL:gateway+"/auth/v1",
    GOTRUE_EXTERNAL_EMAIL_ENABLED:"true",GOTRUE_MAILER_AUTOCONFIRM:"true",GOTRUE_RATE_LIMIT_SIGN_IN_SIGN_UP:"500",
  },path.join(nativeDir,"auth-2.164.0"));
  await ready(auth,"http://127.0.0.1:"+authPort+"/health","Supabase Auth");
  await db.query("create or replace function auth.uid() returns uuid language sql stable as $$ "+
    "select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$; grant usage on schema auth to authenticated;");
  const migrations=path.join(root,"supabase/migrations");
  for(const file of (await fs.readdir(migrations)).filter(f=>f.endsWith(".sql")).sort())
    await db.query(await fs.readFile(path.join(migrations,file),"utf8"));
  const test=process.argv[2]==="--test";
  if(test) for(const suite of ["ownership","captures","review","topics","runs","summary","reevaluation"]) {
    await db.query(await fs.readFile(path.join(root,"tests/database",suite+".sql"),"utf8"));console.log("Passed SQL suite",suite);
  }
  await db.query("insert into notewise_private.organization_writer values(true,sha256(convert_to($1,'UTF8')))",[writer]);
  const pgBin=path.resolve(path.dirname(pgRuntime),"../../@embedded-postgres/windows-x64/native/bin");
  const rest=launch(path.join(nativeDir,"postgrest.exe"),[],{PATH:pgBin+";"+process.env.PATH,GHCRTS:"-N2",
    PGRST_DB_URI:uri("authenticator"),PGRST_DB_SCHEMAS:"public",PGRST_DB_ANON_ROLE:"anon",
    PGRST_JWT_SECRET:jwt,PGRST_SERVER_HOST:"127.0.0.1",PGRST_SERVER_PORT:String(restPort)},nativeDir);
  await ready(rest,"http://127.0.0.1:"+restPort+"/","PostgREST");
  proxy=gatewayServer();proxy.listen(59550,"127.0.0.1");await once(proxy,"listening");
  const env={NEXT_PUBLIC_SUPABASE_URL:gateway,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:anon,NOTEWISE_TEST_WRITER:writer,
    AI_BASE_URL:"http://127.0.0.1:3188/v1",AI_API_KEY:"loopback-fixture",AI_MODEL:"fixture",AI_WRITE_SECRET:writer,
    NOTEWISE_DEMO_FIXTURE:"1"};
  if(test) {
    const runner=launch(process.execPath,[path.join(path.dirname(process.execPath),"node_modules/npm/bin/npm-cli.js"),"run","test:e2e","--",...process.argv.slice(3),"--workers=2"],env,root,true);
    const [code]=await Promise.race([once(runner,"exit"),stopped.then(()=>[runner.exitCode])]);
    process.exitCode=code??1;
  } else {
    const fixture=launch(process.execPath,["tests/fixtures/ai-server.mjs"],env,root);
    await ready(fixture,"http://127.0.0.1:3188/health","Local AI fixture");
    const app=launch(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port","3100"],env,root);
    await ready(app,origin+"/login","Production build");
    console.log("Open "+origin+"/login and create a disposable account. AI responses are fixtures. Press Enter to stop and discard this rehearsal.");
    process.stdin.resume();process.stdin.once("data",endSession);await stopped;process.stdin.pause();
  }
} finally {
  if(proxy)proxy.close();
  for(const child of children.reverse()) if(child.pid && child.exitCode===null && child.signalCode===null) {
    const finished=once(child,"exit");child.kill();await finished;
  }
  if(db)await db.end();
  if(started)await pg.stop();
  if(path.dirname(databaseDir)===os.tmpdir() && path.basename(databaseDir).startsWith("nw-demo-db-"))
    await fs.rm(databaseDir,{recursive:true,force:true,maxRetries:15,retryDelay:300});
}
