const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
let handler,calls=[],owner=true,staff=true;
const id='12345678-1234-1234-1234-123456789abc', origin='https://pinal.boostpathways.org';
const urlRoot='https://mock.supabase.co', response=x=>Response.json(x);
const ctx={Deno:{env:{get:k=>k==='SUPABASE_URL'?urlRoot:'service'},serve:h=>handler=h},Response,Request,Blob,URLSearchParams,TextEncoder,crypto:globalThis.crypto,Uint8Array,AbortSignal,Date,fetch:async(url,opts)=>{
 const p=new URL(url);calls.push({path:p.pathname,method:opts.method||'GET',body:opts.body?JSON.parse(opts.body):null});
 if(p.pathname==='/auth/v1/user')return owner?response({id,email:'example@example.invalid',email_confirmed_at:'2026-01-01'}):new Response('',{status:401});
 if(p.pathname.endsWith('/boost_staff_sessions'))return response(staff?[{email_normalized:'coach@example.invalid'}]:[]);
 if(p.pathname.endsWith('/boost_staff_access'))return response([{email:'coach@example.invalid'}]);
 if(p.pathname.endsWith('/pinal_boost_journeys'))return response([{id,participant_email:'example@example.invalid'}]);
 if(p.pathname.endsWith('/rpc/pinal_workshop_assign'))return new Response(null,{status:204});
 if(p.pathname.endsWith('/rpc/pinal_workshop_progress'))return response({id,section_mask:1});
 if(p.pathname.endsWith('/pinal_workshop_assignments'))return response([{id,workshop:'resume',section_mask:0}]);
 throw Error(url)
}};
vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(fs.readFileSync('supabase/functions/boost-pinal-workshop-assignments/index.ts','utf8')),ctx);
const post=(body,extra={})=>handler(new Request(urlRoot+'/functions/v1/boost-pinal-workshop-assignments',{method:'POST',headers:{origin,'Content-Type':'application/json',authorization:'Bearer '+('a'.repeat(50)),...extra},body:JSON.stringify(body)}));
(async()=>{
 let r=await post({action:'staff_list',journey_id:id});assert.equal(r.status,401);assert.equal(calls.length,0);
 r=await post({action:'staff_board'});assert.equal(r.status,401);assert.equal(calls.length,0);
 r=await post({action:'staff_board',cursor:'bad'},{'x-boost-staff-token':'a'.repeat(64)});assert.equal(r.status,400);assert(!calls.some(c=>c.path.endsWith('/pinal_workshop_assignments')));calls=[];
 r=await post({action:'staff_board',cursor:id},{'x-boost-staff-token':'a'.repeat(64)});assert.equal(r.status,200);assert.equal((await r.json()).assignments.length,1);assert(calls.some(c=>c.path.endsWith('/pinal_workshop_assignments')));calls=[];
 r=await post({action:'staff_assign',journey_id:id,workshops:['resume','interviews']},{'x-boost-staff-token':'a'.repeat(64)});assert.equal(r.status,200);assert(calls.some(c=>c.path.endsWith('/rpc/pinal_workshop_assign')));calls=[];
 staff=false;r=await post({action:'staff_remove',journey_id:id,workshop:'resume'},{'x-boost-staff-token':'a'.repeat(64)});assert.equal(r.status,401);assert.equal(calls.length,1);calls=[];
 r=await post({action:'participant_list'},{origin:'https://bad.example'});assert.equal(r.status,403);assert.equal(calls.length,0);
 r=await post({action:'participant_list'});assert.equal(r.status,200);assert.equal((await r.json()).assignments.length,1);
 calls=[];r=await post({action:'participant_progress',assignment_id:id,mask:1,complete:false,pulse:false});assert.equal(r.status,200);assert.equal(calls.at(-1).body.p_user,id);assert.equal(calls.at(-1).body.p_email,'example@example.invalid');
 owner=false;r=await post({action:'participant_progress',assignment_id:id,mask:1,complete:false,pulse:false});assert.equal(r.status,401);console.log('PASS: staff authorization, scope/origin, assign, participant identity, progress and denied calls.');
})().catch(e=>{console.error(e);process.exit(1)})
