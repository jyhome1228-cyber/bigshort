(function(root){
const day=t=>Math.floor((t+32400000)/86400000);
function init(s,now){return s.stats??={start:now,realized:0,wins:0,losses:0,flat:0,closed:0,trades:[],days:{},samples:[]}}
function realizedDays(s,now){let a=init(s,now);if(!a.realizedDays){a.realizedDays={};for(let t of a.trades||[])accumulate(a.realizedDays,t.at,t.profit);a.realizedCoverage=(a.trades||[]).length>=200?Math.min(...a.trades.map(t=>day(t.at)))+1:day(a.start||now)}return a.realizedDays}
function accumulate(days,now,profit){if(!Number.isFinite(profit))return;let d=day(now),v=days[d]??={profit:0,gain:0,loss:0,count:0};v.profit+=profit;v.gain+=Math.max(0,profit);v.loss+=Math.min(0,profit);v.count++}
function dailyRealized(s,now,n=30){let a=init(s,now),days=realizedDays(s,now),d=day(now);return Array.from({length:n},(_,i)=>{let k=d-i;return {day:k,...(days[k]||{profit:0,gain:0,loss:0,count:0}),partial:k<a.realizedCoverage}})}
function record(s,now,id,kind,profit,notional){let a=init(s,now);if(!Number.isFinite(profit))return;let days=realizedDays(s,now);accumulate(days,now,profit);for(let k of Object.keys(days))if(+k<day(now)-365)delete days[k];a.realized+=profit;a.closed++;if(profit>0)a.wins++;else if(profit<0)a.losses++;else a.flat++;a.trades.unshift({at:now,id,kind,profit,notional});a.trades=a.trades.slice(0,200)}
function snapshot(s,eq,now){let a=init(s,now);if(!Number.isFinite(eq))return;let d=day(now);if(!a.days[d])a.days[d]={open:eq,close:eq};else a.days[d].close=eq;let last=a.samples.at(-1);if(!last||now-last.at>=60000)a.samples.push({at:now,value:eq});else last.value=eq;a.samples=a.samples.slice(-720);for(let k of Object.keys(a.days))if(+k<d-90)delete a.days[k];achievementProgress(s,now,eq);leagueMark(s,now)}
function metrics(s,eq,now){let a=init(s,now),d=day(now),ret=v=>Number.isFinite(v)&&v>0?(eq/v-1)*100:null;return {total:ret(s.initialCapital??20000000),daily:ret(a.days[d-1]?.close??a.days[d]?.open),weekly:ret(a.days[d-7]?.close),realized:a.realized,winrate:a.closed?a.wins/a.closed*100:null}}
function allocation(s,byId,value){let out={};for(let p of s.positions){let x=byId(p.id);if(!x)continue;let k=p.kind!=='spot'?'증거금 포지션':({COM:'원자재',ETF:'ETF',KR:'국내 주식',US:'미국 주식'}[x.market]||'기타');out[k]=(out[k]||0)+Math.max(0,value(p,s.assets[p.id].p))}if(root.NineEstate)out['부동산']=root.NineEstate.value(s,Date.now());if(root.NineCollection)out['컬렉션']=root.NineCollection.value(s);if(root.NineFirm)out['투자회사']=root.NineFirm.value(s);out['현금 및 예금']=Math.max(0,s.cash+(root.NineActions?.reserved(s)||0)+(s.deposit||0)+(s.orders||[]).filter(o=>o.side==='buy').reduce((n,o)=>n+o.qty*o.limit+(o.reservedFee||0),0));let total=Object.values(out).reduce((n,v)=>n+v,0);return Object.entries(out).filter(([k,v])=>v>0).map(([name,amount])=>({name,weight:amount/total*100})).sort((a,b)=>b.weight-a.weight)}
function localRank(storage,current,eq,now){let list=[],prefix='thehan-account-';for(let i=0;i<storage.length;i++){let k=storage.key(i);if(!k?.startsWith(prefix))continue;try{let a=root.NineSafety?.decode(storage.getItem(k))??JSON.parse(storage.getItem(k)),v=a?.stats?.samples?.at(-1);if(v&&Number.isFinite(v.value))list.push({name:k.slice(prefix.length),equity:v.value,initialCapital:a.initialCapital||1e8,at:v.at})}catch{}}list=list.filter(x=>x.name!==current);if(current)list.push({name:current,equity:eq,at:now});return list.sort((a,b)=>b.equity-a.equity)}
// G01: persistent account progression. No XP for order count or unrealized intraday gains.
const investorRanks=[[100,'전설의 투자자'],[91,'월스트리트 거물'],[71,'투자 전문가'],[51,'펀드 매니저'],[36,'자산 운용가'],[21,'전문 투자자'],[11,'개인 투자자'],[1,'초보 투자자']];
const legacyXPThreshold=level=>100*(level-1)+5*(level-1)*(level-1);
const xpThreshold=level=>{const n=Math.max(0,level-1),early=Math.min(n,19),late=Math.max(0,n-19);return 60*early+4*early*early+212*late+10*late*late};
function investorLevel(xp){let level=1;while(level<100&&xp>=xpThreshold(level+1))level++;return level}
function investorProgress(s,now){
 const p=s.investorProgress??={version:2,xp:0,lastDay:null,profitMilestones:0,activityDays:0};
 if(p.version!==2){const xp=Math.max(0,Number.isFinite(p.xp)?p.xp:0);let level=1;while(level<100&&xp>=legacyXPThreshold(level+1))level++;const fraction=level===100?0:Math.min(1,(xp-legacyXPThreshold(level))/(legacyXPThreshold(level+1)-legacyXPThreshold(level)));p.xp=Math.max(xpThreshold(level),Math.round(xpThreshold(level)+fraction*(xpThreshold(Math.min(100,level+1))-xpThreshold(level))));p.version=2}
 const d=day(now),stats=s.stats||{},capital=Math.max(1,s.initialCapital||20000000);
 const milestones=Math.max(0,Math.floor(Math.log1p(Math.max(0,stats.realized||0)/capital)*10));
 const fresh=Math.max(0,milestones-(p.profitMilestones||0));
 if(fresh){p.xp+=fresh*80;p.profitMilestones=milestones}
 // Completed prior day only: net positive realized result and at least three sectors-independent holdings
 // are not required simultaneously. Use a capped daily reward, never a reward per trade.
 const previous=stats.realizedDays?.[d-1],completed=stats.days?.[d-1];
 if(p.lastDay!==d&&completed&&Number.isFinite(completed.open)&&Number.isFinite(completed.close)){
  p.lastDay=d;
  if(previous?.count>0&&previous.profit>0&&completed.close>=completed.open){p.xp+=60;p.activityDays=(p.activityDays||0)+1}
 }
 p.xp=Math.min(xpThreshold(100),Math.max(0,Number.isFinite(p.xp)?p.xp:0));
 const level=investorLevel(p.xp),start=xpThreshold(level),next=xpThreshold(Math.min(100,level+1));
 return {xp:p.xp,level,title:investorRanks.find(r=>level>=r[0])[1],progress:level===100?100:Math.floor((p.xp-start)/(next-start)*100),remaining:level===100?0:next-p.xp,activityDays:p.activityDays||0};
}
// G02: stable achievement IDs and permanent unlocks; no cash or XP inflation.
const achievementGroups=[
 ['profit','수익 기록','원',[1e5,5e5,1e6,3e6,5e6,1e7,3e7,5e7,1e8,5e8]],
 ['net','자산 성장','원',[21e6,25e6,30e6,50e6,75e6,1e8,2e8,5e8,1e9,2e9]],
 ['wins','수익 거래','회',[1,3,5,10,20,30,50,100,200,500]],
 ['level','투자자 성장','레벨',[2,5,10,15,21,36,51,71,91,100]],
 ['days','성공적인 투자일','일',[1,3,7,14,30,60,90,180,270,365]],
 ['diverse','분산 보유','종목',[2,3,5,7,10,15,20,30,40,50]],
 ['deposit','예금 자산','원',[1e5,5e5,1e6,3e6,5e6,1e7,3e7,5e7,1e8,5e8]],
 ['watch','관심 기업 발굴','종목',[1,3,5,10,15,20,30,40,50,100]],
 ['dailyGain','하루 확정 수익','원',[1e4,5e4,1e5,3e5,5e5,1e6,3e6,5e6,1e7,5e7]],
 ['risk','손실 회복 기록','원',[1e4,5e4,1e5,3e5,5e5,1e6,3e6,5e6,1e7,5e7]]
];
function achievementProgress(s,now,eq){
 const a=s.achievements??={version:1,unlocked:{},lossPeak:0,recoveryPeak:0};
 const st=s.stats||{},p=investorProgress(s,now),realized=Number.isFinite(st.realized)?st.realized:0;
 a.lossPeak=Math.min(a.lossPeak||0,realized);
 if(a.lossPeak<0)a.recoveryPeak=Math.max(a.recoveryPeak||0,Math.min(-a.lossPeak,Math.max(0,realized-a.lossPeak)));
 const ids=new Set((s.positions||[]).filter(v=>v.kind==='spot'&&v.qty>0&&s.assets?.[v.id]&&!s.assets[v.id].dead).map(v=>v.id.replace(/-(?:L[235]|S[1235])$/,'')));
 const values={profit:realized,net:eq,wins:st.wins||0,level:p.level,days:p.activityDays,diverse:ids.size,deposit:s.deposit||0,watch:new Set((s.watch||[]).map(id=>id.replace(/-(?:L[235]|S[1235])$/,''))).size,dailyGain:Math.max(0,...Object.values(st.realizedDays||{}).map(x=>x.profit||0)),risk:a.recoveryPeak||0};
 const rows=achievementGroups.flatMap(([key,group,unit,targets])=>targets.map((target,i)=>{
 const id=key+':'+(i+1),value=Math.max(0,Number.isFinite(values[key])?values[key]:0);
 if(value>=target&&!Object.hasOwn(a.unlocked,id))a.unlocked[id]=now;
 return {id,key,group,unit,target,value,done:Object.hasOwn(a.unlocked,id)};
 }));
 return {rows,done:rows.filter(r=>r.done).length,total:rows.length};
}
// G03: KST daily/weekly missions with bounded, idempotent XP claims.
const missionDefs=[
 ['daily','research','기업 3곳 살펴보기',3,20,'기업'],
 ['daily','diverse','서로 다른 기초자산 3개 보유',3,20,'종목'],
 ['daily','cash','순자산의 10% 이상 현금 유지',10,15,'%'],
 ['daily','watch','관심 종목 3개 확인',3,15,'종목'],
 ['weekly','research','기업 15곳 살펴보기',15,80,'기업'],
 ['weekly','diverse','서로 다른 기초자산 5개 보유',5,60,'종목'],
 ['weekly','days','3일 동안 투자 활동 확인',3,60,'일'],
 ['weekly','consistent','5일 동안 기업 분석하기',5,100,'일'],
 ['weekly','balancedDays','3일 동안 현금 비중 15% 이상 유지하며 기업 분석',3,90,'일'],
 ['weekly','profit','완료된 하루의 순실현수익 흑자 2회',2,80,'일']
];
// F02: deterministic daily challenge rotation, no cash rewards or forced trades.
const dailyChallenges=[
 ['research','오늘의 기업 탐방 · 기업 5곳 살펴보기',5,25,'기업'],
 ['watch','관심 기업 점검 · 관심 종목 4곳 확인',4,25,'종목'],
 ['cash','현금 관리 · 순자산의 20% 이상 유지',20,25,'%'],
 ['research','시장 탐색 · 기업 7곳 살펴보기',7,30,'기업'],
 ['watch','나의 관심 목록 · 관심 종목 5곳 확인',5,30,'종목'],
 ['cash','안정적인 자금 관리 · 현금 비중 15% 유지',15,25,'%'],
 ['research','새로운 투자 후보 · 기업 6곳 살펴보기',6,30,'기업']
];
function dailyChallenge(d){return dailyChallenges[((d%7)+7)%7]}
const week=d=>d-((d+3)%7+7)%7;
const seasonThemes=[['기업 탐방 시즌','research',25,120,'기업'],['관심 기업 연구 시즌','watch',10,120,'종목'],['균형 투자 시즌','cash',25,100,'%'],['시장 관찰 시즌','days',4,120,'일']];
function seasonTheme(w){return seasonThemes[((Math.floor(w/7)%seasonThemes.length)+seasonThemes.length)%seasonThemes.length]}
function missionPeriod(s,now){const d=day(now),w=week(d),m=s.missionProgress??={version:1};
 if(!m.daily||m.daily.key!==d)m.daily={key:d,seen:[],claimed:{}};
 m.daily.seen=Array.isArray(m.daily.seen)?m.daily.seen:[];m.daily.claimed??={};
 if(!m.weekly||m.weekly.key!==w)m.weekly={key:w,seen:[],days:[],claimed:{}};
 m.weekly.seen=Array.isArray(m.weekly.seen)?m.weekly.seen:[];m.weekly.days=Array.isArray(m.weekly.days)?m.weekly.days:[];m.weekly.claimed??={};m.weekly.researchDays=Array.isArray(m.weekly.researchDays)?m.weekly.researchDays.filter(k=>Number.isInteger(k)&&k>=w&&k<=d):[];m.weekly.balancedDays=Array.isArray(m.weekly.balancedDays)?m.weekly.balancedDays.filter(k=>Number.isInteger(k)&&k>=w&&k<=d):[];
 return m;
}
function missionVisit(s,id,now){if(typeof id!=='string'||!id)return;const m=missionPeriod(s,now);for(const p of [m.daily,m.weekly])if(p.seen.length<100&&!p.seen.includes(id))p.seen.push(id);const d=day(now);if(!m.weekly.researchDays.includes(d))m.weekly.researchDays.push(d)}
function missionRows(s,now,eq){const m=missionPeriod(s,now),d=day(now),w=week(d),ids=new Set((s.positions||[]).filter(p=>p.kind==='spot'&&p.qty>0&&s.assets?.[p.id]&&!s.assets[p.id].dead).map(p=>p.id.replace(/-(?:L[235]|S[1235])$/,'')));
 if(!m.weekly.days.includes(d))m.weekly.days.push(d);if(m.weekly.researchDays.includes(d)&&eq>0&&Math.max(0,s.cash||0)/eq>=.15&&!m.weekly.balancedDays.includes(d))m.weekly.balancedDays.push(d);
 const watch=new Set(s.watch||[]),positive=Object.entries(s.stats?.realizedDays||{}).filter(([k,v])=>+k>=w&&+k<d&&v.profit>0).length;
 const [metric,title,target,xp,unit]=dailyChallenge(d),[seasonTitle,seasonMetric,seasonTarget,seasonXP,seasonUnit]=seasonTheme(w),defs=[...missionDefs,['daily','challenge',title,target,xp,unit],['weekly','season',seasonTitle,seasonTarget,seasonXP,seasonUnit]];
 return defs.map(([period,key,title,target,xp,unit])=>{const p=m[period],value=({research:p.seen.length,diverse:ids.size,cash:eq>0?Math.floor(Math.max(0,s.cash||0)/eq*100):0,watch:p.seen.filter(id=>watch.has(id)).length,days:m.weekly.days.length,consistent:m.weekly.researchDays.length,balancedDays:m.weekly.balancedDays.length,profit:positive})[key==='challenge'?metric:key==='season'?seasonMetric:key]||0;return {id:period+':'+key,period,title,target,xp,unit,value,done:value>=target,claimed:!!p.claimed[key],challenge:key==='challenge',season:key==='season'}})}
function missionClaim(s,id,now,eq){if(s.personal?.pending)return 0;const row=missionRows(s,now,eq).find(r=>r.id===id);if(!row||!row.done||row.claimed)return 0;const m=missionPeriod(s,now),key=id.split(':')[1];m[row.period].claimed[key]=true;investorProgress(s,now);s.investorProgress.xp=Math.min(xpThreshold(100),s.investorProgress.xp+row.xp);return row.xp}
root.NineMissions={rows:missionRows,visit:missionVisit,claim:missionClaim,period:missionPeriod};
root.NineAchievements={progress:achievementProgress,groups:achievementGroups};
root.NineInvestor={progress:investorProgress,level:investorLevel,threshold:xpThreshold,ranks:investorRanks};
// G04: independent practice league. No transfers to/from the primary account.
// Seasons begin Monday midnight KST. Expired portfolios are not repriced with future quotes.
const leagueCapital=20000000,leagueRanks=['브론즈','실버','골드','플래티넘','다이아몬드','마스터'];
function leagueKey(now){return week(day(now))}
function leagueEquity(l,assets){return l.cash+Object.entries(l.holdings).reduce((n,[id,h])=>{const a=assets[id],p=a?.dead?(a.terminalPrice??0):a?.commonAvailable===false?undefined:a?.p;return n+h.qty*(Number.isFinite(p)&&p>=0?p:h.lastPrice)},0)}
function leagueView(s,now){const l=s.league;if(!l?.active)return null;return { ...l.active, expired:leagueKey(now)!==l.active.key, tier:leagueRanks[l.tier||0], history:l.history||[]}}
function leagueMark(s,now){const l=s.league?.active;if(!l||leagueKey(now)!==l.key)return;for(const [id,h] of Object.entries(l.holdings)){const a=s.assets?.[id],p=a?.dead?(a.terminalPrice??0):a?.commonAvailable===false?undefined:a?.p;if(Number.isFinite(p)&&p>=0)h.lastPrice=p}l.lastEquity=leagueEquity(l,s.assets||{});l.markedAt=now}
function leagueJoin(s,now){
 const g=s.league??={version:1,tier:0,history:[],active:null},key=leagueKey(now);
 if(s.personal?.pending||g.active?.key===key)return false;
 if(g.active){const l=g.active,rate=l.lastEquity/leagueCapital-1;
 // Only recorded participation qualifies for promotion; stale/incomplete season cannot promote.
 const complete=l.markedAt>=(l.key+7)*86400000-32400000-3600000&&l.trades>0;
 const delta=complete?(rate>=.05?1:rate<=-.05?-1:0):0;
 g.tier=Math.max(0,Math.min(5,g.tier+delta));g.history.unshift({key:l.key,rate,tier:g.tier,complete});g.history=g.history.slice(0,52);
 }
 g.active={key,joinedAt:now,cash:leagueCapital,holdings:{},trades:0,lastEquity:leagueCapital,markedAt:now};return true;
}
function leagueTrade(s,id,side,qty,now){
 const l=s.league?.active,a=s.assets?.[id];
 if(s.personal?.pending||!l||l.key!==leagueKey(now)||!a||a.dead||a.unlisted||!Number.isSafeInteger(qty)||qty<=0||!['buy','sell'].includes(side)||!Number.isFinite(a.p)||a.p<=0)return false;
 const price=a.p*(side==='buy'?1.0015:.9985),gross=price*qty,fee=Math.ceil(gross*.00015),h=l.holdings[id];
 if(!Number.isFinite(gross)||gross>1e12)return false;
 if(side==='buy'){if(gross+fee>l.cash||(!h&&Object.keys(l.holdings).length>=30))return false;l.cash-=gross+fee;l.holdings[id]={qty:(h?.qty||0)+qty,lastPrice:a.p}}
 else{if(!h||h.qty<qty||gross<fee)return false;l.cash+=gross-fee;h.qty-=qty;if(!h.qty)delete l.holdings[id]}
 l.trades++;leagueMark(s,now);return true;
}
root.NineLeague={capital:leagueCapital,ranks:leagueRanks,key:leagueKey,view:leagueView,join:leagueJoin,trade:leagueTrade,mark:leagueMark};
// G05: cosmetic profile customization, unlocked from permanent achievements.
const honorTitles=[['starter','첫걸음',null],['profit','수익의 달인','profit:5'],['wealth','자산 설계자','net:6'],['wins','승부사','wins:5'],['level','투자의 달인','level:5'],['days','꾸준한 투자자','days:5'],['diverse','균형의 설계자','diverse:5'],['deposit','현금의 지배자','deposit:5'],['watch','기업 탐험가','watch:5'],['dailyGain','시장의 기회','dailyGain:5'],['risk','다시 일어서는 자','risk:5']];
const honorStyles=['선택 안 함','가치 투자','성장 투자','분산 투자','배당 투자','단기 투자','장기 투자'];
function honorView(s){
 const p=s.investorHonor??={version:1,title:'starter',badges:[],style:0},unlocked=s.achievements?.unlocked||{};
 const titles=honorTitles.map(([id,name,requires])=>({id,name,requires,available:requires===null||Object.hasOwn(unlocked,requires)}));
 const badges=achievementGroups.flatMap(([key,group,unit,targets])=>targets.map((target,i)=>({id:key+':'+(i+1),name:group+' '+(i+1),available:Object.hasOwn(unlocked,key+':'+(i+1))}))).filter(b=>b.available);
 return {titles,badges,title:titles.find(t=>t.id===p.title&&t.available)||titles[0],selected:badges.filter(b=>(p.badges||[]).includes(b.id)).slice(0,3),style:honorStyles[p.style]||honorStyles[0],styleIndex:honorStyles[p.style]?p.style:0};
}
function honorSet(s,kind,value){
 const v=honorView(s),p=s.investorHonor;
 if(kind==='title'){if(!v.titles.some(t=>t.id===value&&t.available))return false;p.title=value;return true}
 if(kind==='badge'){if(!v.badges.some(b=>b.id===value))return false;const ids=v.selected.map(b=>b.id);if(ids.includes(value))p.badges=ids.filter(id=>id!==value);else{if(ids.length>=3)return false;p.badges=[...ids,value]}return true}
 if(kind==='style'){const n=Number(value);if(!Number.isInteger(n)||n<0||n>=honorStyles.length)return false;p.style=n;return true}
 return false;
}
root.NineHonor={view:honorView,set:honorSet,styles:honorStyles};
// G06: fictional property market, deterministic daily prices and capped offline settlement.
const estateCatalog=[
 {id:'parking',name:'소형 주차 공간',price:12000000,level:2,rent:.00025,cost:.00009,vacancy:.20,vol:.006},
 {id:'studio',name:'원룸',price:50000000,level:1,rent:.00035,cost:.00008,vacancy:.12,vol:.008},
 {id:'office',name:'오피스텔',price:120000000,level:5,rent:.00038,cost:.00010,vacancy:.16,vol:.010},
 {id:'apartment',name:'아파트',price:350000000,level:10,rent:.00025,cost:.00006,vacancy:.08,vol:.009},
 {id:'retail',name:'상가',price:700000000,level:20,rent:.00045,cost:.00015,vacancy:.24,vol:.014},
 {id:'tower',name:'빌딩',price:2000000000,level:35,rent:.00050,cost:.00018,vacancy:.20,vol:.012}
];
const estateBy=id=>estateCatalog.find(x=>x.id===id);
function estateHash(id,d,salt){let h=2166136261;for(const c of id+'|'+d+'|'+salt)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)/4294967296}
function estateQuote(id,d){const x=estateBy(id);if(!x)return 0;const month=Math.floor(d/30),phase=d-month*30;const a=(estateHash(id,month,'cycle')-.5)*.20,b=(estateHash(id,month+1,'cycle')-.5)*.20;return Math.round(x.price*(1+a+(b-a)*phase/30+(estateHash(id,d,'price')-.5)*x.vol)/10000)*10000}
function estateInit(s){return s.realEstate??={version:1,seq:0,holdings:[],income:0,expenses:0,history:[]}}
function estateValue(s,now){return (s.realEstate?.holdings||[]).reduce((n,h)=>n+estateQuote(h.type,day(now)),0)}
// E06: settle each day in chronological order; recover overdue maintenance from available cash.
function estateOccupancy(id,d){let h=Math.floor(estateHash(id,d,'occupancy')*4294967296)>>>0;h=Math.imul(h^(h>>>16),0x85ebca6b);h=Math.imul(h^(h>>>13),0xc2b2ae35);return ((h^(h>>>16))>>>0)/4294967296}
function estateSettle(s,now){const e=s.realEstate;if(!e||!Number.isFinite(s.cash))return 0;const d=day(now);let net=0;
 for(let k=d-29;k<=d;k++){
  const due=[];
  for(const h of e.holdings){const x=estateBy(h.type);if(!x||k<=h.settledDay)continue;const p=estateQuote(h.type,k-1),rent=estateOccupancy(h.type+':'+h.id,k)>=x.vacancy?Math.round(p*x.rent):0,cost=Math.round(p*x.cost);
   s.cash+=rent;e.income+=rent;net+=rent;h.arrears=(h.arrears||0)+cost;h.settledDay=k;due.push(h);}
  for(const h of due){const payable=Math.min(h.arrears,Math.max(0,s.cash));s.cash-=payable;e.expenses+=payable;h.arrears-=payable;net-=payable;}
 }
 return net;
}
function estateDebt(s){return (s.realEstate?.holdings||[]).reduce((n,h)=>n+(h.arrears||0),0)}
function estateBuy(s,id,now){const x=estateBy(id);if(!x||s.personal?.pending)return false;const e=estateInit(s),p=estateQuote(id,day(now)),fee=Math.ceil(p*.02);if(investorProgress(s,now).level<x.level||e.holdings.length>=20||!Number.isFinite(s.cash)||s.cash<p+fee)return false;s.cash-=p+fee;e.holdings.push({id:++e.seq,type:id,cost:p+fee,boughtAt:now,settledDay:day(now),arrears:0});e.history.unshift({at:now,type:'buy',name:x.name,amount:p+fee});e.history=e.history.slice(0,100);return true}
function estateSell(s,id,now){const e=s.realEstate,h=e?.holdings.find(h=>h.id===id);if(!h||s.personal?.pending)return false;const p=estateQuote(h.type,day(now)),net=p-Math.ceil(p*.02)-(h.arrears||0);if(!Number.isFinite(net)||s.cash+net<0)return false;s.cash+=net;e.holdings=e.holdings.filter(v=>v.id!==id);e.history.unshift({at:now,type:'sell',name:estateBy(h.type).name,amount:net});e.history=e.history.slice(0,100);return true}
root.NineEstate={catalog:estateCatalog,quote:estateQuote,day,value:estateValue,debt:estateDebt,settle:estateSettle,buy:estateBuy,sell:estateSell};
// G07: fixed-price fictional collectibles; resale discount prevents round-trip gains.
const collectibleCatalog=[
 ['starter01','미니어처 클래식카','자동차',150000,1,.60],['starter02','빈티지 쿼츠','시계',250000,1,.60],['starter03','소형 아트 프린트','미술품',100000,1,.60],['starter04','레트로 필름 카메라','희귀품',200000,1,.60],
 ['car01','시티 쿠페','자동차',30000000,1,.65],['car02','그랜드 투어러','자동차',80000000,5,.65],['car03','벨로체 GT','자동차',200000000,15,.68],['car04','오로라 하이퍼카','자동차',900000000,35,.70],
 ['watch01','클래식 오토매틱','시계',5000000,1,.70],['watch02','문페이즈 크로노','시계',20000000,5,.72],['watch03','그랜드 컴플리케이션','시계',90000000,20,.75],['watch04','아틀리에 넘버 원','시계',300000000,40,.78],
 ['art01','블루 스터디','미술품',10000000,1,.65],['art02','빛의 구조','미술품',50000000,10,.70],['art03','오리진 No. 9','미술품',200000000,25,.75],['art04','무한의 정원','미술품',800000000,45,.78],
 ['rare01','빈티지 카메라','희귀품',3000000,1,.65],['rare02','한정판 디자인 체어','희귀품',15000000,5,.68],['rare03','헤리티지 레코드','희귀품',60000000,15,.72],['rare04','나인스톡 골드 트로피','희귀품',500000000,50,.75]
].map(([id,name,category,price,level,resale])=>({id,name,category,price,level,resale}));
const collectibleBy=id=>collectibleCatalog.find(x=>x.id===id);
function collectionInit(s){return s.collection??={version:1,owned:[],display:[],history:[]}}
function collectionResale(id){const x=collectibleBy(id);return x?Math.floor(x.price*x.resale):0}
function collectionValue(s){return [...new Set(s.collection?.owned||[])].reduce((n,id)=>n+collectionResale(id),0)}
function collectionView(s){const c=s.collection||{owned:[],display:[],history:[]};return {owned:c.owned.filter(id=>!!collectibleBy(id)),display:c.display.filter(id=>c.owned.includes(id)&&collectibleBy(id)).slice(0,3),value:collectionValue(s),history:c.history}}
function collectionBuy(s,id,now){const x=collectibleBy(id),c=collectionInit(s);if(!x||s.personal?.pending||c.owned.includes(id)||!Number.isFinite(s.cash)||s.cash<x.price||investorProgress(s,now).level<x.level)return false;s.cash-=x.price;c.owned.push(id);c.history.unshift({id,side:'buy',amount:x.price,at:now});c.history=c.history.slice(0,100);return true}
function collectionSell(s,id,now){const c=s.collection;if(!collectibleBy(id)||!c?.owned.includes(id)||s.personal?.pending||!Number.isFinite(s.cash))return false;const amount=collectionResale(id);s.cash+=amount;c.owned=c.owned.filter(v=>v!==id);c.display=c.display.filter(v=>v!==id);c.history.unshift({id,side:'sell',amount,at:now});c.history=c.history.slice(0,100);return true}
function collectionToggle(s,id){const c=s.collection;if(!collectibleBy(id)||!c?.owned.includes(id))return false;if(c.display.includes(id)){c.display=c.display.filter(v=>v!==id);return true}if(c.display.length>=3)return false;c.display.push(id);return true}
root.NineCollection={catalog:collectibleCatalog,view:collectionView,value:collectionValue,resale:collectionResale,buy:collectionBuy,sell:collectionSell,toggle:collectionToggle};
// G08: fictional investment firm, wholly owned; capital is not counted twice.
const firmStart=100000000,firmFee=1000000,firmLevels=[
 {name:'소형 투자회사',capital:1e8,office:0,staff:2,cost:10000},
 {name:'전문 운용사',capital:5e8,office:10000000,staff:5,cost:100000},
 {name:'중견 운용사',capital:5e9,office:50000000,staff:10,cost:700000},
 {name:'대형 투자회사',capital:1e10,office:100000000,staff:20,cost:1500000}
],firmStrategies=[
 {id:'defensive',name:'안정형',exposure:.25,vol:.003},
 {id:'balanced',name:'균형형',exposure:.55,vol:.006},
 {id:'growth',name:'성장형',exposure:.85,vol:.012}
];
function firmValue(s){return Math.max(0,s.investmentFirm?.capital||0)}
function firmFound(s,name,now){name=typeof name==='string'?name.trim():'';if(s.investmentFirm||s.personal?.pending||!name||name.length>20||/[<>\x00-\x1f]/.test(name)||!Number.isFinite(s.cash)||s.cash<firmStart+firmFee||investorProgress(s,now).level<20)return false;s.cash-=firmStart+firmFee;s.investmentFirm={version:1,name,capital:firmStart,contributed:firmStart,withdrawn:0,office:0,staff:0,strategy:'balanced',settledDay:day(now),profit:0,expenses:0,history:[]};return true}
function firmLog(f,entry){f.history.unshift(entry);f.history=f.history.slice(0,60)}
function firmSettle(s,now,marketRate=0){const f=s.investmentFirm,d=day(now);if(!f||d<=f.settledDay)return false;const strategy=firmStrategies.find(x=>x.id===f.strategy)||firmStrategies[1],office=firmLevels[f.office]||firmLevels[0];const from=Math.max(f.settledDay+1,d-29);for(let k=from;k<=d;k++){const utilization=Math.min(1,Math.max(0,f.staff/Math.max(1,office.staff)));const shock=(estateHash('firm:'+f.name,k,'return')-.5)*2*strategy.vol*(1-.25*utilization);const dailyMarket=(estateHash('firm-market',k,'return')-.5)*.04;const rate=Math.max(-.04,Math.min(.04,shock+dailyMarket*strategy.exposure));const pnl=Math.round(f.capital*rate),cost=Math.min(Math.max(0,f.capital+pnl),office.cost+f.staff*120000);f.capital=Math.max(0,f.capital+pnl-cost);f.profit+=pnl;f.expenses+=cost;firmLog(f,{day:k,pnl,cost,capital:f.capital});}f.settledDay=d;return true}
function firmAction(s,action,value,now){const f=s.investmentFirm;if(!f||s.personal?.pending||f.settledDay!==day(now))return false;const office=firmLevels[f.office];if(action==='strategy'){if(!firmStrategies.some(x=>x.id===value))return false;f.strategy=value;return true}
 if(action==='hire'){if(f.staff>=office.staff||f.capital<1000000)return false;f.capital-=1000000;f.expenses+=1000000;f.staff++;return true}
 if(action==='fire'){if(!f.staff||f.capital<500000)return false;f.capital-=500000;f.expenses+=500000;f.staff--;return true}
 if(action==='expand'){const next=firmLevels[f.office+1];if(!next||f.capital<next.capital+next.office)return false;f.capital-=next.office;f.expenses+=next.office;f.office++;return true}
 if(action==='deposit'||action==='withdraw'){const n=Number(value);if(!Number.isSafeInteger(n)||n<=0||n>1e12)return false;if(action==='deposit'){if(!Number.isFinite(s.cash)||s.cash<n||f.capital+n>1e12)return false;s.cash-=n;f.capital+=n;f.contributed+=n}else{if(f.capital-n<Math.max(100000000,office.cost*30+f.staff*120000*30))return false;f.capital-=n;s.cash+=n;f.withdrawn+=n}return true}return false}
root.NineFirm={start:firmStart,fee:firmFee,levels:firmLevels,strategies:firmStrategies,value:firmValue,found:firmFound,settle:firmSettle,action:firmAction};
root.NineStats={init,record,snapshot,metrics,allocation,localRank,dailyRealized};
})(typeof window==='undefined'?globalThis:window);