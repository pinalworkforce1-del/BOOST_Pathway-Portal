(function(){
  "use strict";
  const cfg=window.BOOST_CONFIG||{};
  const REGION=cfg.region||"Pinal County";
  const MAP_KEY="boostPathwaysV29";
  const MAP_OLD_KEY="boostPathwaysV28";
  const COMPLETED_KEY="boostPortalCompleted_v2";
  const PATH_KEY="boostPortalPathway_v2";
  const JOURNEY_KEY="pinal_boost_journey_v1";
  const JOURNEY_ID_KEY="boost_pinal_cloud_journey_id";
  const TOKEN_KEY="boost_pinal_cloud_access_token";
  const DEVICE_KEY="boost_pinal_device_only_mode";
  const WATCHED=new Set([MAP_KEY,MAP_OLD_KEY,COMPLETED_KEY,PATH_KEY,JOURNEY_KEY]);
  const originalSetItem=Storage.prototype.setItem;
  let client=null,saveTimer=null,saving=false,pending=false;
  // The first authenticated cloud read must finish before any background journey save.
  let cloudReady=false,cloudBaseline=null,cloudRevision=null;
  let saveQueue=Promise.resolve(false), bootstrapPromise=Promise.resolve(false);

  function configured(){
    return !!(cfg.cloudEnabled&&cfg.supabaseUrl&&cfg.supabaseAnonKey&&window.supabase&&window.supabase.createClient);
  }
  function getClient(){
    if(!configured())return null;
    if(!client)client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    return client;
  }
  function parse(key,fallback){
    try{return JSON.parse(localStorage.getItem(key)||fallback)}catch(e){return JSON.parse(fallback)}
  }
  function randomToken(){
    const b=new Uint8Array(32);crypto.getRandomValues(b);
    return Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
  }
  function credentials(){
    let id=localStorage.getItem(JOURNEY_ID_KEY),token=localStorage.getItem(TOKEN_KEY);
    if(!id){id=crypto.randomUUID();originalSetItem.call(localStorage,JOURNEY_ID_KEY,id)}
    if(!token){token=randomToken();originalSetItem.call(localStorage,TOKEN_KEY,token)}
    return {id,token};
  }
  function readJourney(){
    try{return JSON.parse(localStorage.getItem(JOURNEY_KEY)||"{}")||{}}catch(e){return{}}
  }
  function hasLocalProgress(){
    const map=parse(MAP_KEY,localStorage.getItem(MAP_OLD_KEY)||"{}");
    const completed=parse(COMPLETED_KEY,"[]");
    const journey=readJourney();
    return !!(Object.keys(map.complete||{}).length||completed.length||Object.keys(journey.modules||{}).length||Object.keys(journey.progress||{}).length);
  }
  function mergeJourney(base,overlay){
    base=base&&typeof base==="object"?base:{};overlay=overlay&&typeof overlay==="object"?overlay:{};
    return Object.assign({},base,overlay,{
      participant:Object.assign({},base.participant||{},overlay.participant||{}),
      portal:Object.assign({},base.portal||{},overlay.portal||{}),
      progress:Object.assign({},base.progress||{},overlay.progress||{}),
      modules:Object.assign({},base.modules||{},overlay.modules||{})
    });
  }
  function snapshot(name,email){
    const existing=readJourney();
    const participant=Object.assign({},existing.participant||{});
    if(name)participant.name=name;
    if(email)participant.email=String(email).toLowerCase();
    return mergeJourney(existing,{
      schema_version:2,
      region:REGION,
      participant,
      portal:{
        map:parse(MAP_KEY,localStorage.getItem(MAP_OLD_KEY)||"{}"),
        completed:parse(COMPLETED_KEY,"[]"),
        pathway:localStorage.getItem(PATH_KEY)||existing.portal?.pathway||existing.selectedPathway||""
      },
      updated_at:new Date().toISOString()
    });
  }
  // Canonical JSON guards against key ordering differences introduced by Postgres jsonb.
  function stable(v){
    return JSON.stringify((function sorted(value){
      if(Array.isArray(value))return value.map(sorted);
      if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])]));
      return value;
    })(v));
  }
  function retainBrowserCopy(label){
    try{
      if(!hasLocalProgress())return;
      const backupKey='boost_pinal_browser_recovery_'+Date.now();
      originalSetItem.call(localStorage,backupKey,JSON.stringify({saved_at:new Date().toISOString(),reason:label,journey:readJourney(),map:parse(MAP_KEY,'{}'),completed:parse(COMPLETED_KEY,'[]'),pathway:localStorage.getItem(PATH_KEY)||''}));
      window.dispatchEvent(new CustomEvent('boost-cloud-status',{detail:{state:'browser-copy-retained',region:REGION}}));
    }catch(err){console.warn('Could not retain a browser-only recovery copy',err)}
  }
  function restore(journey){
    if(!journey||typeof journey!=='object')return false;
    // Cloud is authoritative on sign-in. Never overlay an older browser journey.
    if(stable(readJourney())!==stable(journey))retainBrowserCopy('cloud-authoritative-restore');
    originalSetItem.call(localStorage,JOURNEY_KEY,JSON.stringify(journey));
    const p=journey.portal||{};
    if(p.map)originalSetItem.call(localStorage,MAP_KEY,JSON.stringify(p.map));
    if(Array.isArray(p.completed))originalSetItem.call(localStorage,COMPLETED_KEY,JSON.stringify(p.completed));
    if(p.pathway)originalSetItem.call(localStorage,PATH_KEY,p.pathway);
    return true;
  }
  async function saveOnce(){
    const c=getClient();if(!c||!cloudReady)return false;
    const session=(await c.auth.getSession()).data.session;
    if(!session||!session.user)return false;
    const current=await loadVersioned();
    if(current===undefined)return false;
    if(stable(current.journey)!==cloudBaseline||current.revision!==cloudRevision){
      retainBrowserCopy('newer-cloud-version-detected');cloudReady=false;
      window.dispatchEvent(new CustomEvent('boost-cloud-error',{detail:{kind:'conflict',message:'Your BOOST journey changed in another session. This browser will not overwrite it.'}}));
      return false;
    }
    const meta=session.user.user_metadata||{};
    const name=[meta.first_name,meta.last_name].filter(Boolean).join(" ")||meta.full_name||readJourney().participant?.name||"";
    const payload=snapshot(name,session.user.email||readJourney().participant?.email||"");
    originalSetItem.call(localStorage,JOURNEY_KEY,JSON.stringify(payload));
    const result=await c.rpc('boost_pinal_save_if_revision',{p_journey:payload,p_revision:cloudRevision});
    if(result.error||!result.data?.saved){
      retainBrowserCopy('versioned-cloud-save-rejected');cloudReady=false;
      window.dispatchEvent(new CustomEvent('boost-cloud-error',{detail:{kind:'conflict',message:'Newer cloud progress or a verification issue prevented this save. Your device copy has been retained.'}}));
      console.warn('Pinal BOOST cloud save rejected',result.error?.message||result.data?.reason);return false;
    }
    const serverJourney=result.data.journey||payload;
    cloudRevision=result.data.revision;cloudBaseline=stable(serverJourney);
    if(stable(serverJourney)!==stable(payload))restore(serverJourney);
    window.dispatchEvent(new CustomEvent("boost-cloud-status",{detail:{state:"saved",region:REGION}}));
    return true;
  }
  // Targeted industry completion write: rebase only this module onto the latest
  // server journey, rather than overwriting newer work from another tab.
  async function saveIndustryCompletion(moduleId,evidence){
    if(!/^industry-(healthcare|trades|manufacturing|it|cdl)$/.test(moduleId)||!evidence?.completed)return false;
    const c=getClient();if(!c)return false;
    const session=(await c.auth.getSession()).data.session;
    if(!session?.user)return false;
    const operation=async()=>{
      for(let attempt=0;attempt<2;attempt++){
        const current=await loadVersioned();
        if(!current||!Object.prototype.hasOwnProperty.call(current,'revision'))return false;
        const remote=current.journey&&typeof current.journey==='object'?current.journey:{};
        const existing=remote.modules?.[moduleId];
        if(existing?.completedAt&&existing?.source==='industry_challenge_verified_handoff'&&existing?.completedAt===evidence.completedAt){
          cloudRevision=current.revision;cloudBaseline=stable(remote);cloudReady=true;
          return true;
        }
        const payload=mergeJourney(remote,{
          schema_version:2,region:REGION,
          modules:{[moduleId]:{...evidence,module:moduleId,completedAt:evidence.completedAt||new Date().toISOString()}},
          progress:{[moduleId]:'complete'},
          updated_at:new Date().toISOString()
        });
        const response=await c.rpc('boost_pinal_save_if_revision',{p_journey:payload,p_revision:current.revision});
        if(response.error){console.warn('Industry cloud save RPC failed',response.error.message);return false;}
        if(response.data?.saved){
          const server=response.data.journey||payload;
          cloudRevision=response.data.revision;cloudBaseline=stable(server);cloudReady=true;
          // Preserve all unsynced browser data in a recovery copy before adopting cloud state.
          if(stable(readJourney())!==stable(server))retainBrowserCopy('industry-cloud-rebase');
          restore(server);
          window.dispatchEvent(new CustomEvent('boost-cloud-status',{detail:{state:'saved',region:REGION}}));
          return true;
        }
      }
      return false;
    };
    const next=saveQueue.then(operation,operation);
    saveQueue=next.catch(()=>false);
    return next;
  }
  // Save Rapid handoffs as targeted changes to the latest authenticated journey.
  // This avoids losing a return receipt when another tab has moved the cloud
  // revision since the homepage's initial read.
  function saveRapidEvidence(moduleId,evidence,authenticatedClient){
    if(!['jobsearch','jobsearchDraft','skillmobility'].includes(moduleId)||!evidence||typeof evidence!=='object')return Promise.resolve(false);
    if(moduleId==='skillmobility'&&(!evidence.completedAt||!evidence.direction))return Promise.resolve(false);
    if(moduleId==='jobsearch'&&(!evidence.completedAt||![1,2,3,4].every(n=>evidence.phases?.[n]===true)))return Promise.resolve(false);
    if(moduleId==='jobsearchDraft'&&(!evidence.updatedAt||!evidence.state||!evidence.state.values||!evidence.state.lists))return Promise.resolve(false);
    const c=authenticatedClient||getClient();
    if(!c)return Promise.resolve(false);
    const operation=async()=>{
      const session=(await c.auth.getSession()).data?.session;
      if(!session?.user?.email)return false;
      for(let attempt=0;attempt<3;attempt++){
        const loaded=await c.rpc('boost_pinal_load_versioned');
        if(loaded.error||!loaded.data){console.warn('Rapid evidence load failed',loaded.error?.message);return false;}
        const current=loaded.data;
        if(!Object.prototype.hasOwnProperty.call(current,'revision'))return false;
        const remote=current.journey&&typeof current.journey==='object'?current.journey:{};
        const previous=remote.modules?.[moduleId];
        const same=moduleId==='jobsearch'
          ?previous?.completedAt===evidence.completedAt&&remote.progress?.jobsearch==='complete'
          :moduleId==='skillmobility'
          ?previous?.completedAt===evidence.completedAt&&remote.progress?.skillmobility==='complete'
          :previous?.updatedAt===evidence.updatedAt;
        const newer=moduleId==='jobsearchDraft'&&previous?.updatedAt&&String(previous.updatedAt)>String(evidence.updatedAt);
        if(same||newer){
          cloudRevision=current.revision;cloudBaseline=stable(current.journey);cloudReady=true;
          if(current.journey)restore(current.journey);
          return true;
        }
        const base=mergeJourney({schema_version:2,region:REGION,participant:{email:session.user.email.toLowerCase()}},remote);
        const payload=mergeJourney(base,{
          modules:{[moduleId]:evidence},
          ...(['jobsearch','skillmobility'].includes(moduleId)?{progress:{[moduleId]:'complete'}}:{}),
          updated_at:new Date().toISOString()
        });
        const result=await c.rpc('boost_pinal_save_if_revision',{p_journey:payload,p_revision:current.revision});
        if(result.error){console.warn('Rapid evidence RPC failed',result.error.message);return false;}
        if(result.data?.saved){
          const saved=result.data.journey||payload;
          const verified=moduleId==='jobsearch'
            ?saved.modules?.jobsearch?.completedAt===evidence.completedAt&&saved.progress?.jobsearch==='complete'
            :moduleId==='skillmobility'
            ?saved.modules?.skillmobility?.completedAt===evidence.completedAt&&saved.progress?.skillmobility==='complete'
            :saved.modules?.jobsearchDraft?.updatedAt===evidence.updatedAt;
          if(!verified)return false;
          cloudRevision=result.data.revision;cloudBaseline=stable(saved);cloudReady=true;
          if(stable(readJourney())!==stable(saved))retainBrowserCopy('rapid-evidence-cloud-rebase');
          restore(saved);
          window.dispatchEvent(new CustomEvent('boost-cloud-status',{detail:{state:'saved',region:REGION,moduleId}}));
          return true;
        }
        if(result.data?.reason!=='revision_changed'){
          console.warn('Rapid evidence save rejected',result.data?.reason||'unknown reason');
          return false;
        }
      }
      return false;
    };
    const next=saveQueue.then(operation,operation);
    saveQueue=next.catch(()=>false);
    return next;
  }
  // Serialize explicit module saves and automatic storage saves in the same tab.
  // Otherwise two callers can race using the same revision token.
  function saveNow(){
    const next=saveQueue.then(()=>saveOnce(),()=>saveOnce());
    saveQueue=next.catch(()=>false);
    return next;
  }
  function queueSave(){
    if(!configured()||!cloudReady)return;
    pending=true;clearTimeout(saveTimer);
    saveTimer=setTimeout(async function(){
      if(saving)return;saving=true;
      try{while(pending){pending=false;await saveNow()}}finally{saving=false}
    },450);
  }
  async function loadVersioned(){
    const c=getClient();if(!c)return undefined;
    const result=await c.rpc('boost_pinal_load_versioned');
    if(result.error||!result.data){
      console.warn('Pinal BOOST revision load failed',result.error?.message||'No versioned response');
      window.dispatchEvent(new CustomEvent('boost-cloud-error',{detail:{kind:'load',message:'Could not verify cloud journey revision; saving is paused.'}}));
      return undefined;
    }
    return result.data;
  }
  async function loadMine(){
    const current=await loadVersioned();
    return current===undefined?undefined:current.journey;
  }
  Storage.prototype.setItem=function(key,value){
    originalSetItem.call(this,key,value);
    if(this===localStorage&&WATCHED.has(key))queueSave();
  };

  function addStyles(){
    if(document.getElementById("boost-pinal-auth-style"))return;
    const s=document.createElement("style");s.id="boost-pinal-auth-style";
    s.textContent=".boostAuthGate{position:fixed;inset:0;z-index:2147483640;background:rgba(4,17,28,.88);backdrop-filter:blur(7px);display:flex;align-items:center;justify-content:center;padding:18px}.boostAuthCard{width:min(540px,96vw);background:#fff;border-radius:22px;box-shadow:0 30px 90px rgba(0,0,0,.45);overflow:hidden}.boostAuthHead{padding:20px 22px;background:linear-gradient(90deg,#102d49,#1f587f);color:#fff;border-bottom:3px solid #e4a72b}.boostAuthHead h2{margin:0;font-size:25px}.boostAuthHead p{margin:7px 0 0;color:#d9e8f2;line-height:1.4}.boostAuthBody{padding:20px 22px}.boostAuthBody label{display:block;font-weight:800;color:#17324d;margin:11px 0 5px}.boostAuthBody input{width:100%;padding:12px 13px;border:1px solid #bdccd5;border-radius:11px;font:inherit}.boostAuthRow{display:grid;grid-template-columns:1fr 1fr;gap:10px}.boostAuthBtn{width:100%;border:0;border-radius:12px;padding:12px 14px;margin-top:14px;background:#0d2741;color:#fff;font-weight:900;font-size:15px;cursor:pointer}.boostAuthBtn.secondary{background:#eef4f7;color:#17324d;border:1px solid #c4d3db}.boostAuthBtn:disabled{opacity:.55;cursor:wait}.boostAuthNote{margin-top:12px;padding:10px 12px;border-radius:10px;background:#f2f7fa;color:#526975;font-size:13px;line-height:1.45}.boostAuthStatus{margin-top:10px;font-size:13px;font-weight:800;color:#2f6b50}.boostAuthCode{display:none}.boostAuthCode.show{display:block}@media(max-width:600px){.boostAuthRow{grid-template-columns:1fr}}";
    document.head.appendChild(s);
  }
  async function showGate(){
    // The authenticated homepage has its own pathway-first sign-in UI.
    // Do not overlay a second login form on top of that workflow.
    if(document.getElementById('b2load'))return;
    if(!configured()||sessionStorage.getItem(DEVICE_KEY)==="1")return;
    const c=getClient();
    const session=(await c.auth.getSession()).data.session;
    if(session&&session.user)return;
    addStyles();
    const gate=document.createElement("div");gate.className="boostAuthGate";
    gate.innerHTML='<div class="boostAuthCard"><div class="boostAuthHead"><h2>Welcome to Pinal BOOST</h2><p>Sign in once so your BOOST journey and pathway progress can follow you across devices.</p></div><div class="boostAuthBody"><div class="boostAuthRow"><div><label for="boostFirst">First name</label><input id="boostFirst" autocomplete="given-name"></div><div><label for="boostLast">Last name</label><input id="boostLast" autocomplete="family-name"></div></div><label for="boostEmail">Email</label><input id="boostEmail" type="email" autocomplete="email" placeholder="you@example.com"><button class="boostAuthBtn" id="boostSend">Send My Sign-In Email</button><div class="boostAuthCode" id="boostCodeWrap"><label for="boostCode">Sign-in code</label><input id="boostCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="Enter code"><button class="boostAuthBtn" id="boostVerify">Verify Code & Start</button></div><div class="boostAuthStatus" id="boostAuthStatus"></div><div class="boostAuthNote">Use the secure link in the email to return here. If the button does not open, come back to this screen and enter the full code shown in the email.</div><button class="boostAuthBtn secondary" id="boostDevice">Continue on this device for now</button></div></div>';
    document.body.appendChild(gate);
    const first=gate.querySelector("#boostFirst"),last=gate.querySelector("#boostLast"),email=gate.querySelector("#boostEmail"),send=gate.querySelector("#boostSend"),wrap=gate.querySelector("#boostCodeWrap"),code=gate.querySelector("#boostCode"),verify=gate.querySelector("#boostVerify"),status=gate.querySelector("#boostAuthStatus");
    send.onclick=async function(){
      const fn=first.value.trim(),ln=last.value.trim(),em=email.value.trim();
      if(!fn||!ln||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){status.textContent="Enter your first name, last name, and a valid email address.";return}
      send.disabled=true;status.textContent="Sending your secure BOOST sign-in email…";
      const redirect=new URL(location.href);redirect.hash="";
      const result=await c.auth.signInWithOtp({email:em,options:{emailRedirectTo:redirect.toString(),data:{first_name:fn,last_name:ln,full_name:(fn+" "+ln).trim(),boost_region:REGION}}});
      send.disabled=false;
      if(result.error){status.textContent="We could not send the sign-in email. "+result.error.message;window.dispatchEvent(new CustomEvent("boost-auth-event",{detail:{type:"auth_email_failed",message:result.error.message}}));return}
      originalSetItem.call(localStorage,"boost_pinal_pending_name",(fn+" "+ln).trim());
      window.dispatchEvent(new CustomEvent("boost-auth-event",{detail:{type:"auth_email_sent"}}));wrap.classList.add("show");status.textContent="Email sent. Check your inbox to continue.";
    };
    verify.onclick=async function(){
      const em=email.value.trim(),token=code.value.trim();
      if(!/^\d{6,8}$/.test(token)){status.textContent="Enter the full sign-in code from your email.";return}
      verify.disabled=true;status.textContent="Verifying…";
      const result=await c.auth.verifyOtp({email:em,token:token,type:"email"});verify.disabled=false;
      if(result.error){status.textContent="That code could not be verified. "+result.error.message;window.dispatchEvent(new CustomEvent("boost-auth-event",{detail:{type:"auth_code_failed",message:result.error.message}}));return}
      window.dispatchEvent(new CustomEvent('boost-auth-event',{detail:{type:'auth_code_verified'}}));
      const versioned=await loadVersioned();
      if(versioned===undefined){status.textContent='Verified, but we could not load your saved journey. Please reload to retry.';return}
      const remote=versioned.journey;cloudRevision=versioned.revision;
      if(remote){restore(remote);cloudBaseline=stable(remote);cloudReady=true;}
      else if(hasLocalProgress()){
        retainBrowserCopy('browser-only-work-before-first-cloud-save');
        status.textContent='Verified. Browser-only progress needs review before its first cloud save; your work has been retained on this device.';return;
      }else{cloudBaseline=stable(null);cloudReady=true;}
      gate.remove();location.reload();
    };
    gate.querySelector("#boostDevice").onclick=function(){sessionStorage.setItem(DEVICE_KEY,"1");gate.remove()};
  }
  async function bootstrap(){
    if(!configured())return;
    const c=getClient();
    const session=(await c.auth.getSession()).data.session;
    if(session&&session.user){
      const versioned=await loadVersioned();
      if(versioned!==undefined){
        const remote=versioned.journey;cloudRevision=versioned.revision;
        if(remote){restore(remote);cloudBaseline=stable(remote);cloudReady=true;}
        else if(hasLocalProgress())retainBrowserCopy('unsynced-browser-only-work');
        else{cloudBaseline=stable(null);cloudReady=true;}
      }
      // Never write the journey back to Supabase just because a user signed in.
    }
    if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",showGate);else showGate();
  }
  window.PinalBOOSTCloud={configured:configured,saveIndustryCompletion:saveIndustryCompletion,saveRapidEvidence:saveRapidEvidence,saveNow:saveNow,loadMine:loadMine,getClient:getClient,restore:restore,ready:()=>bootstrapPromise};
  bootstrapPromise=bootstrap();
})();

(function loadPinalAskRosie(){
  try{
    const oldPortal=location.hostname==='pinalworkforce1-del.github.io'&&(/^\/BOOST_Pathway-Portal\/$/.test(location.pathname)||/^\/BOOST_Pathway-Portal\/(?:index|activity)\.html$/i.test(location.pathname));
    const newPortal=location.hostname==='pinal.boostpathways.org'&&(location.pathname==='/'||/^\/(?:index|activity)\.html$/i.test(location.pathname));
    if(!(oldPortal||newPortal))return;
    if(document.querySelector('script[data-pinal-ask-rosie]'))return;
    const context=document.createElement('script');
    context.src='assets/js/pinal-ask-rosie-context-v12.js?v=20260927-industryreview1';
    context.dataset.pinalAskRosieContext='1';
    document.head.appendChild(context);
    const s=document.createElement('script');
    s.src='assets/js/pinal-ask-rosie-v1.js?v=20261211-guest2';
    s.dataset.pinalAskRosie='1';
    s.onerror=()=>console.warn('Ask Rosie could not load.');
    document.head.appendChild(s);
  }catch(e){console.warn('Ask Rosie loader unavailable',e)}
})();

/* boost-telemetry-v1 */
(function(){
  "use strict";
  const AREA="pinal";
  const cfg=window.BOOST_CONFIG||{};
  if(!cfg.supabaseUrl||!cfg.supabaseAnonKey)return;
  const ENDPOINT=cfg.supabaseUrl+"/functions/v1/boost-telemetry";
  const SESSION_KEY="boost_telemetry_session_v1";
  let sid=sessionStorage.getItem(SESSION_KEY);
  if(!sid){sid=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+"-"+Math.random().toString(16).slice(2));sessionStorage.setItem(SESSION_KEY,sid)}
  function moduleFromPage(){
    const f=decodeURIComponent((location.pathname.split("/").pop()||"").toLowerCase());
    if(/module1/.test(f))return"module1";if(/module2/.test(f))return"module2";if(/module3/.test(f))return"module3";if(/module4/.test(f))return"module4";
    if(/skilled.*trade/.test(f))return"skilled_trades";if(/advanced.*manufact/.test(f))return"advanced_manufacturing";if(/healthcare/.test(f))return"healthcare";if(/customer.*service/.test(f))return"customer_service";if(/cdl/.test(f))return"cdl";if(/it[_-]|information/.test(f))return"it";
    return null;
  }
  function journeyId(){
    return localStorage.getItem(AREA==="pinal"?"boost_pinal_cloud_journey_id":"boost_naz_cloud_journey_id")||null;
  }
  async function send(type,detail,moduleId,keepalive){
    try{
      const cloud=AREA==="pinal"?window.PinalBOOSTCloud:window.BOOSTCloud;
      const client=cloud&&cloud.getClient?cloud.getClient():null;
      let token="";
      if(client){try{token=(await client.auth.getSession()).data.session?.access_token||""}catch(_){ }}
      const headers={"Content-Type":"application/json","apikey":cfg.supabaseAnonKey,"Authorization":token?"Bearer "+token:"Bearer "+cfg.supabaseAnonKey};
      await fetch(ENDPOINT,{method:"POST",headers,keepalive:!!keepalive,body:JSON.stringify({area:AREA,event_type:type,module_id:moduleId||moduleFromPage(),journey_id:journeyId(),session_id:sid,page:location.pathname,detail:detail||{}})});
    }catch(_){}
  }
  window.BOOSTTelemetry={track:send};
  send("portal_loaded",{online:navigator.onLine},moduleFromPage());
  const cloud=AREA==="pinal"?window.PinalBOOSTCloud:window.BOOSTCloud;
  if(cloud&&cloud.getClient){cloud.getClient().auth.getSession().then(r=>{if(r.data.session?.user)send("auth_session_detected",{},moduleFromPage())}).catch(()=>{})}
  window.addEventListener("boost-cloud-status",()=>send("save_success",{},moduleFromPage()));
  window.addEventListener("boost-cloud-error",e=>send(e.detail?.kind==="load"?"load_failed":"save_failed",{message:e.detail?.message||""},moduleFromPage()));
  window.addEventListener("boost-auth-event",e=>send(e.detail?.type||"auth_redirect_failed",{message:e.detail?.message||""},moduleFromPage()));
  window.addEventListener("offline",()=>send("offline_started",{},moduleFromPage()));
  window.addEventListener("online",()=>send("online_restored",{},moduleFromPage()));
  document.addEventListener("click",e=>{const el=e.target.closest&&e.target.closest("[data-module-id],[data-industry-id]");if(!el)return;const id=el.dataset.moduleId||("industry-"+(el.dataset.industryId||""));send("module_opened",{href:el.getAttribute("href")||""},id)});
  window.addEventListener("pagehide",()=>send("module_exit",{},moduleFromPage(),true));
})();
