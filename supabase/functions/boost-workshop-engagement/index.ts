// Separate Pinal workshop engagement edge API. No participant or TalentSync writes.
const URL_ROOT=Deno.env.get("SUPABASE_URL")!;
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WORKSHOP_ORIGIN="https://workshops.boostpathways.org";
const STAFF_ORIGINS=new Set(["https://pinal.boostpathways.org"]);
const CATALOG=new Set(["job","career","apply","skills","money","discover","ai","resume","interviews"]);
const enc=new TextEncoder();
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const hash=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const hex=(a:Uint8Array)=>Array.from(a,b=>b.toString(16).padStart(2,"0")).join("");
const sha=async(s:string)=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))));
const dbHeaders={"apikey":SERVICE,"Authorization":"Bearer "+SERVICE,"Content-Type":"application/json","Accept":"application/json"};
function respond(body:unknown,status=200,origin=""){const h:Record<string,string>={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};if(STAFF_ORIGINS.has(origin)){h["Access-Control-Allow-Origin"]=origin;h["Access-Control-Allow-Methods"]="POST, OPTIONS";h["Access-Control-Allow-Headers"]="content-type, x-boost-staff-token, apikey, authorization";}return new Response(status===204?null:JSON.stringify(body),{status,headers:h})}
async function readBody(req:Request){const reader=req.body?.getReader();if(!reader)throw Error("missing body");let len=0;const chunks:Uint8Array[]=[];try{for(;;){const {done,value}=await reader.read();if(done)break;len+=value.byteLength;if(len>8192){await reader.cancel();throw Error("too large")}chunks.push(value)}}finally{reader.releaseLock()}const buf=new Uint8Array(len);let offset=0;for(const c of chunks){buf.set(c,offset);offset+=c.length}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buf))}
async function rpc(name:string,args:Record<string,unknown>){const r=await fetch(URL_ROOT+"/rest/v1/rpc/"+name,{method:"POST",headers:dbHeaders,body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error("database request failed");return await r.json()}
async function select(table:string,params:Record<string,string>){const r=await fetch(URL_ROOT+"/rest/v1/"+table+"?"+new URLSearchParams(params),{headers:dbHeaders,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("authorization lookup failed");return await r.json()}
async function authorizeStaff(token:string){if(!hash(token))return false;const now=new Date().toISOString(),tokenHash=await sha(token);const sessions=await select("boost_staff_sessions",{select:"email_normalized,expires_at,revoked_at",token_hash:"eq."+tokenHash,revoked_at:"is.null",expires_at:"gt."+now,limit:"2"});if(!Array.isArray(sessions)||sessions.length!==1)return false;const email=sessions[0].email_normalized;if(typeof email!=="string")return false;const rows=await select("boost_staff_access",{select:"email,can_pinal,active",email:"ilike."+email,can_pinal:"eq.true",active:"eq.true",limit:"10"});return Array.isArray(rows)&&rows.some((r:any)=>r.can_pinal===true&&r.active===true&&String(r.email).toLowerCase()===email.toLowerCase())}
async function verifyProof(p:any,name:string,email:string){if(!p||!uuid(p.nonce)||!Number.isSafeInteger(p.ts)||Math.abs(Date.now()-p.ts)>120000||!hash(p.digest)||typeof p.sig!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(p.sig))return false;const digest=await sha(JSON.stringify([name,email,"pinal","pinal-workshops-v1"]));if(digest!==p.digest)return false;const r=await fetch(WORKSHOP_ORIGIN+"/api/workshop-access/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({proof:p}),signal:AbortSignal.timeout(10000)});return r.ok&&(await r.json()).valid===true}
Deno.serve(async req=>{
 const origin=req.headers.get("origin")||"";
 if(req.method==="OPTIONS")return respond(null,STAFF_ORIGINS.has(origin)?204:403,origin);
 if(req.method!=="POST")return respond({error:"Method not allowed"},405,origin);
 if(!/^application\/json(?:;|$)/i.test(req.headers.get("content-type")||""))return respond({error:"JSON required"},415,origin);
 let b:any;try{b=await readBody(req)}catch{return respond({error:"Invalid request"},400,origin)}
 if(!b||typeof b!=="object"||Array.isArray(b))return respond({error:"Invalid request"},400,origin);
 try{
  if(b.action==="status"){return respond({enabled:!!(URL_ROOT&&SERVICE)},200,origin)}
  if(b.action==="board"||b.action==="history"){
   if(!STAFF_ORIGINS.has(origin))return respond({error:"Pinal staff access required"},403,origin);
   if(!await authorizeStaff(req.headers.get("x-boost-staff-token")||""))return respond({error:"Pinal staff session expired or not authorized"},401,origin);
   if(b.action==="board"){const days=Number(b.days),offset=Number(b.offset||0),search=typeof b.search==="string"?b.search.trim().slice(0,254):"";if(![0,7,30,90].includes(days)||!Number.isSafeInteger(offset)||offset<0||offset>100000)return respond({error:"Invalid filters"},400,origin);const data=await rpc("boost_workshop_board",{p_days:days,p_search:search,p_offset:offset});return respond(data,200,origin)}
   if(!uuid(b.visitor_id))return respond({error:"Invalid visitor"},400,origin);
   const data=await rpc("boost_workshop_history",{p_visitor:b.visitor_id});return data?respond(data,200,origin):respond({error:"Visitor not found"},404,origin);
  }
  if(b.action==="register"){
   const name=typeof b.name==="string"?b.name.trim():"",email=typeof b.email==="string"?b.email.trim().toLowerCase():"";
   if(!name||name.length>100||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||b.area!=="pinal"||b.consent!==true||b.privacy_version!=="pinal-workshops-v1")return respond({error:"Invalid registration"},400);
   if(!await verifyProof(b.proof,name,email))return respond({error:"Visitor verification required"},403);
   const token=hex(crypto.getRandomValues(new Uint8Array(32)));
   const result=await rpc("boost_workshop_register",{p_name:name,p_email:email,p_hash:await sha(token),p_nonce:b.proof.nonce});
   return respond({session:token,expires_at:result.expires_at});
  }
  if(["open","pulse","revoke"].includes(b.action)){
   if(!hash(b.session))return respond({error:"Visitor session required"},401);
   if(b.action!=="revoke"&&!uuid(b.visit_id))return respond({error:"Invalid visit"},400);
   if(b.action==="open"&&!CATALOG.has(b.workshop))return respond({error:"Invalid workshop"},400);
   if(b.action==="pulse"&&(!Number.isInteger(b.seconds)||b.seconds<1||b.seconds>20))return respond({error:"Invalid active time"},400);
   const result=await rpc("boost_workshop_event",{p_hash:await sha(b.session),p_action:b.action,p_visit:b.action==="revoke"?null:b.visit_id,p_workshop:b.action==="open"?b.workshop:null,p_seconds:b.action==="pulse"?b.seconds:null});
   return respond(result,result.expired?401:result.error?400:200);
  }
  return respond({error:"Invalid action"},400,origin);
 }catch{return respond({error:"Workshop engagement is temporarily unavailable."},503,origin)}
});
