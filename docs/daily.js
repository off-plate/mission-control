/* The yesterday review, ported from the V1 daily review (src/daily.tsx). Tasks are replanned or dropped by the
   shell; the habit, routine, slip and goal buttons write through hab.js (data-act="x_hab_yd*"), which runs the
   connector's own operations: tick_habit with day, routine_done with day, log_slip with day, set_goal_progress.
   V1 rule 4, nothing moves under his finger: the rows are frozen when the sheet opens, and each row then reads
   its state live from the data, so a marked row stays where it is and turns done. */
const YD=()=>globalThis.__mcYd||(globalThis.__mcYd={fixed:{},bumped:{},rows:null,day:null})
const CORE=()=>globalThis.__mcCore
const pad=n=>String(n).padStart(2,'0')
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`
const hm=ms=>{const d=new Date(ms);return pad(d.getHours())+':'+pad(d.getMinutes())}
const dur=m=>m<60?m+'m':Math.floor(m/60)+'h'+(m%60?' '+(m%60)+'m':'')
const KW={habit:'Habit',routine:'Routine',task:'Task',focus:'Focus'}
const wdIdx=k=>{const[y,m,d]=k.split('-').map(Number);return (new Date(y,m-1,d).getDay()+6)%7}
function dueOn(h,day){if(h.paused||h.archivedAt)return false;if(h.startedOn&&day<h.startedOn)return false;return h.frequency==='daily'||(h.frequency==='weekdays'&&wdIdx(day)<5)}
function streak(log,id,yk){const kept=new Set(log.filter(t=>t.habitId===id).map(t=>t.day));const[y,m,d]=yk.split('-').map(Number);const x=new Date(y,m-1,d);let n=0;while(kept.has(ymd(x))){n++;x.setDate(x.getDate()-1)}return n}
function periodRange(tf,key){
  if(tf==='weekly'){const[y,w]=key.split('-W').map(Number);const j=new Date(y,0,4),mon=new Date(j);mon.setDate(j.getDate()-((j.getDay()+6)%7)+(w-1)*7);const sun=new Date(mon);sun.setDate(mon.getDate()+6);return{from:ymd(mon),to:ymd(sun)}}
  if(tf==='monthly'){const[y,m]=key.split('-').map(Number);return{from:ymd(new Date(y,m-1,1)),to:ymd(new Date(y,m,0))}}
  if(tf==='quarter'){const[y,q]=key.split('-Q').map(Number);return{from:ymd(new Date(y,(q-1)*3,1)),to:ymd(new Date(y,q*3,0))}}
  const[y,h]=key.split('-H').map(Number);return h===1?{from:ymd(new Date(y,1,15)),to:ymd(new Date(y,7,14))}:{from:ymd(new Date(y,7,15)),to:ymd(new Date(y+1,1,14))}}
function daysClean(h,slips,yk){
  const last=slips.filter(s=>s.habitId===h.id).map(s=>s.day).sort().pop()
  const from=last&&h.quitSince&&last>h.quitSince?last:h.quitSince;if(!from)return null
  const[y,m,d]=from.split('-').map(Number);const[a,b,c]=yk.split('-').map(Number)
  return Math.max(0,Math.round((new Date(a,b-1,c)-new Date(y,m-1,d))/864e5))}

export function yModel(data,yk,date){
  const habits=(data.habits||[]).filter(h=>h&&h.id&&!h.archivedAt),log=(data.habitLog||[]).filter(Boolean),routines=(data.routines||[]).filter(r=>r&&r.id&&!r.archivedAt),rlog=(data.routineLog||[]).filter(Boolean)
  const slips=(data.slips||[]).filter(Boolean),ses=(data.focusSessions||[]).filter(Boolean),tasks=(data.tasks||[]).filter(t=>t&&t.id&&t.title),projects=data.projects||[]
  const whereOf=t=>(projects.find(p=>p.id===t.projectId)||{}).name||(t.space&&t.space!=='personal'?'Work':'')
  const keptIds=new Set(log.filter(t=>t.day===yk&&!(t.src||'').startsWith('auto:')).map(t=>t.habitId))
  const kept=habits.filter(h=>keptIds.has(h.id))
  const rIds=new Set(rlog.filter(r=>r.day===yk).map(r=>r.routineId)),rY=routines.filter(r=>rIds.has(r.id))
  const done=tasks.filter(t=>t.done&&t.doneAt&&ymd(new Date(t.doneAt))===yk)
  const focus=ses.filter(f=>f.day===yk),focusMin=focus.reduce((a,f)=>a+(f.minutes||0),0)
  const moments=[],seen=new Set()
  for(const t of log){if(t.day!==yk||(t.src||'').startsWith('auto:')||seen.has(t.habitId))continue
    const h=habits.find(x=>x.id===t.habitId);if(!h)continue;if(rY.some(r=>r.habitId===h.id))continue
    seen.add(t.habitId);const at=t.at?Date.parse(t.at):NaN;moments.push({key:'h'+h.id,at:isNaN(at)?null:at,title:h.name,kind:'habit'})}
  for(const r of rY)moments.push({key:'r'+r.id,at:null,title:r.title,kind:'routine'})
  for(const t of done)moments.push({key:'t'+t.id,at:Date.parse(t.doneAt),title:t.title,kind:'task',sub:whereOf(t)})
  for(const f of focus){const at=f.at?Date.parse(f.at):NaN;moments.push({key:'f'+f.id,at:isNaN(at)?null:at,title:f.label||'Focus block',kind:'focus',sub:dur(f.minutes||0)})}
  moments.sort((a,b)=>(a.at==null?1e15:a.at)-(b.at==null?1e15:b.at))
  const lit=Array(96).fill(0)
  for(const m of moments){if(m.at==null)continue;const d=new Date(m.at),q=d.getHours()*4+Math.floor(d.getMinutes()/15)
    if(m.kind==='focus'){const f=focus.find(x=>'f'+x.id===m.key),n=Math.max(1,Math.round(((f&&f.minutes)||15)/15));for(let i=0;i<n;i++)if(q-i>=0)lit[q-i]=2}else if(!lit[q])lit[q]=1}
  /* routine folders half done, then loose habits that were due and not ticked */
  const keptAll=new Set(log.filter(t=>t.day===yk).map(t=>t.habitId))
  const half=[]
  for(const r of routines){if(r.cadence!=='daily'&&r.cadence!=='prework')continue;if(r.habitId&&keptAll.has(r.habitId))continue;if(rlog.some(x=>x.routineId===r.id&&x.day===yk))continue
    const mine=habits.filter(h=>h.folderId===r.id&&!h.optional&&!h.paused);if(!mine.length)continue
    const dn=mine.filter(h=>keptAll.has(h.id)).length;if(dn<mine.length)half.push({k:'r'+r.id,name:r.title,a:dn,b:mine.length})}
  const asRoutine=new Set(half.map(x=>(routines.find(r=>'r'+r.id===x.k)||{}).habitId).filter(Boolean))
  const inFolder=new Set(half.flatMap(x=>habits.filter(h=>'r'+h.folderId===x.k).map(h=>h.id)))
  const un=habits.filter(h=>!asRoutine.has(h.id)&&!(h.folderId&&routines.some(r=>r.id===h.folderId))&&!inFolder.has(h.id)&&h.kind!=='break'&&!h.auto&&h.kind!=='measured'&&h.measure!=='amount'&&h.source!=='focus'&&!keptAll.has(h.id)&&dueOn(h,yk)).map(h=>({k:'h'+h.id,name:h.name,s:streak(log,h.id,yk)}))
  const goals=(data.goals||[]).filter(g=>{if(!g||g.closed||!(g.target>0)||g.habitId)return false;const tf=g.timeframe||'quarter',r=periodRange(tf,g.periodKey||'');return r.from<=yk&&yk<=r.to}).map(g=>{const cur=g.current||0;return{id:g.id,name:g.name,cur,target:g.target,unit:g.unit||'',pct:Math.min(100,Math.round(cur/g.target*100))}})
  const quits=habits.filter(h=>h.kind==='break'&&!h.paused&&(!h.quitSince||h.quitSince<=yk)).map(h=>({id:h.id,name:h.name,clean:daysClean(h,slips,yk),slipped:slips.some(s=>s.habitId===h.id&&s.day===yk)}))
  const due=kept.length+un.length+half.length
  return{date,done:done.map(t=>({t:t.title,w:whereOf(t)})),kept:kept.length,due,pct:due?Math.round(kept.length/due*100):100,focusMin,routines:rY.length,moments,lit,half,un,goals,quits}
}

export function yDemo(date){
  const c=CORE()
  if(c&&c.ready&&!c.live){const yk=ymd(date),r=yModel(c.blob(),yk,date),d=yDemo0(date);return{...d,half:r.half,un:r.un,goals:r.goals.length?r.goals:d.goals,quits:r.quits,kept:r.kept||d.kept,due:r.due||d.due,pct:r.due?r.pct:d.pct,demoGoals:!r.goals.length}}
  return yDemo0(date)}
function yDemo0(date){
  const mk=(h,m,t,k,s)=>({key:t,at:new Date(date.getFullYear(),date.getMonth(),date.getDate(),h,m).getTime(),title:t,kind:k,sub:s})
  const moments=[mk(7,40,'Meditation','habit'),mk(8,10,'Morning routine','routine'),mk(9,15,'Deep work block','focus','1h 30m'),mk(11,5,'Send the invoice','task','Work'),mk(13,30,'Lunch walk','habit'),mk(15,0,'Review the draft','task'),mk(16,20,'Focus block','focus','45m'),mk(21,10,'Journal','habit')]
  const lit=Array(96).fill(0);moments.forEach(m=>{const d=new Date(m.at),q=d.getHours()*4+Math.floor(d.getMinutes()/15);if(m.kind==='focus'){const n=Math.round(parseInt(m.sub)||1)*(m.sub.includes('h')?4:3);for(let i=0;i<n;i++)if(q+i<96)lit[q+i]=2}else lit[q]=1})
  return{date,done:[{t:'Send the invoice',w:'Work'},{t:'Review the draft',w:''}],kept:5,due:8,pct:63,focusMin:135,routines:1,moments,lit,half:[{k:'r1',name:'Evening routine',a:2,b:4}],un:[{k:'h1',name:'Typing test',s:3},{k:'h2',name:'Cold plunge',s:0}],goals:[{id:'g1',name:'Ship the first LinkedIn post',cur:2,target:5,unit:'posts',pct:40}],quits:[{id:'q1',name:'Late night scrolling',clean:6,slipped:false}]}
}

const big=(n)=>(Number(n)||0).toLocaleString('en-GB',{maximumFractionDigits:2}).replace(/,/g,'\u00a0')

export function yHTML(m,c){
  const {esc,I,CK,left,saidFor}=c
  const yk=ymd(m.date),st=YD(),core=CORE()
  /* a fresh open freezes the rows; while open they stay put */
  const fresh=typeof document!=='undefined'&&!document.querySelector('.dr[aria-label="Yesterday"]')
  if(fresh||st.day!==yk||!st.rows){
    let src=m
    if(core&&core.ready&&core.live){try{src=yModel(core.blob(),yk,m.date)}catch(e){}}
    st.rows={half:src.half,un:src.un,quits:src.quits,goals:src.goals,kept:src.kept,due:src.due,demoGoals:!!m.demoGoals};st.day=yk;st.fixed={};st.bumped={}}
  const R=st.rows,b=core&&core.ready?core.blob():null,live=!!b
  const logged=(id)=>live&&(b.habitLog||[]).some(t=>t&&t.habitId===id&&t.day===yk)
  const rOn=(x)=>{const id=x.k.slice(1);if(st.fixed[x.k])return true;if(!live)return false;const r=(b.routines||[]).find(r=>r&&r.id===id);return (b.routineLog||[]).some(l=>l&&l.routineId===id&&l.day===yk)||!!(r&&r.habitId&&logged(r.habitId))}
  const hOn=(x)=>!!st.fixed[x.k]||logged(x.k.slice(1))
  const slipped=(id)=>live&&(b.slips||[]).some(s=>s&&s.habitId===id&&s.day===yk)
  const gNow=(g)=>{if(!live||R.demoGoals)return g.cur;const row=(b.goals||[]).find(x=>x&&x.id===g.id);if(!row)return g.cur;try{return core.M.ops_goals.goalNow(b,row)}catch(e){return row.current||0}}
  const unTotal=R.half.length+R.un.length,fixedN=R.half.filter(rOn).length+R.un.filter(hOn).length,unLeft=unTotal-fixedN
  const pct=R.due?Math.min(100,Math.round((R.kept+fixedN)/R.due*100)):m.pct
  const d=m.date,wd=d.toLocaleDateString('en-GB',{weekday:'long'}),mo=d.toLocaleDateString('en-GB',{month:'short'})
  const open=left.filter(t=>!saidFor(t.id)).length+unLeft
  const tile=(l,v,x='')=>`<div class="drc drt g"><p class="drl">${l}</p><b class="num">${v}</b>${x}</div>`
  const rows=(a,f)=>a.map(f).join('')
  const box=(on,act,id,label)=>on?`<span class="bx on" role="checkbox" aria-checked="true" aria-label="${esc(label)}"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span>`:`<button class="bx press" role="checkbox" aria-checked="false" aria-label="${esc(label)}" data-act="${act}" data-v="${esc(id)}"></button>`
  return `<div class="dr" role="dialog" aria-modal="true" aria-label="Yesterday"><div class="drs"><div class="drw">
 <section class="drhero"><div class="drc drk g"><div><p class="drl">Yesterday</p><b class="num big">${d.getDate()}<small>${mo}</small></b><p class="drwd">${wd}</p></div><div class="drpc"><p class="drl">Habits kept</p><b class="num">${pct}<small>%</small></b><i class="bar"><u style="width:${pct}%"></u></i></div></div>
 ${tile('Finished',m.done.length)}${tile('Habits',`${R.kept+fixedN}<small>/${R.due}</small>`)}${tile('Focused',m.focusMin?dur(m.focusMin):'0m')}${tile('Routines',m.routines)}</section>
 <section class="drc g drday"><div class="drh"><p class="drl">Through the day</p><span class="drn"><b class="num">${m.moments.length}</b> ${m.moments.length===1?'thing logged':'things logged'}</span></div>
 <div class="drdots">${m.lit.map(v=>`<i class="${v===2?'f':v===1?'b':''}"></i>`).join('')}</div>
 ${m.moments.length?`<div class="drmo">${m.moments.map(x=>`<div class="drm k-${x.kind}"><span class="num">${x.at!=null?hm(x.at):''}</span><span class="dn">${esc(x.title)}</span><small>${esc(x.sub||KW[x.kind])}</small></div>`).join('')}</div>`:'<p class="sub">Nothing was logged with a time yesterday.</p>'}</section>
 <section class="drcols">
  <div class="drc g"><div class="drh"><p class="drl">Forgot to tick?</p><span class="drn num">${unLeft}<small>/${unTotal}</small></span></div>
   ${rows(R.half,x=>{const on=rOn(x);return `<div class="drr${on?' on':''}" data-k="yd-${esc(x.k)}">${box(on,'x_hab_ydr',x.k.slice(1),'I finished '+x.name)}<span class="dn">${esc(x.name)}</span>${on?'<small class="said">marked</small>':`<small class="num">${x.a}/${x.b}</small>`}</div>`})}
   ${rows(R.un,x=>{const on=hOn(x);return `<div class="drr${on?' on':''}" data-k="yd-${esc(x.k)}">${box(on,'x_hab_ydh',x.k.slice(1),'I did '+x.name)}<span class="dn">${esc(x.name)}</span>${on?'<small class="said">marked</small>':x.s>1?`<small class="num">${x.s}d</small>`:''}</div>`})}
   ${unTotal?'':'<p class="sub">Every habit was ticked.</p>'}</div>
  <div class="drc g"><div class="drh"><p class="drl">Did not get done</p><span class="drn num hot">${left.filter(t=>!saidFor(t.id)).length}</span></div>
   ${left.length?rows(left,t=>{const s=saidFor(t.id);return `<div class="drr${s?' on':''}"><span class="dn">${esc(t.t)}</span>${s?`<small class="said">${s}</small>`:`<span class="dra"><button class="pill m press yes" data-act="replan1" data-v="${t.id}">Today</button><button class="pill m press" data-act="ydkeep" data-v="${t.id}">Keep</button><button class="pill m press" data-act="yddrop" data-v="${t.id}">Drop</button></span>`}</div>`}):'<p class="sub">Nothing was left over.</p>'}
   ${left.filter(t=>!saidFor(t.id)).length>1?`<button class="pill w press drcarry" data-act="replan">Carry all ${left.filter(t=>!saidFor(t.id)).length} to today</button>`:''}</div>
  <div class="drc g"><div class="drh"><p class="drl">Goals</p><span class="drn num">${R.goals.length}</span></div>
   ${R.goals.length?rows(R.goals,g=>{const cur=gNow(g),p=Math.min(100,Math.round(cur/g.target*100)),added=st.bumped[g.id]||0;return `<div class="drg" data-k="yg-${esc(g.id)}"><div class="drgh"><span class="dn">${esc(g.name)}</span><small class="num"><b>${big(cur)}</b> of ${big(g.target)} ${esc(g.unit)}</small>${R.demoGoals?'':`<span class="dra">${added>0?`<button class="pill m press" data-act="x_hab_ydu" data-v="${esc(g.id)}">Undo</button>`:''}<button class="pill m press yes" data-act="x_hab_ydg" data-v="${esc(g.id)}" aria-label="Add 1 to ${esc(g.name)}">+1</button></span>`}</div><i class="bar"><u style="width:${p}%"></u></i></div>`}):'<p class="sub">No goal is running.</p>'}
   <div class="drh drh2"><p class="drl">Quitting</p><span class="drn num">${R.quits.length}</span></div>
   ${R.quits.length?rows(R.quits,q=>{const sl=slipped(q.id)||q.slipped||!!st.fixed['s'+q.id],cl=!!st.fixed['c'+q.id],said=sl?'slipped':cl?'clean':null
    return `<div class="drr${said?' on':''}" data-k="yq-${esc(q.id)}"><span class="dn">${esc(q.name)}</span>${q.clean!=null&&!sl?`<small class="num">${q.clean}d clean</small>`:''}${said?`<small class="said${sl?' slip':''}">${said}</small>`:`<span class="dra"><button class="pill m press yes" data-act="x_hab_ydc" data-v="${esc(q.id)}">Clean</button><button class="pill m press" data-act="x_hab_yds" data-v="${esc(q.id)}">Slipped</button></span>`}</div>`}):'<p class="sub">Nothing being quit.</p>'}</div>
 </section></div></div>
 <div class="drf"><button class="pill m press" data-act="ydclose">Not now</button><span class="sub">${open>0?open+' still open':'All answered'}</span><button class="pill w press" data-act="yddone">Done, start the day</button></div></div>`
}
