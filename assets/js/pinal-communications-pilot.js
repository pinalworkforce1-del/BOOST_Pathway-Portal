/* Pinal BOOST Communications: staff-only pilot, mounted inside Coach View. */
(() => {
"use strict";
const el=(id)=>document.getElementById(id);
const cfg=window.PINAL_BOOST_CONFIG||{};
let getRecords=()=>[], config=null, pending=null, busy=false, choices=[];
const modalHtml='<dialog id="ncDialog" style="width:min(760px,96vw);max-height:90vh;overflow:auto;border:1px solid #cbdfe7;border-radius:15px;padding:0;color:#182d45;background:#fff"><div style="padding:18px;background:#101d40;color:white;display:flex;align-items:center;justify-content:space-between"><div><small>PINAL BOOST • COMMUNICATIONS</small><h2 style="margin:4px 0">Communications Center</h2></div><button type="button" class="btn alt" id="ncClose">Close</button></div><div style="padding:20px"><div role="group" aria-label="Communication channels" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px"><button type="button" class="btn" aria-current="true" style="padding:12px;text-align:left">Email <span style="display:block;font-size:12px;font-weight:normal;margin-top:4px">Compose &amp; review</span></button><button type="button" class="btn alt" disabled aria-describedby="ncSmsNote" style="padding:12px;text-align:left;opacity:0.72;cursor:not-allowed">SMS / two-way inbox <span style="display:block;font-size:12px;font-weight:normal;margin-top:4px">Not enabled</span></button></div><p id="ncSmsNote" style="font-size:12px;color:#526174;margin:0 0 12px">SMS is reserved for future activation following carrier registration and organizational approval. No text messages can be sent here.</p><div id="ncBanner" style="background:#edf7f8;padding:12px;border-radius:8px;margin-bottom:12px">Loading authorized email configuration…</div><form id="ncForm" style="display:grid;gap:12px"><label>Recipient<select id="ncRecipient"><option value="">New or interested participant (manual entry)</option></select></label><label>Participant name<input id="ncName" maxlength="120" autocomplete="off"></label><label>Participant email<input id="ncEmail" type="email" maxlength="254" required autocomplete="off"></label><label>Template<select id="ncTemplate"></select></label><label>Subject<input id="ncSubject" maxlength="150" required></label><label>Personal message<textarea id="ncNote" maxlength="2000" rows="4" style="width:100%;padding:10px;border:1px solid #cbdfe7;border-radius:6px"></textarea></label><label>Send mode<select id="ncMode"><option value="test">Test — send to my staff email</option></select></label><button type="submit" class="btn" id="ncPreview">Preview email</button></form><div id="ncPreviewWrap" hidden style="margin-top:16px"><h3>Review before sending</h3><p id="ncEnvelope" style="white-space:pre-wrap;overflow-wrap:anywhere"></p><div id="ncFrame" role="region" aria-label="Email preview" style="width:100%;min-height:120px;max-height:560px;overflow:auto;border:1px solid #cbdfe7;border-radius:8px;background:#eef2f6"></div><label style="display:flex;align-items:center;gap:8px;margin:12px 0"><input type="checkbox" id="ncConfirm" style="width:auto"> I reviewed the recipient and email.</label><button type="button" class="btn" id="ncSend" disabled>Send reviewed email</button></div><p id="ncStatus" role="status" aria-live="polite" style="white-space:pre-wrap"></p><hr><h3>My recent email communications</h3><p style="font-size:12px;color:#526174">Sent means the email was submitted successfully. Inbox delivery is not yet tracked here. If the status is uncertain, check with your administrator before sending again.</p><button type="button" class="btn alt" id="ncHistoryBtn">Refresh history</button><div id="ncHistory" style="margin-top:10px"></div></div></dialog>';
async function api(action,data={}){
 const token=localStorage.getItem("boost-coach-staff-token-v1")||"";
 if(!token)throw Error("Sign in to Pinal Coach View first.");
 const base=cfg.url||cfg.supabaseUrl,anon=cfg.key||cfg.supabaseAnonKey;
 const res=await fetch(base+"/functions/v1/boost-pinal-communications",{method:"POST",headers:{"Content-Type":"application/json","apikey":anon,"Authorization":"Bearer "+anon,"X-BOOST-Staff-Token":token},body:JSON.stringify({action,...data})});
 const body=await res.json();
 if(!res.ok)throw Error(body.error||("Email status: "+(body.status||"unavailable")));
 return body;
}
// Render only the approved email's passive markup, in a shadow root so
// Coach View styles cannot leak into the preview. No active links or resources.
function previewRoot(){const host=el("ncFrame");return host.shadowRoot||host.attachShadow({mode:"open"});}
function renderPreview(html){
 if(typeof html!=="string"||!html.trim())throw Error("No email content was returned. Please try preview again.");
 const input=document.createElement("template");input.innerHTML=html;
 const allowed=new Set(["TABLE","TBODY","THEAD","TFOOT","TR","TD","TH","P","H1","H2","H3","DIV","SPAN","STRONG","B","EM","I","BR","A"]);
 const props=new Set(["margin","margin-top","margin-bottom","margin-left","margin-right","padding","padding-top","padding-bottom","padding-left","padding-right","background","background-color","color","font-family","font-size","font-weight","font-style","letter-spacing","line-height","text-align","text-decoration","display","width","max-width","min-width","border","border-left","border-radius","border-collapse","vertical-align","overflow-wrap"]);
 function copy(node){
  if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.textContent||"");
  if(node.nodeType!==Node.ELEMENT_NODE||!allowed.has(node.tagName))return null;
  const tag=node.tagName==="A"?"span":node.tagName.toLowerCase(),out=document.createElement(tag);
  for(const name of ["align","width","height","cellpadding","cellspacing","bgcolor","role","colspan","rowspan"]){
   const value=node.getAttribute(name);if(value!==null&&/^[a-zA-Z0-9#% -]{1,40}$/.test(value))out.setAttribute(name,value);
  }
  for(const prop of props){
   const val=node.style.getPropertyValue(prop);if(!val)continue;
   // CSSOM serializes hex colors as rgb(...) and can expand background shorthands.
   // Permit only numeric color functions, then reject every remaining function,
   // escape, URL, and active CSS token before copying the allowlisted property.
   const checked=val.replace(/\b(?:rgba?|hsla?)\(\s*[-\d.,%+\s/]+\)/gi,"COLOR");
   if(props.has(prop)&&!/[()\\]/.test(checked)&&!/@|url|expression|var\s*\(/i.test(checked))out.style.setProperty(prop,val);
  }
  for(const child of node.childNodes){const safe=copy(child);if(safe)out.appendChild(safe);}
  return out;
 }
 const wrapper=document.createElement("div");
 wrapper.style.cssText="font-family:Arial,sans-serif;color:#182d45;background:#eef2f6;font-size:15px;overflow-wrap:anywhere";
 for(const node of input.content.childNodes){const safe=copy(node);if(safe)wrapper.appendChild(safe);}
 if(!wrapper.textContent.trim())throw Error("Email preview could not be rendered. Sending is disabled.");
 previewRoot().replaceChildren(wrapper);
}
function message(s){el("ncStatus").textContent=s;}
function invalidate(){pending=null;el("ncPreviewWrap").hidden=true;el("ncConfirm").checked=false;el("ncSend").disabled=true;previewRoot().replaceChildren();}
function recipientChanged(){
 const r=choices.find(x=>String(x.journey_id)===el("ncRecipient").value);
 el("ncName").value=r?.participant_name||"";el("ncEmail").value=r?.participant_email||"";
 el("ncName").readOnly=!!r;el("ncEmail").readOnly=!!r;invalidate();
}
function templateChanged(){const t=config?.templates.find(x=>x.key===el("ncTemplate").value);el("ncSubject").value=t?.subject||"";invalidate();}
function payload(){return {journey_id:el("ncRecipient").value,name:el("ncName").value,email:el("ncEmail").value,template:el("ncTemplate").value,subject:el("ncSubject").value,note:el("ncNote").value,mode:el("ncMode").value};}
function lock(v){busy=v;for(const x of el("ncForm").elements)x.disabled=v;el("ncClose").disabled=v;el("ncConfirm").disabled=v;el("ncSend").disabled=v||!pending||!el("ncConfirm").checked;}
function statusLabel(status){return ({accepted:"Sent",reserved:"Processing",unknown:"Needs review",failed:"Failed",delivered:"Delivered",bounced:"Undeliverable",delivery_delayed:"Delayed",complained:"Delivery issue",suppressed:"Not sent"})[status]||"Needs review";}
async function history(){try{const r=await api("history");const root=el("ncHistory");root.replaceChildren();if(!r.history.length){root.textContent="No communications yet.";return}for(const h of r.history){const row=document.createElement("div");row.style.cssText="padding:9px 0;border-bottom:1px solid #e1e8ed;overflow-wrap:anywhere";const title=document.createElement("strong");title.textContent=h.subject;const detail=document.createElement("div");detail.style.fontSize="12px";detail.textContent=new Date(h.created_at).toLocaleString()+" • "+h.recipient_email+" • "+(h.mode==="test"?"Test":"Participant")+" • "+statusLabel(h.status);row.append(title,detail);root.append(row)}}catch(e){el("ncHistory").textContent=e.message}}
async function open(id=""){
 if(!el("ncDialog"))return;
 invalidate();config=null;message("");el("ncHistory").replaceChildren();el("ncBanner").textContent="Loading authorized email configuration…";el("ncDialog").showModal();lock(true);
 try{
  config=await api("config");choices=getRecords().filter(r=>r.participant_email&&r.journey_id);
  const select=el("ncRecipient");select.replaceChildren(new Option("New or interested participant (manual entry)",""));for(const r of choices)select.append(new Option((r.participant_name||"Participant")+" — "+r.participant_email,r.journey_id));select.value=id;recipientChanged();
  const templates=el("ncTemplate");templates.replaceChildren();const groups=new Map();for(const t of config.templates){const g=t.group||"Email templates";if(!groups.has(g)){const optgroup=document.createElement("optgroup");optgroup.label=g;groups.set(g,optgroup);templates.append(optgroup);}groups.get(g).append(new Option(t.label,t.key));}templateChanged();el("ncNote").value="";
  const mode=el("ncMode");mode.replaceChildren(new Option("Test — send to "+(config.test_email||config.coach_email),"test"));if(config.participant_send_enabled)mode.append(new Option("Send to participant","participant"));mode.value=config.participant_send_enabled?"participant":"test";
  el("ncBanner").textContent=config.participant_send_enabled?"Individual emails only. Review before sending.":"Pilot mode: test messages go only to your authorized test address ("+(config.test_email||config.coach_email)+"). Participant sending is locked.";
  await history();
 }catch(e){message(e.message);return}finally{lock(false);if(!config)el("ncPreview").disabled=true}
}
function mount(opts){
 getRecords=opts.getRecords;
 if(el("ncDialog"))return;
 document.body.insertAdjacentHTML("beforeend",modalHtml);
 const launch=document.createElement("button");launch.type="button";launch.className="btn";launch.textContent="Communications Center";launch.onclick=()=>open();el("refresh").insertAdjacentElement("afterend",launch);
 el("ncClose").onclick=()=>{invalidate();el("ncDialog").close()};
 el("ncDialog").addEventListener("cancel",e=>{if(busy)e.preventDefault();else invalidate()});
 el("ncRecipient").onchange=recipientChanged;el("ncTemplate").onchange=templateChanged;
 for(const k of ["ncName","ncEmail","ncSubject","ncNote","ncMode"])el(k).addEventListener("input",invalidate);
 el("ncConfirm").onchange=()=>{el("ncSend").disabled=!pending||!el("ncConfirm").checked||busy};
 el("ncHistoryBtn").onclick=history;
 el("ncForm").onsubmit=async e=>{e.preventDefault();if(busy)return;invalidate();message("Preparing preview…");lock(true);try{const p=payload(),r=await api("preview",p);renderPreview(r.html);pending={...p,preview_id:r.preview_id,request_id:crypto.randomUUID()};el("ncEnvelope").textContent="To: "+r.to+"\n"+(r.mode==="test"?"Intended participant: "+r.intended_recipient+"\n":"")+"Reply-To: "+r.reply_to+"\nSubject: "+r.subject;el("ncPreviewWrap").hidden=false;message("");}catch(e){message(e.message)}finally{lock(false)}};
 el("ncSend").onclick=async()=>{if(busy||!pending||!el("ncConfirm").checked)return;const request=pending;lock(true);message("Submitting email…");try{const r=await api("send",{...request,confirmed:true});message(r.status==="accepted"?(request.mode==="test"?"Test email sent. Check your test email inbox.":"Email sent successfully."):"Send status: "+statusLabel(r.status));}catch(e){message(e.message+" Check history before attempting another send.");}finally{invalidate();lock(false);await history()}};
}
window.PinalComms={mount,open};
})();
