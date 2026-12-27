(() => {
'use strict';
const catalog={resume:'Résumé 101',interviews:'Interviews 101'},total={resume:7,interviews:8};
const key='boost-coach-staff-token-v1', cfg=window.PINAL_BOOST_CONFIG||{}, endpoint=(cfg.url||cfg.supabaseUrl)+'/functions/v1/boost-pinal-workshop-assignments';
const token=()=>localStorage.getItem(key)||'';
const count=m=>Number(m||0).toString(2).replace(/0/g,'').length;
const elt=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
let dialog=null, generation=0;
async function api(body,t){const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:cfg.key||cfg.supabaseAnonKey,Authorization:'Bearer '+(cfg.key||cfg.supabaseAnonKey),'X-BOOST-Staff-Token':t},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(15000)});const d=await r.json();if(!r.ok)throw Error(d.error||'Assignments unavailable');if(token()!==t)throw Error('Staff session changed');return d}
function close(){generation++;dialog?.close();dialog?.remove();dialog=null}
async function open(journey,person){
 close();const g=generation,t=token();if(!t)return;
 dialog=elt('dialog');dialog.style.cssText='background:#102a3a;color:#f2f7fa;border:1px solid #456778;border-radius:14px;width:min(680px,94vw);max-height:85vh;overflow:auto;padding:24px';
 const h=elt('h2','Assigned Workshops');h.style.marginTop='0';dialog.append(h,elt('p',person),elt('p','Supplemental learning. Assignments do not affect pathway progression.'));
 const list=elt('div'), status=elt('p','Loading…');status.setAttribute('role','status');
 const form=elt('form');form.style.cssText='display:grid;gap:10px;margin-top:20px';
 const heading=elt('h3','Assign workshops');form.append(heading);
 const checks={};for(const [slug,title] of Object.entries(catalog)){const label=elt('label'),input=elt('input');input.type='checkbox';input.style.marginRight='10px';checks[slug]=input;label.append(input,document.createTextNode(title));form.append(label)}
 const dl=elt('label','Due date (optional)');const due=elt('input');due.type='date';due.style.display='block';dl.append(due);form.append(dl);
 const submit=elt('button','Assign selected workshops','btn');submit.type='submit';form.append(submit);
 const end=elt('button','Close','btn alt');end.type='button';end.onclick=close;
 dialog.append(list,status,form,end);document.body.append(dialog);dialog.addEventListener('cancel',e=>{e.preventDefault();close()});dialog.showModal();
 function render(rows){if(g!==generation)return;list.replaceChildren();if(!rows.length)list.append(elt('p','No workshops assigned yet.'));
 for(const a of rows){const card=elt('div');card.style.cssText='border:1px solid #456778;border-radius:9px;padding:12px;margin:8px 0';const done=count(a.section_mask);card.append(elt('strong',catalog[a.workshop]||a.workshop),elt('p',(a.completed_at?'Completed':a.started_at?'In progress':'Not started')+' · '+done+' of '+total[a.workshop]+' sections explored'),elt('small','Assigned '+String(a.assigned_at).slice(0,10)+(a.due_date?' · Due '+a.due_date:'')+' · Estimated active time '+Math.floor((a.active_seconds||0)/60)+'m'));
 const remove=elt('button','Remove assignment','btn alt');remove.type='button';remove.style.marginLeft='10px';remove.onclick=async()=>{if(!confirm('Remove this assignment? Saved progress will be retained if reassigned.'))return;remove.disabled=true;try{render((await api({action:'staff_remove',journey_id:journey,workshop:a.workshop},t)).assignments);status.textContent='Assignment removed.'}catch(e){status.textContent=e.message;remove.disabled=false}};card.append(remove);list.append(card)}
 }
 form.onsubmit=async e=>{e.preventDefault();const workshops=Object.keys(checks).filter(k=>checks[k].checked);if(!workshops.length){status.textContent='Choose at least one workshop.';return}submit.disabled=true;try{render((await api({action:'staff_assign',journey_id:journey,workshops,due_date:due.value||null},t)).assignments);for(const x of Object.values(checks))x.checked=false;status.textContent='Assignments saved. Participant can launch them from My Assigned Workshops.'}catch(e){status.textContent=e.message}finally{submit.disabled=false}};
 try{render((await api({action:'staff_list',journey_id:journey},t)).assignments);status.textContent=''}catch(e){status.textContent=e.message;submit.disabled=true}
}
function mount(){const grid=document.getElementById('grid');if(!grid)return;for(const card of grid.querySelectorAll('article.person')){const a=card.querySelector('[data-assign]');if(!a||card.querySelector('[data-workshop-assign]'))continue;const b=elt('button','Assigned Workshops','btn alt');b.type='button';b.dataset.workshopAssign='1';b.style.cssText='margin-top:8px;margin-left:6px';b.onclick=()=>open(a.dataset.assign,card.querySelector('h3')?.textContent||'Participant');const dest=card.querySelector('.right');dest?.append(b)}}
const grid=document.getElementById('grid');if(grid){new MutationObserver(mount).observe(grid,{childList:true,subtree:true});mount()}
window.addEventListener('storage',e=>{if(e.key===key)close()});
document.getElementById('signOut')?.addEventListener('click',close);
})();
