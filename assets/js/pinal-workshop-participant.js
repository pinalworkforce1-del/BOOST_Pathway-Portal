(() => {
'use strict';
const ORIGIN='https://workshops.boostpathways.org', CATALOG={resume:{name:'Résumé 101',url:'/resume-101',total:7},interviews:{name:'Interviews 101',url:'/interviews-101',total:8},'soft-skills':{name:'Soft Skills 101',url:'/soft-skills-101',total:7}};
const count=m=>Number(m||0).toString(2).replace(/0/g,'').length;
let box,list,status,client,owner=null,rows=[],tab=null,active=null,queue=Promise.resolve(),generation=0;
const elt=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
function api(body,expected){return (async()=>{const c=client||window.PinalBOOSTCloud?.getClient?.();if(!c)throw Error('Sign in to BOOST.');const s=(await c.auth.getSession()).data.session;if(!s?.access_token||expected&&s.user.id!==expected)throw Error('Sign in to your BOOST account again.');const cfg=window.BOOST_CONFIG||{};const r=await fetch(cfg.supabaseUrl+'/functions/v1/boost-pinal-workshop-assignments',{method:'POST',headers:{'Content-Type':'application/json',apikey:cfg.supabaseAnonKey,Authorization:'Bearer '+s.access_token},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Workshop assignment unavailable.');return d})()}
function render(){if(!box)return;box.hidden=!owner||!rows.length;list.replaceChildren();for(const a of rows){const w=CATALOG[a.workshop];if(!w)continue;const card=elt('div');card.style.cssText='background:#102c40;border:1px solid #487689;border-radius:10px;padding:14px;margin-top:10px';const b=elt('button',a.completed_at?'Review workshop':a.started_at?'Continue workshop':'Start workshop');b.type='button';b.onclick=()=>launch(a);const p=elt('p',(a.completed_at?'Completed':a.started_at?'In progress':'Not started')+' · '+count(a.section_mask)+' of '+w.total+' sections explored'+(a.due_date?' · Due '+a.due_date:''));card.append(elt('strong',w.name),p,b);list.append(card)}}
function mount(){if(box)return;const target=document.querySelector('#boost2-live');if(!target)return;box=elt('section');box.id='pinal-assigned-workshops';box.hidden=true;box.style.cssText='margin:16px 0;padding:18px;border-radius:15px;background:#102b3d;border:1px solid #487689;color:#edf8ff';list=elt('div');status=elt('p');status.setAttribute('role','status');box.append(elt('h2','My Assigned Workshops'),elt('p','Supplemental learning from your coach. Your section progress is saved separately from your BOOST pathway.'),list,status);target.after(box)}
function reset(){generation++;owner=null;rows=[];active=null;tab=null;render()}
function launch(a){const w=CATALOG[a.workshop];if(!owner||!w)return;const newTab=window.open(ORIGIN+w.url+'?assigned=1','_blank');if(!newTab){status.textContent='Allow pop-ups for BOOST to open your assigned workshop.';return}
 const previous=tab;tab=newTab;active={id:a.id,workshop:a.workshop,mask:a.section_mask||0,completed:!!a.completed_at,owner,g:++generation};if(previous&&!previous.closed)try{previous.postMessage({type:'boost-assigned-disconnected'},ORIGIN)}catch{}status.textContent='Workshop opened in a new tab. Keep this BOOST page open to save your progress.'}
window.addEventListener('message',e=>{
 if(e.origin!==ORIGIN||e.source!==tab||!active||!owner||owner!==active.owner)return;
 const d=e.data;if(!d||d.workshop!==active.workshop)return;
 const a=active,w=CATALOG[a.workshop],max=(1<<w.total)-1;
 if(d.type==='boost-assigned-ready'){tab.postMessage({type:'boost-assigned-init',workshop:a.workshop,mask:a.mask,completed:a.completed},ORIGIN);return}
 if(d.type!=='boost-assigned-progress'||!Number.isInteger(d.mask)||d.mask<0||d.mask>max)return;
 const complete=d.complete===true,pulse=d.pulse===true;
 a.mask|=d.mask;const send={action:'participant_progress',assignment_id:a.id,mask:a.mask,complete,pulse};
 queue=queue.catch(()=>{}).then(async()=>{if(active!==a)return;try{const result=await api(send,a.owner);if(active!==a)return;const row=result.assignment;a.mask|=row.section_mask;a.completed=!!row.completed_at;rows=rows.map(r=>r.id===row.id?{...r,...row}:r);render();tab.postMessage({type:'boost-assigned-saved',workshop:a.workshop,mask:a.mask,completed:a.completed},ORIGIN);status.textContent=a.completed?'Workshop completed. Your coach can see your progress.':'Workshop progress saved.'}catch(err){if(active===a){tab?.postMessage({type:'boost-assigned-error',workshop:a.workshop,message:err.message},ORIGIN);status.textContent=err.message}}});
});
async function refresh(){mount();if(!box)return;client=window.PinalBOOSTCloud?.getClient?.();if(!client)return;const session=(await client.auth.getSession()).data.session;if(!session?.user){reset();return}if(owner&&owner!==session.user.id)reset();owner=session.user.id;const uid=owner;try{const d=await api({action:'participant_list'},uid);if(owner!==uid)return;rows=d.assignments||[];render()}catch(e){if(owner===uid){box.hidden=false;status.textContent=e.message}}}
let subscribed=false;
function start(){mount();const c=window.PinalBOOSTCloud?.getClient?.();if(!c){setTimeout(start,700);return}if(!subscribed){subscribed=true;c.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')reset();else setTimeout(refresh,0)})}refresh()}
window.addEventListener('focus',refresh);window.addEventListener('boost-cloud-status',refresh);start();
})();
