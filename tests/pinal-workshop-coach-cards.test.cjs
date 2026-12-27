const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Element{
 constructor(tag){this.tag=tag;this.className='';this.dataset={};this.style={};this.children=[];this.textContent='';this.parent=null}
 append(...children){for(const c of children){c.parent=this;this.children.push(c)}}
 remove(){if(this.parent){this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null}}
 replaceWith(e){const p=this.parent,i=p.children.indexOf(this);p.children[i]=e;e.parent=p;this.parent=null}
 querySelectorAll(sel){const matches=e=>sel==='article.person'?e.tag==='article'&&e.className.includes('person'):sel.startsWith('.')?e.className.split(' ').includes(sel.slice(1)):sel==='[data-workshop-phase]'?'workshopPhase'in e.dataset:sel==='[data-workshop-assign]'?'workshopAssign'in e.dataset:sel==='[data-assign]'?'assign'in e.dataset:e.tag===sel;return this.children.flatMap(e=>[...(matches(e)?[e]:[]),...e.querySelectorAll(sel)])}
 querySelector(sel){return this.querySelectorAll(sel)[0]||null}
 allText(){return [this.textContent,...this.children.map(c=>c.allText())].join(' ')}
}
test('conditionally shows inline module cards and refreshes on board updates',async()=>{
 const grid=new Element('div'),cardA=new Element('article'),cardB=new Element('article');
 for(const [card,journey] of [[cardA,'A'],[cardB,'B']]){card.className='person';const select=new Element('select');select.dataset.assign=journey;const right=new Element('div');right.className='right';const phases=new Element('div');phases.className='boostCoachPhases';const pathway=new Element('section');pathway.textContent='Ready 2 Work';phases.append(pathway);card.append(select,right,phases);grid.append(card)}
 let rows=[{journey_id:'A',workshop:'resume',assigned_at:'2026-12-27T12:00:00Z',due_date:'2026-12-31',section_mask:15,started_at:'2026-12-27T12:00:00Z'}],calls=0,currentToken='staff';
 const signOut=new Element('button');signOut.addEventListener=()=>{};
 const document={getElementById:id=>id==='grid'?grid:id==='signOut'?signOut:null,querySelector:sel=>sel==='#grid article.person'?cardA:null,createElement:tag=>new Element(tag),addEventListener(){},hidden:false};
 const window={PINAL_BOOST_CONFIG:{url:'https://test.invalid',key:'mock'},addEventListener(){}};
 const context={document,window,localStorage:{getItem:()=>currentToken},MutationObserver:class{observe(){}},setInterval(){},AbortSignal,fetch:async()=>{calls++;return {ok:true,json:async()=>({assignments:rows,next_cursor:null})}},console,Intl,Date};
 vm.createContext(context);vm.runInContext(fs.readFileSync('assets/js/pinal-workshop-coach.js','utf8'),context);
 await new Promise(setImmediate);
 const phase=cardA.querySelector('[data-workshop-phase]');assert(phase);assert.equal(cardB.querySelector('[data-workshop-phase]'),null);assert.match(phase.allText(),/Assigned Workshops · Supplemental Learning/);assert.match(phase.allText(),/In progress.*4 of 7.*Dec 31, 2026/);assert.equal(phase.querySelector('.module').className,'module workshop-in-progress');assert.equal(cardA.querySelector('.boostCoachPhases').children.at(-1),phase);assert.equal(calls,1);
 rows=[{...rows[0],section_mask:127,completed_at:'2026-12-27T15:00:00Z'},{journey_id:'A',workshop:'interviews',section_mask:0,assigned_at:'2026-12-27T12:00:00Z'}];await window.PinalWorkshopCoach.refresh();let updated=cardA.querySelector('[data-workshop-phase]');assert.match(updated.allText(),/Completed.*7 of 7/);assert.match(updated.allText(),/Interviews 101.*Not started.*0 of 8/);assert.equal(updated.querySelectorAll('.module').length,2);
 rows=[];await window.PinalWorkshopCoach.refresh();assert.equal(cardA.querySelector('[data-workshop-phase]'),null);assert(cardA.querySelector('[data-workshop-assign]'));
});
