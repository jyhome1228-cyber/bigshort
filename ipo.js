(function(root){
'use strict';
const DAY=86400000,H=3600000, sectors=['AI','반도체','바이오','로봇','자동차','금융','에너지','방산','게임','화장품','식품','건설','통신','물류','배터리','제조','소프트웨어','유통','의료','친환경'];
const kr=['새벽','하늬','별솔','한결','다래','온새','해솔','이룸','다빛','솔결','푸른별','가람'],us=['Auralis','Veyronis','Calvexa','Nerivon','Orbelis','Solvexa','Talora','Mirevon','Elvaris','Corluma','Novaris','Zerilon'];
const krExtra=['온유','해온','누림','이솔','다온','서림','윤슬','아라','하루','가온','미온','라움','세온','이든','수림','한울','여명','소담','해밀','늘봄','다원','새론','유하','솔빛','연우','하람','온빛','마루','은솔','푸름','서하'];
const usExtra=['Averon','Belvian','Cerova','Durelis','Evaron','Fynora','Galvex','Havora','Iveron','Jovaris','Kelvora','Lioren','Mavora','Nivaris','Orelvan','Pavora','Quenora','Ravion','Selvex','Tavora','Uvelis','Valeron','Weyora','Xelaris','Yavora','Zevron'];
const suffixKR=['인텔리전스','세미콘','바이오','로보틱스','모빌리티','금융','에너지','디펜스','게임즈','뷰티','푸드','건설','텔레콤','로지스','배터리','정밀','소프트','리테일','메디컬','그린텍'];
const suffixUS=['Intelligence','Silicon','Bio','Robotics','Mobility','Capital','Energy','Defense','Games','Beauty','Foods','Construction','Telecom','Logistics','Battery','Industries','Software','Retail','Medical','Green'];
const mod=(n,m)=>((n%m)+m)%m;
function nameFor(i,m,sector){const k=sectors.indexOf(sector),pool=m==='KR'?[...kr,...krExtra]:[...us,...usExtra],j=mod(Math.floor(i/20)+i,pool.length);return m==='KR'?pool[j]+(suffixKR[k]||sector):pool[j]+' '+(suffixUS[k]||'Systems')}
function row(i,m){let sector=sectors[mod(i*7+(m==='US'?9:0),20)],tag=String(i+1).padStart(5,'0'),id=(m==='KR'?'KIPO':'UIPO')+tag;return [m,id,nameFor(i,m,sector),sector,1000+((i*7919+(m==='US'?31337:0))%99000)]}
function cleanName(name){return String(name).replace(/\s+\d{4}-\d+$/,'').replace(/\s+\d{5,}$/,'')}
function variants(id){return [id,...['L2','L3','L5','S1','S2','S3','S5'].map(k=>id+'-'+k)]}
function ensure(s,bases,now,onAdd){let a=s.actions;if(!a||!Number.isFinite(a.dailyStart))return 0;a.generated??={};a.nextGenerated??=0;let ids=new Set(bases.map(b=>b[1])),count=0;const KST=9*H,day=Math.floor((now+KST)/DAY),midnight=d=>d*DAY-KST;
function attach(b){let id=b[1];for(let k of variants(id)){let p=k===id?b[4]:10000;s.assets[k]??={p,prev:p,history:[p],volume:0,unlisted:!a.ipos[id]?.settled,per:18,pbr:1.5,short:4}}if(!ids.has(id)){bases.push(b.slice(0,4));ids.add(id);onAdd?.(b);count++}}
function times(open){return {open,close:open+5.5*H,list:open+6*H,cycleV:2}}
function migrate(p){if(!p||p.cycleV||p.settled||!p.open)return;if(p.qty>0||p.close<=now||p.announced){p.cycleV=1;return}let open=midnight(Math.floor((p.open+KST)/DAY));if(open+5.5*H<=now){p.cycleV=1;return}Object.assign(p,times(open))}
for(let p of Object.values(a.ipos))migrate(p);
for(let b of Object.values(a.generated)){b[2]=cleanName(b[2]);attach(b)}
let horizon=Math.max(0,Math.floor((now+7*DAY-a.dailyStart)/DAY)-99),limit=Math.min(horizon,a.nextGenerated+366);
while(a.nextGenerated<limit){let i=a.nextGenerated++;for(let m of ['KR','US']){let b=row(i,m),id=b[1],open=a.dailyStart+(100+i)*DAY;a.generated[id]=b;a.ipos[id]??={price:b[4],...times(open),qty:0,settled:false};attach(b)}}
// Three additional pairs each day, independent of the existing daily catalog.
for(let d=day;d<=day+6;d++){for(let slot=1;slot<=3;slot++){let open=midnight(d)+slot*6*H;if(open+5.5*H<=now)continue;for(let m of ['KR','US']){let id=(m==='KR'?'KXIPO':'UXIPO')+d+'-'+slot;if(a.ipos[id])continue;let i=(d-18000)*3+slot,b=row(i,m);b[1]=id;a.generated[id]=b;a.ipos[id]={price:b[4],...times(open),qty:0,settled:false};attach(b)}}}
return count}
function opening(id,price){let h=2166136261;for(let c of id)h=Math.imul(h^c.charCodeAt(0),16777619);let u=(h>>>0)%1000/1000,v=((h>>>10)%1000)/1000;let change=u<.12?1+v*2:u<.45?.15+v*.65:u<.75?-.05+v*.2:-(.08+v*.42);return {price:Math.max(1,Math.round(price*(1+change))),change}}
function all(s){return [...root.NineActions.catalog,...Object.values(s.actions?.generated||{})]}
root.NineIPO={row,ensure,opening,all,cleanName};
})(typeof window==='undefined'?globalThis:window);