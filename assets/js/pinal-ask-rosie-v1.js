(()=>{
'use strict';
if(window.__PINAL_ASK_ROSIE_V11__)return;window.__PINAL_ASK_ROSIE_V11__=true;

const ENDPOINT='https://dxcajwarqojvmbteroco.supabase.co/functions/v1/boost-ask-rosie-v172';
const DATA_FILES=[1,2,3,4,5,6].map(n=>`https://pinalworkforce1-del.github.io/BOOST/assets/data/career-data-v1-0${n}.js`);
const ROSIE='https://pinalworkforce1-del.github.io/BOOST_Pathway-Portal/assets/images/rosie-guide-panel.webp';
const PAGE_LABEL=()=>{const q=new URLSearchParams(location.search),m=q.get('m');return m?`Pinal BOOST ${m}`:'Pinal BOOST Journey Map'};
const ALIASES={
 'medical assistant':['31-9092'],'ma':['31-9092'],'cna':['31-1131'],'nursing assistant':['31-1131'],'certified nursing assistant':['31-1131'],
 'registered nurse':['29-1141'],'rn':['29-1141'],'lpn':['29-2061'],'lvn':['29-2061'],'licensed practical nurse':['29-2061'],
 'pharmacy tech':['29-2052'],'pharmacy technician':['29-2052'],'welder':['51-4121'],'electrician':['47-2111'],'plumber':['47-2152'],
 'hvac':['49-9021'],'truck driver':['53-3032'],'cdl':['53-3032'],'help desk':['15-1232'],'it support':['15-1232'],'cybersecurity':['15-1212'],'cyber security':['15-1212']
};
let OCCS_PROMISE=null,lastFocus=null;
const history=[],guestHistory=[];
const officialGuest=location.origin==='https://pinal.boostpathways.org';
const WORKSHOP_ROOT='https://workshops.boostpathways.org/';
const workshops=[
 {id:'job',title:'48-Hour Job Search',purpose:'A focused short-term reemployment plan'},
 {id:'career',title:'Navigating Your Career',purpose:'Career direction, transferable skills and planning'},
 {id:'apply',title:'Apply Smarter, Not More',purpose:'Targeted applications, resumes and interviews'},
 {id:'skills',title:'Skills That Drive Your Career',purpose:'Workplace skills and professional growth'},
 {id:'money',title:'Money Skills Nobody Taught You',purpose:'Basic financial habits'},
 {id:'discover',title:'Discover Your Career',purpose:'Interests, career preferences and career exploration'},
 {id:'ai',title:'AI & You',purpose:'Responsible AI practice'}
];
let guestLoad=null;
function cleanAnswer(text){return String(text||'').replace(/\*\*/g,'').replace(/__/g,'').replace(/^\s{0,3}#{1,6}\s+/gm,'').replace(/^\s*[-*]\s+/gm,'• ');}
function guestPayload(q){let s='Current visitor message:\n'+q;const recent=[];for(let i=guestHistory.length-1;i>=0;i--){const t=guestHistory[i],line=(t.role==='user'?'Visitor: ':'Rosie: ')+t.text.slice(0,1000);if(s.length+recent.join('\n').length+line.length+70>6400)break;recent.unshift(line);}if(recent.length)s+='\n\nRecent conversation (context only):\n'+recent.join('\n');return s;}
function pushGuest(role,text){guestHistory.push({role,text:String(text).slice(0,1800)});if(guestHistory.length>12)guestHistory.splice(0,guestHistory.length-12);}
async function guestClient(){if(!officialGuest)throw Error('Open the official Pinal BOOST site for guest coaching. You can also visit the free BOOST Workshops.');if(!window.PinalGuestRosie){if(!guestLoad)guestLoad=loadScript('/assets/js/pinal-guest-rosie-v1.js?v=20261211').catch(e=>{guestLoad=null;throw e;});await guestLoad;}const api=window.PinalGuestRosie;if(!api||(!api.enabled&&!await api.refresh()))throw Error('Guest coaching is temporarily unavailable. You can still access the free workshops.');return api;}
function appendResourceLinks(message,answer){
 const matched=workshops.filter(x=>String(answer).toLowerCase().includes(x.title.toLowerCase())||String(answer).includes(WORKSHOP_ROOT+'#'+x.id));
 if(!matched.length)return;
 const links=document.createElement('div');links.className='arResources';
 for(const item of matched){const link=document.createElement('a');link.href=WORKSHOP_ROOT+'#'+item.id;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open '+item.title+' ↗';links.append(link);}
 message.append(links);
}


function css(){if(document.getElementById('askRosieStyle'))return;const s=document.createElement('style');s.id='askRosieStyle';s.textContent=`
#askRosieLaunch{position:fixed;right:20px;bottom:20px;z-index:2147483200;border:2px solid #f4c85c;border-radius:999px;background:#123a5c;color:#fff;padding:10px 16px 10px 10px;display:flex;align-items:center;gap:9px;font:900 14px/1 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 12px 34px #0006;cursor:pointer}#askRosieLaunch:hover,#askRosieLaunch:focus-visible{outline:3px solid #f4c85c55;transform:translateY(-1px)}#askRosieLaunch img{width:40px;height:40px;border-radius:50%;object-fit:cover;object-position:50% 18%;border:2px solid #fff;background:#e8f1f5}
#askRosiePanel{position:fixed;right:18px;bottom:18px;z-index:2147483300;width:min(440px,calc(100vw - 24px));height:min(710px,calc(100vh - 36px));display:none;grid-template-rows:auto 1fr auto;background:#f7fafb;border:1px solid #bfcfd9;border-radius:20px;overflow:hidden;box-shadow:0 24px 80px #0008;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#17324d}#askRosiePanel.open{display:grid}
.arHead{background:linear-gradient(135deg,#102d49,#1f587f);color:#fff;padding:13px 14px;display:flex;gap:11px;align-items:center;border-bottom:3px solid #e4a72b}.arHead img{width:52px;height:52px;border-radius:13px;object-fit:cover;object-position:50% 18%;border:2px solid #ffffffaa}.arHeadText{min-width:0;flex:1}.arHeadText b{display:block;font-size:17px}.arHeadText span{display:block;margin-top:2px;font-size:11px;color:#d8e7f1}.arClose{border:1px solid #ffffff55;background:#ffffff12;color:#fff;width:34px;height:34px;border-radius:50%;font-size:20px;cursor:pointer}
.arBody{overflow:auto;padding:14px;background:linear-gradient(#f7fafb,#eef4f7)}.arWelcome{font-size:12px;line-height:1.5;color:#526875;margin-bottom:10px;padding:11px 12px;background:#fff;border:1px solid #d8e3e9;border-radius:12px}.arWelcome b{color:#173f60}.arMsg{max-width:89%;margin:8px 0;padding:10px 12px;border-radius:14px;font-size:13px;line-height:1.5;white-space:pre-wrap}.arMsg.user{margin-left:auto;background:#173f60;color:#fff;border-bottom-right-radius:5px}.arMsg.rosie{background:#fff;color:#243e52;border:1px solid #d4e0e7;border-bottom-left-radius:5px}.arMsg.system{max-width:100%;background:#fff8df;color:#665018;border:1px solid #ead28a}.arEvidence{margin-top:8px;font-size:10px;color:#72838e}.arStarters{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0 4px}.arChip{border:1px solid #b9ccd7;background:#fff;color:#174b70;border-radius:999px;padding:7px 9px;font-size:11px;font-weight:800;cursor:pointer}.arChip:hover{background:#edf5f8}.arFoot{padding:11px;background:#fff;border-top:1px solid #d2dee5}.arForm{display:grid;grid-template-columns:1fr auto;gap:8px}.arForm textarea{resize:none;min-height:48px;max-height:110px;border:1px solid #b6c9d5;border-radius:12px;padding:10px 11px;font:13px/1.4 system-ui;background:#fbfdfe;color:#17324d}.arSend{border:0;border-radius:12px;background:#0d3152;color:#fff;padding:0 14px;font-weight:900;cursor:pointer}.arSend:disabled{opacity:.55;cursor:wait}.arHint{margin-top:6px;font-size:10px;line-height:1.35;color:#71828e}
.arResources{display:grid;gap:7px;margin-top:10px;white-space:normal}.arResources a{display:block;border:1px solid #a9c4d6;border-radius:8px;background:#edf6fa;color:#174b70;font-size:12px;font-weight:800;padding:8px;text-decoration:none}.arResources a:hover{text-decoration:underline}.arSessionBar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-size:11px;color:#526875}.arReset{border:1px solid #bdcfd9;background:#fff;color:#174b70;border-radius:7px;padding:5px 8px;font-size:11px;font-weight:700;cursor:pointer}.arReset:disabled{opacity:.5}.arMsg{overflow-wrap:anywhere}.arWelcome a{color:#174b70;font-weight:700}
.arThinking{display:flex;align-items:center;gap:8px}.arThinkingText{font-size:12px;color:#536d7d;font-weight:750}.arTyping{display:inline-flex;gap:4px}.arTyping i{width:5px;height:5px;background:#78909d;border-radius:50%;animation:arDot .8s infinite alternate}.arTyping i:nth-child(2){animation-delay:.16s}.arTyping i:nth-child(3){animation-delay:.32s}@keyframes arDot{to{opacity:.25;transform:translateY(-2px)}}
@media(max-width:600px){#askRosieLaunch{right:12px;bottom:12px}#askRosiePanel{right:6px;bottom:6px;width:calc(100vw - 12px);height:calc(100vh - 12px);border-radius:16px}}
`;document.head.appendChild(s)}
function read(key){try{return JSON.parse(localStorage.getItem(key)||'{}')||{}}catch(_){return{}}}
function journey(){try{return window.PinalBOOST?.get?.()||read('pinal_boost_journey_v1')}catch(_){return read('pinal_boost_journey_v1')}}
function sanitizedJourney(){const j=journey(),s=read('pinal_boost_career_exploration_v1'),mods=j.modules||{};return{
 participant:{name:j?.participant?.name||s?.participant?.name||'',currentHourlyWage:j?.participant?.currentHourlyWage||s?.module2?.currentHourlyWage||s?.module2?.wageBaseline?.hourly||null},
 selectedPathway:j.selected_pathway||j.selectedPathway||j?.portal?.pathway||'',selectedIndustry:j.selected_industry||j.selectedIndustry||'',progress:j.progress||{},
 modules:{module1:{interestScores:mods.module1?.interestScores||s?.module1?.interestScores||s?.module1?.scores||{},topInterests:mods.module1?.topInterests||s?.module1?.topInterests||[],careers:mods.module1?.careers||s?.module1?.selected||[],primaryCareer:mods.module1?.primaryCareer||'',h3Status:mods.module1?.h3Status||''},module2:{currentHourlyWage:mods.module2?.currentHourlyWage||s?.module2?.currentHourlyWage||null,wageBaseline:mods.module2?.wageBaseline||s?.module2?.wageBaseline||null,careers:mods.module2?.careers||[],validationBySoc:mods.module2?.validationBySoc||s?.module2?.validationBySoc||{}},module3:{comparisonGuide:'Compare saved Module 1 careers against the current occupation on two separate measures: O*NET interest preference alignment and occupational skill/preparation compatibility. Higher interest alignment does not mean job readiness. Similarity does not mean a career is desirable. Ask what a career change improves over existing advancement routes; do not recommend staying or leaving based on scores alone.',startingPoint:mods.module3?.startingPoint||s?.module3?.startingPoint||null,careers:mods.module3?.careers||s?.module3?.careers||[],skillEvidence:mods.module3?.skillEvidence||s?.module3?.skillEvidence||null,careerDecisionsBySoc:mods.module3?.careerDecisionsBySoc||s?.module3?.careerDecisionsBySoc||{},currentWage:mods.module3?.currentWage||s?.module3?.currentWage||null},module4:{selectedSoc:mods.module4?.selectedSoc||s?.module4?.selectedSoc||'',careerTitle:mods.module4?.careerTitle||s?.module4?.careerTitle||'',route:mods.module4?.route||s?.module4?.route||mods.module4?.participantDirection||'',answers:mods.module4?.answers||s?.module4?.answers||{},wageComparison:mods.module4?.wageComparison||s?.module4?.wageComparison||null,resultSnapshot:mods.module4?.resultSnapshot||null}}
}}
async function loadScript(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=false;s.onload=resolve;s.onerror=reject;document.head.appendChild(s)})}
async function loadOccupations(){if(OCCS_PROMISE)return OCCS_PROMISE;OCCS_PROMISE=(async()=>{try{window.BOOST_DATA_B64='';for(const f of DATA_FILES)await loadScript(f);if(!window.BOOST_DATA_B64||!('DecompressionStream'in window))return[];const bytes=Uint8Array.from(atob(window.BOOST_DATA_B64),c=>c.charCodeAt(0));const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));const rows=JSON.parse(await new Response(stream).text());return rows.map(r=>({soc:r[0],title:r[1],sector:r[2],jobsCurrent:r[3],annualOpenings:r[4],growthPct:r[5],p25Hourly:r[6],medianHourly:r[7],surfacedByBoost:!!r[8],opportunityTier:r[9],education:r[10],experience:r[11],ojt:r[12],h3Pathway:!!r[13],pathwayName:r[13]||null,pathwayPosition:r[14]||null,pathwayDestinations:r[15]||null}));}catch(e){console.warn('Ask Rosie Pinal LMI could not load',e);return[]}})();return OCCS_PROMISE}
function norm(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\b(roles?|jobs?|career|careers|occupation|occupations|position|positions)\b/g,' ').replace(/\s+/g,' ').trim()}
function savedSocs(j){const out=new Set();for(const m of ['module1','module2','module3'])for(const c of(j?.modules?.[m]?.careers||[])){const soc=String(c?.soc||'');if(soc)out.add(soc)}const s=String(j?.modules?.module4?.selectedSoc||'');if(s)out.add(s);return out}
function findFocus(all,q){const nq=norm(q);for(const [alias,socs] of Object.entries(ALIASES)){if(nq.includes(alias))return all.find(o=>socs.includes(o.soc))||null}let best=null,bestLen=0;for(const o of all){const t=norm(o.title);if(t.length>=5&&nq.includes(t)&&t.length>bestLen){best=o;bestLen=t.length}}if(!best&&/\b(it|them|that|this|those|these)\b/.test(nq)&&lastFocus)best=all.find(o=>o.soc===lastFocus.soc)||null;if(best)lastFocus={soc:best.soc,title:best.title};return best}
function isNarrowOccupationQuestion(q,focus){if(!focus)return false;return !/compare|versus| vs |other|similar|alternative|sector|healthcare careers|manufacturing careers|skilled trades careers|what careers|which careers/.test(q.toLowerCase())}
function relevantOccupations(all,q,j){const focus=findFocus(all,q);if(focus&&isNarrowOccupationQuestion(q,focus))return{items:[focus],focus};const nq=q.toLowerCase(),saved=savedSocs(j),sectorTerms=[];if(/health|nurs|medical|clinical|patient|dental|pharmacy/.test(nq))sectorTerms.push('health');if(/manufactur|cnc|production|semiconductor|machin/.test(nq))sectorTerms.push('manufactur');if(/trade|construction|electric|plumb|hvac|weld|carpent|maintenance|solar/.test(nq))sectorTerms.push('trade','construction');if(/\bit\b|technology|computer|cyber|network|software|help desk/.test(nq))sectorTerms.push('information','technology');if(/cdl|truck|transport|logistic|warehouse/.test(nq))sectorTerms.push('transport','logistic');const words=norm(nq).split(' ').filter(w=>w.length>3&&!['what','which','about','boost','pinal','does','have','with','from','that','this','would','could','should','want','know','tell','much'].includes(w));const scored=all.map(o=>{const hay=norm(`${o.title} ${o.sector||''} ${o.pathwayName||''}`);let score=saved.has(o.soc)?60:0;for(const w of words)if(hay.includes(w))score+=12;for(const s of sectorTerms)if(hay.includes(s))score+=18;if(o.h3Pathway&&/h3|pathway/.test(nq))score+=15;if(o.surfacedByBoost)score+=2;score+=Math.min(4,Number(o.annualOpenings||0)/100);return{o,score}}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||Number(b.o.annualOpenings||0)-Number(a.o.annualOpenings||0)).slice(0,18).map(x=>x.o);return{items:focus?[focus,...scored.filter(x=>x.soc!==focus.soc)]:scored,focus}}
async function client(){try{return window.PinalBOOSTCloud?.getClient?.()||null}catch(_){return null}}
function addMsg(body,kind,text,evidence){const d=document.createElement('div');d.className='arMsg '+kind;d.textContent=kind==='rosie'?cleanAnswer(text):String(text);if(evidence){const e=document.createElement('div');e.className='arEvidence';e.textContent=evidence;d.appendChild(e)}body.appendChild(d);body.scrollTop=body.scrollHeight;return d}
function thinking(body,guest=false){const d=document.createElement('div');d.className='arMsg rosie arThinking';d.innerHTML='<span class="arTyping"><i></i><i></i><i></i></span><span class="arThinkingText">Rosie is checking your BOOST journey…</span>';body.appendChild(d);body.scrollTop=body.scrollHeight;const text=d.querySelector('.arThinkingText'),steps=guest?['Rosie is thinking…','Considering your question…','Putting it together…']:['Rosie is checking your BOOST journey…','Looking at Pinal career evidence…','Putting it together…'];text.textContent=steps[0];let i=0;const timer=setInterval(()=>{i=(i+1)%steps.length;text.textContent=steps[i]},520);return{el:d,stop(){clearInterval(timer)}}}
function pushHistory(role,text){history.push({role,text:String(text).slice(0,1800)});if(history.length>10)history.splice(0,history.length-10)}
function build(){css();document.getElementById('askRosieLaunch')?.remove();document.getElementById('askRosiePanel')?.remove();const launch=document.createElement('button');launch.id='askRosieLaunch';launch.type='button';launch.innerHTML=`<img src="${ROSIE}" alt=""><span>Ask Rosie</span>`;document.body.appendChild(launch);const panel=document.createElement('section');panel.id='askRosiePanel';panel.setAttribute('aria-label','Ask Rosie — Pinal BOOST');panel.innerHTML=`<div class="arHead"><img src="${ROSIE}" alt="Rosie"><div class="arHeadText"><b>Ask Rosie</b><span>Career guidance for every step of your journey</span></div><button class="arClose" type="button" aria-label="Close Ask Rosie">×</button></div><div class="arBody"><div class="arWelcome"><b>Hi — I’m Rosie.</b> I’m inspired by Rosie the Riveter: roll up your sleeves, look at the evidence, and figure out the next move. Ask me a normal question about BOOST, your careers, Pinal wages and opportunity, H3 pathways, training, or what your results mean. I’ll help you work through it — I won’t make eligibility or funding decisions for you.</div><div class="arStarters"><button class="arChip">Why am I seeing my careers?</button><button class="arChip">Compare my saved careers</button><button class="arChip">What careers pay more than my current wage?</button><button class="arChip">Explain my Module 4 result</button><button class="arChip">Tell me about Pinal priority sectors</button></div></div><div class="arFoot"><div class="arSessionBar"><span class="arMode">Checking sign-in…</span><button type="button" class="arReset">Start new conversation</button></div><form class="arForm"><textarea aria-label="Ask Rosie a question" placeholder="Ask Rosie a BOOST or career question…"></textarea><button class="arSend" type="submit">Ask</button></form><div class="arHint">AI coaching can make mistakes. Do not share private information. Rosie cannot change your pathway, eligibility or funding status.</div></div>`;document.body.appendChild(panel);const body=panel.querySelector('.arBody'),form=panel.querySelector('.arForm'),input=panel.querySelector('textarea'),send=panel.querySelector('.arSend');const reset=panel.querySelector('.arReset'),modeLabel=panel.querySelector('.arMode'),welcome=body.querySelector('.arWelcome'),starters=body.querySelector('.arStarters'),authWelcome=welcome.innerHTML,authStarters=starters.innerHTML;
let identity=undefined,busy=false,epoch=0,subscribed=false;
function setMode(userId){
 const next=userId||null;if(identity===next)return;
 identity=next;epoch++;history.length=0;guestHistory.length=0;lastFocus=null;window.PinalGuestRosie?.clearSession('boost');
 body.querySelectorAll('.arMsg').forEach(el=>el.remove());
 modeLabel.textContent=identity?'Signed in · Personalized guidance':'Guest · General career coaching';
 welcome.innerHTML=identity?authWelcome:'<b>Hi — I’m Rosie.</b> Not sure where to begin? Tell me about your career goals, job search or what you want to learn. I can help you explore BOOST pathways and <a href="https://workshops.boostpathways.org/" target="_blank" rel="noopener noreferrer">free self-service workshops</a>. Sign in when you want guidance based on your saved journey.';
 starters.innerHTML=identity?authStarters:'<button class="arChip">Where do I start?</button><button class="arChip">Help me explore a new career</button><button class="arChip">I need help finding a job</button><button class="arChip">What free workshops are available?</button>';
}
async function getSession(){const sb=await client();if(!sb)throw Error('BOOST sign-in connection is not available. Please refresh the page.');if(!subscribed&&sb.auth.onAuthStateChange){subscribed=true;sb.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||event==='SIGNED_IN'||event==='INITIAL_SESSION'||event==='USER_UPDATED'||event==='TOKEN_REFRESHED')setMode(session?.user?.id||null);});}const result=await sb.auth.getSession();if(result.error)throw Error('Could not check your BOOST sign-in. Please try again.');const session=result.data?.session||null;if(session&&!session.user?.id)throw Error('BOOST sign-in could not be verified.');setMode(session?.user?.id||null);return session;}
launch.onclick=async()=>{panel.classList.add('open');launch.style.display='none';try{await getSession()}catch(e){modeLabel.textContent='Sign-in status unavailable';}input.focus()};
panel.querySelector('.arClose').onclick=()=>{panel.classList.remove('open');launch.style.display='flex'};
starters.addEventListener('click',e=>{const b=e.target.closest('.arChip');if(!b||busy)return;input.value=b.textContent;form.requestSubmit()});
reset.onclick=()=>{if(busy)return;epoch++;history.length=0;guestHistory.length=0;lastFocus=null;window.PinalGuestRosie?.clearSession('boost');body.querySelectorAll('.arMsg').forEach(el=>el.remove());input.value='';input.focus()};
input.maxLength=3000;
input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!busy)form.requestSubmit()}});
form.onsubmit=async e=>{
 e.preventDefault();const q=input.value.trim();if(!q||busy)return;busy=true;send.disabled=true;reset.disabled=true;input.disabled=true;
 let think=null,turnEpoch=null;
 try{
   const session=await getSession();turnEpoch=epoch;const userId=session?.user?.id||null;
   if(!session){
     const api=await guestClient();if(epoch!==turnEpoch)return;
     const payload=guestPayload(q);
     think=thinking(body,true);
     const result=await api.request({workshop:'boost',prompt:payload,conversation:true});
     if(epoch!==turnEpoch){api.clearSession('boost');return;}
     if(!result)return;
     const approved=String(result.prompt||'').trim(),edited=approved!==payload.trim();
     if(edited){guestHistory.length=0;body.querySelectorAll('.arMsg:not(.arThinking)').forEach(el=>el.remove());}
     const message=edited?approved:q;pushGuest('user',message);pushGuest('assistant',result.answer);
     think.stop();think.el.remove();think=null;addMsg(body,'user',message);
     const reply=addMsg(body,'rosie',result.answer+(result.incomplete?'\n\nResponse may be incomplete.':''));appendResourceLinks(reply,result.answer);
     modeLabel.textContent='Guest · '+(api.hasSession('boost')?'Consent active':'General career coaching');input.value='';return;
   }
   input.value='';addMsg(body,'user',q);think=thinking(body,false);const started=performance.now();
   const j=sanitizedJourney(),all=await loadOccupations();if(epoch!==turnEpoch)return;
   j.optionalPublicWorkshops={description:'Free self-service learning resources. Optional supplements, never a replacement for assigned BOOST requirements or authorization.',catalog:workshops.map(x=>({...x,url:WORKSHOP_ROOT+'#'+x.id}))};
   const rel=relevantOccupations(all,q,j);
   const res=await fetch(ENDPOINT,{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({question:q,page:PAGE_LABEL(),journey:j,occupations:rel.items,focusOccupation:rel.focus?{soc:rel.focus.soc,title:rel.focus.title}:null,history:history.slice()})});
   const data=await res.json();const wait=Math.max(0,1150-(performance.now()-started));if(wait)await new Promise(r=>setTimeout(r,wait));if(epoch!==turnEpoch)return;
   if(!res.ok)throw Error(data?.error||data?.detail||'Ask Rosie could not answer that question.');
   think.stop();think.el.remove();think=null;
   const reply=addMsg(body,'rosie',data.answer,data.mode==='evidence-preview'?'BOOST evidence preview — conversational model connection pending':null);
   if(data.mode!=='wellbeing-safety')appendResourceLinks(reply,data.answer);
   pushHistory('user',q);pushHistory('assistant',data.answer);
 }catch(err){if(turnEpoch===null||epoch===turnEpoch){addMsg(body,'system',err?.message||'Ask Rosie is temporarily unavailable.');if(!input.value)input.value=q;}}
 finally{if(think){think.stop();think.el.remove();}busy=false;send.disabled=false;reset.disabled=false;input.disabled=false;input.focus();}
};
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build,{once:true});else build();
})();
