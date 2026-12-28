const root=Deno.env.get("SUPABASE_URL")!, service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const origin="https://pinal.boostpathways.org";
const headers={apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const slugs=new Set(["resume","interviews","soft-skills"]);
const fields="id,workshop,assigned_at,due_date,section_mask,started_at,last_activity_at,completed_at,active_seconds";
const respond=(data:unknown,status=200)=>new Response(status===204?null:JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-boost-staff-token, x-client-info","Vary":"Origin","X-Content-Type-Options":"nosniff"}});
async function db(path:string,method="GET",body?:unknown){const r=await fetch(root+"/rest/v1/"+path,{method,headers:{...headers,Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("Database request failed");return r.status===204?null:await r.json()}
const query=(table:string,params:Record<string,string>)=>table+"?"+new URLSearchParams(params);
async function staff(req:Request){
 const token=req.headers.get("x-boost-staff-token")||"";if(!/^[a-f0-9]{64}$/.test(token))return null;
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");
 const sessions=await db(query("boost_staff_sessions",{select:"email_normalized",token_hash:"eq."+digest,revoked_at:"is.null",expires_at:"gt."+new Date().toISOString(),limit:"2"}));
 if(sessions.length!==1)return null;
 const email=sessions[0].email_normalized;if(typeof email!=="string")return null;
 const rows=await db(query("boost_staff_access",{select:"email",email:"ilike."+email,can_pinal:"eq.true",active:"eq.true",limit:"10"}));
 return rows.find((x:any)=>String(x.email).toLowerCase()===email.toLowerCase())?.email||null;
}
async function participant(req:Request){
 const authorization=req.headers.get("authorization")||"";if(!/^Bearer [A-Za-z0-9_.-]{20,8000}$/.test(authorization))return null;
 const r=await fetch(root+"/auth/v1/user",{headers:{apikey:service,Authorization:authorization},signal:AbortSignal.timeout(10000)});
 if(!r.ok)return null;const u=await r.json();return uuid(u.id)&&typeof u.email==="string"&&u.email_confirmed_at?u:null;
}
async function read(req:Request){const reader=req.body?.getReader();if(!reader)throw Error();let length=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>8192){await reader.cancel();throw Error()}chunks.push(value)}}finally{reader.releaseLock()}return JSON.parse(await new Blob(chunks).text())}
const list=(journey:string)=>db(query("pinal_workshop_assignments",{select:fields,journey_id:"eq."+journey,cancelled_at:"is.null",order:"assigned_at.asc"}));
Deno.serve(async req=>{
 if(req.headers.get("origin")!==origin)return respond({error:"Origin not authorized"},403);
 if(req.method==="OPTIONS")return respond(null,204);
 if(req.method!=="POST"||!/^application\/json(?:;|$)/i.test(req.headers.get("content-type")||""))return respond({error:"JSON POST required"},405);
 let b:any;try{b=await read(req)}catch{return respond({error:"Invalid request"},400)}
 if(!b||typeof b!=="object"||Array.isArray(b))return respond({error:"Invalid request"},400);
 try{
  // One staff-authorized page for the entire Pinal dashboard: no per-card fetches.
  if(b.action==="staff_board"){
   if(!await staff(req))return respond({error:"Sign in to authorized Pinal Coach View."},401);
   const cursor=b.cursor??null;
   if(cursor!==null&&!uuid(cursor))return respond({error:"Invalid assignment cursor"},400);
   const params:Record<string,string>={select:"journey_id,"+fields,cancelled_at:"is.null",order:"id.asc",limit:"200"};
   if(cursor)params.id="gt."+cursor;
   const rows=await db(query("pinal_workshop_assignments",params));
   if(!Array.isArray(rows))throw Error("Invalid assignment response");
   return respond({assignments:rows,next_cursor:rows.length===200?rows[rows.length-1].id:null});
  }
  if(["staff_list","staff_assign","staff_remove"].includes(b.action)){
   const actor=await staff(req);if(!actor)return respond({error:"Sign in to authorized Pinal Coach View."},401);
   if(!uuid(b.journey_id))return respond({error:"Invalid participant"},400);
   const journeys=await db(query("pinal_boost_journeys",{select:"id",id:"eq."+b.journey_id,limit:"1"}));
   if(journeys.length!==1)return respond({error:"Participant not found in Pinal."},404);
   if(b.action==="staff_assign"){
    const w=b.workshops,due=b.due_date||null;
    if(!Array.isArray(w)||w.length<1||w.length>3||w.some(x=>!slugs.has(x))||due!==null&&(typeof due!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due))))return respond({error:"Select a valid workshop and due date."},400);
    await db("rpc/pinal_workshop_assign","POST",{p_journey:b.journey_id,p_slugs:w,p_due:due,p_actor:actor});
   }
   if(b.action==="staff_remove"){
    if(!slugs.has(b.workshop))return respond({error:"Invalid workshop"},400);
    await db(query("pinal_workshop_assignments",{journey_id:"eq."+b.journey_id,workshop:"eq."+b.workshop,cancelled_at:"is.null"}),"PATCH",{cancelled_at:new Date().toISOString()});
   }
   return respond({assignments:await list(b.journey_id)});
  }
  const user=await participant(req);if(!user)return respond({error:"Sign in to your Pinal BOOST account."},401);
  if(b.action==="participant_list"){
   const j=await db(query("pinal_boost_journeys",{select:"id,participant_email",user_id:"eq."+user.id,order:"updated_at.desc",limit:"1"}));
   if(j.length!==1||String(j[0].participant_email).toLowerCase()!==user.email.toLowerCase())return respond({assignments:[]});
   return respond({assignments:await list(j[0].id)});
  }
  if(b.action==="participant_progress"){
   if(!uuid(b.assignment_id)||!Number.isInteger(b.mask)||b.mask<0||b.mask>255||typeof b.complete!=="boolean"||typeof b.pulse!=="boolean")return respond({error:"Invalid progress"},400);
   const row=await db("rpc/pinal_workshop_progress","POST",{p_assignment:b.assignment_id,p_user:user.id,p_email:user.email,p_mask:b.mask,p_complete:b.complete,p_pulse:b.pulse});
   return row?respond({assignment:row}):respond({error:"Assignment is no longer available."},404);
  }
  return respond({error:"Invalid action"},400);
 }catch{return respond({error:"Workshop assignment service temporarily unavailable."},503)}
});
