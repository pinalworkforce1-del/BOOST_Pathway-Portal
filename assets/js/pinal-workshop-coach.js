(() => {
'use strict';
const catalog={resume:'Résumé 101',interviews:'Interviews 101','soft-skills':'Soft Skills 101'},total={resume:7,interviews:8,'soft-skills':7};
const key='boost-coach-staff-token-v1', cfg=window.PINAL_BOOST_CONFIG||{}, endpoint=(cfg.url||cfg.supabaseUrl)+'/functions/v1/boost-pinal-workshop-assignments';
const token=()=>localStorage.getItem(key)||'';
const count=m=>Number(m||0).toString(2).replace(/0/g,'').length;
const elt=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
let dialog=null, generation=0;
let cacheToken='', board=new Map(), boardEpoch=0, refreshing=false, rerun=false;
const dateLabel=value=>{
 if(!value)return '';
 const dateOnly=/^\d{4}-\d{2}-\d{2}$/.test(value),dt=new Date(value);
 return Number.isFinite(dt.getTime())?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:dateOnly?'UTC':'America/Phoenix'}).format(dt):'';
};
const activeLabel=sec=>{
 const n=Math.max(0,Number(sec)||0);return n<60?(n>0?'Under 1 min':'0 min'):Math.floor(n/60)+' min';
};
function syncToken(){
 const current=token();
 if(current!==cacheToken){cacheToken=current;board.clear();boardEpoch++;close()}
 return current;
}
function storeRows(journey,rows){
 if(syncToken()==='')return;
 boardEpoch++;if(refreshing)rerun=true;
 board.set(String(journey),(rows||[]).filter(a=>catalog[a.workshop]));
 mount();
}
async function refresh(){
 const t=syncToken();if(!t||!document.querySelector('#grid article.person')){mount();return}
 if(refreshing){rerun=true;return}
 refreshing=true;const epoch=boardEpoch;
 try{
  const result=new Map();let cursor=null;
  do{
   const data=await api({action:'staff_board',cursor},t);
   if(cacheToken!==t||epoch!==boardEpoch)return;
   for(const a of data.assignments||[]){if(!a.journey_id||!catalog[a.workshop])continue;const j=String(a.journey_id);if(!result.has(j))result.set(j,[]);result.get(j).push(a)}
   const next=data.next_cursor||null;
   if(next&&next===cursor)throw Error('Assignment pagination stalled');
   cursor=next;
  }while(cursor);
  if(cacheToken===t&&epoch===boardEpoch){board=result;mount()}
 }catch(e){if(token()!==t){syncToken();mount()}else console.warn('Assigned workshop overview unavailable:',e.message)}
 finally{refreshing=false;if(rerun){rerun=false;void refresh()}}
}
function renderInline(card,journey){
 const host=card.querySelector('.boostCoachPhases');if(!host)return;
 const rows=(board.get(String(journey))||[]).slice().sort((a,b)=>Object.keys(catalog).indexOf(a.workshop)-Object.keys(catalog).indexOf(b.workshop));
 const old=host.querySelector('[data-workshop-phase]');
 if(!rows.length){old?.remove();return}
 const signature=JSON.stringify(rows);
 if(old?.dataset.signature===signature)return;
 const phase=elt('section','','boostCoachPhase');phase.dataset.workshopPhase='1';phase.dataset.signature=signature;
 phase.append(elt('h4','Assigned Workshops · Supplemental Learning'));
 const grid=elt('div','','progress');
 for(const a of rows){
  const done=!!a.completed_at,started=!!a.started_at,sections=count(a.section_mask), b=elt('button','','module'+(done?' done':started?' workshop-in-progress':''));
  b.type='button';
  if(started&&!done){b.style.borderColor='#8abfcf';b.style.background='#edf6fa'}
  b.append(elt('b',catalog[a.workshop]),elt('span',done?'Completed':started?'In progress':'Not started'));
  const line=elt('span',sections+' of '+total[a.workshop]+' sections explored');b.append(line);
  const track=elt('div');track.style.cssText='height:4px;border-radius:5px;background:#dce7ea;margin:5px 0;overflow:hidden';
  const fill=elt('div');fill.style.cssText='height:100%;background:'+(done?'#70aa8b':'#54acc2')+';width:'+Math.min(100,100*sections/total[a.workshop])+'%';track.append(fill);b.append(track);
  if(a.completed_at)b.append(elt('em','Completed: '+dateLabel(a.completed_at)));
  else if(a.due_date)b.append(elt('em','Due: '+dateLabel(a.due_date)));
  else b.append(elt('em','Assigned: '+dateLabel(a.assigned_at)));
  b.append(elt('small','View assignment details','moduleEvidence'));
  b.onclick=()=>open(journey,card.querySelector('h3')?.textContent||'Participant');
  grid.append(b);
 }
 phase.append(grid);if(old)old.replaceWith(phase);else host.append(phase);
}
async function api(body,t){const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:cfg.key||cfg.supabaseAnonKey,Authorization:'Bearer '+(cfg.key||cfg.supabaseAnonKey),'X-BOOST-Staff-Token':t},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(15000)});const d=await r.json();if(!r.ok)throw Error(d.error||'Assignments unavailable');if(token()!==t)throw Error('Staff session changed');return d}
function close(){generation++;dialog?.close();dialog?.remove();dialog=null}
async function open(journey,person){
 const t=syncToken();close();const g=generation;if(!t)return;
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
 function render(rows){if(g!==generation)return;storeRows(journey,rows);list.replaceChildren();if(!rows.length)list.append(elt('p','No workshops assigned yet.'));
 for(const a of rows){const card=elt('div');card.style.cssText='border:1px solid #456778;border-radius:9px;padding:12px;margin:8px 0';const done=count(a.section_mask);card.append(elt('strong',catalog[a.workshop]||a.workshop),elt('p',(a.completed_at?'Completed':a.started_at?'In progress':'Not started')+' · '+done+' of '+total[a.workshop]+' sections explored'),elt('small','Assigned '+dateLabel(a.assigned_at)+(a.due_date?' · Due '+dateLabel(a.due_date):'')+(a.completed_at?' · Completed '+dateLabel(a.completed_at):'')+' · Estimated active time '+activeLabel(a.active_seconds)));
 const remove=elt('button','Remove assignment','btn alt');remove.type='button';remove.style.marginLeft='10px';remove.onclick=async()=>{if(!confirm('Remove this assignment? Saved progress will be retained if reassigned.'))return;remove.disabled=true;try{render((await api({action:'staff_remove',journey_id:journey,workshop:a.workshop},t)).assignments);status.textContent='Assignment removed.'}catch(e){status.textContent=e.message;remove.disabled=false}};card.append(remove);list.append(card)}
 }
 form.onsubmit=async e=>{e.preventDefault();const workshops=Object.keys(checks).filter(k=>checks[k].checked);if(!workshops.length){status.textContent='Choose at least one workshop.';return}submit.disabled=true;try{render((await api({action:'staff_assign',journey_id:journey,workshops,due_date:due.value||null},t)).assignments);for(const x of Object.values(checks))x.checked=false;status.textContent='Assignments saved. Participant can launch them from My Assigned Workshops.'}catch(e){status.textContent=e.message}finally{submit.disabled=false}};
 try{render((await api({action:'staff_list',journey_id:journey},t)).assignments);status.textContent=''}catch(e){status.textContent=e.message;submit.disabled=true}
}
function mount(){
 const grid=document.getElementById('grid');if(!grid)return;
 const t=syncToken();
 for(const card of grid.querySelectorAll('article.person')){
  const a=card.querySelector('[data-assign]');if(!a)continue;
  if(!card.querySelector('[data-workshop-assign]')){
   const b=elt('button','Assigned Workshops','btn alt');b.type='button';b.dataset.workshopAssign='1';b.style.cssText='margin-top:8px;margin-left:6px';b.onclick=()=>open(a.dataset.assign,card.querySelector('h3')?.textContent||'Participant');card.querySelector('.right')?.append(b);
  }
  if(t)renderInline(card,a.dataset.assign);else card.querySelector('[data-workshop-phase]')?.remove();
 }
}
const grid=document.getElementById('grid');
if(grid){new MutationObserver(mount).observe(grid,{childList:true,subtree:true});mount()}
window.PinalWorkshopCoach={refresh};
window.addEventListener('focus',()=>{void refresh()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});
setInterval(()=>{if(!document.hidden)void refresh()},45000);
window.addEventListener('storage',e=>{if(e.key===key){syncToken();mount();void refresh()}});
document.getElementById('signOut')?.addEventListener('click',()=>{close();board.clear();boardEpoch++;mount()});
void refresh();
})();
