(function(root){
const day=t=>Math.floor((t+32400000)/86400000);
function init(s,now){return s.stats??={start:now,realized:0,wins:0,losses:0,flat:0,closed:0,trades:[],days:{},samples:[]}}
function realizedDays(s,now){let a=init(s,now);if(!a.realizedDays){a.realizedDays={};for(let t of a.trades||[])accumulate(a.realizedDays,t.at,t.profit);a.realizedCoverage=(a.trades||[]).length>=200?Math.min(...a.trades.map(t=>day(t.at)))+1:day(a.start||now)}return a.realizedDays}
function accumulate(days,now,profit){if(!Number.isFinite(profit))return;let d=day(now),v=days[d]??={profit:0,gain:0,loss:0,count:0};v.profit+=profit;v.gain+=Math.max(0,profit);v.loss+=Math.min(0,profit);v.count++}
function dailyRealized(s,now,n=30){let a=init(s,now),days=realizedDays(s,now),d=day(now);return Array.from({length:n},(_,i)=>{let k=d-i;return {day:k,...(days[k]||{profit:0,gain:0,loss:0,count:0}),partial:k<a.realizedCoverage}})}
function record(s,now,id,kind,profit,notional){let a=init(s,now);if(!Number.isFinite(profit))return;let days=realizedDays(s,now);accumulate(days,now,profit);for(let k of Object.keys(days))if(+k<day(now)-365)delete days[k];a.realized+=profit;a.closed++;if(profit>0)a.wins++;else if(profit<0)a.losses++;else a.flat++;a.trades.unshift({at:now,id,kind,profit,notional});a.trades=a.trades.slice(0,200)}
function snapshot(s,eq,now){let a=init(s,now);if(!Number.isFinite(eq))return;let d=day(now);if(!a.days[d])a.days[d]={open:eq,close:eq};else a.days[d].close=eq;let last=a.samples.at(-1);if(!last||now-last.at>=60000)a.samples.push({at:now,value:eq});else last.value=eq;a.samples=a.samples.slice(-720);for(let k of Object.keys(a.days))if(+k<d-90)delete a.days[k];investorProgress(s,now)}
function metrics(s,eq,now){let a=init(s,now),d=day(now),ret=v=>Number.isFinite(v)&&v>0?(eq/v-1)*100:null;return {total:ret(s.initialCapital??20000000),daily:ret(a.days[d-1]?.close??a.days[d]?.open),weekly:ret(a.days[d-7]?.close),realized:a.realized,winrate:a.closed?a.wins/a.closed*100:null}}
function allocation(s,byId,value){let out={};for(let p of s.positions){let x=byId(p.id);if(!x)continue;let k=p.kind!=='spot'?'증거금 포지션':({COM:'원자재',ETF:'ETF',KR:'국내 주식',US:'미국 주식'}[x.market]||'기타');out[k]=(out[k]||0)+Math.max(0,value(p,s.assets[p.id].p))}out['현금 및 예금']=Math.max(0,s.cash+(root.NineActions?.reserved(s)||0)+(s.deposit||0)+(s.orders||[]).filter(o=>o.side==='buy').reduce((n,o)=>n+o.qty*o.limit+(o.reservedFee||0),0));let total=Object.values(out).reduce((n,v)=>n+v,0);return Object.entries(out).filter(([k,v])=>v>0).map(([name,amount])=>({name,weight:amount/total*100})).sort((a,b)=>b.weight-a.weight)}
function localRank(storage,current,eq,now){let list=[],prefix='thehan-account-';for(let i=0;i<storage.length;i++){let k=storage.key(i);if(!k?.startsWith(prefix))continue;try{let a=root.NineSafety?.decode(storage.getItem(k))??JSON.parse(storage.getItem(k)),v=a?.stats?.samples?.at(-1);if(v&&Number.isFinite(v.value))list.push({name:k.slice(prefix.length),equity:v.value,initialCapital:a.initialCapital||1e8,at:v.at})}catch{}}list=list.filter(x=>x.name!==current);if(current)list.push({name:current,equity:eq,at:now});return list.sort((a,b)=>b.equity-a.equity)}
// G01: persistent account progression. No XP for order count or unrealized intraday gains.
const investorRanks=[[100,'전설의 투자자'],[91,'월스트리트 거물'],[71,'투자 전문가'],[51,'펀드 매니저'],[36,'자산 운용가'],[21,'전문 투자자'],[11,'개인 투자자'],[1,'초보 투자자']];
const xpThreshold=level=>100*(level-1)+5*(level-1)*(level-1);
function investorLevel(xp){let level=1;while(level<100&&xp>=xpThreshold(level+1))level++;return level}
function investorProgress(s,now){
 const p=s.investorProgress??={version:1,xp:0,lastDay:null,profitMilestones:0,activityDays:0};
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
root.NineInvestor={progress:investorProgress,level:investorLevel,threshold:xpThreshold,ranks:investorRanks};
root.NineStats={init,record,snapshot,metrics,allocation,localRank,dailyRealized};
})(typeof window==='undefined'?globalThis:window);