'use strict';
// B04: reproducible paper portfolios using the production deterministic market modules.
// Signals use only completed previous-day closes; entries and exits use the next session's quotes.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const c=vm.createContext({console,TextEncoder,TextDecoder});c.window=c;
for(const name of ['companies','economy','corporate','commodities','market','finance','actions','capital','calendar','ipo','catalog','trading','deterministic-market-clock','deterministic-market-prices','deterministic-market-news','deterministic-market-products'])vm.runInContext(fs.readFileSync(path.join(__dirname,name+'.js'),'utf8'),c,{filename:name+'.js'});
const pending=new Set(c.NineActions.dailyCatalog.map(b=>b[1])),bases=c.NineCatalog.create().filter(b=>['KR','US'].includes(b[0])&&!pending.has(b[1])&&!/^[KU]X?IPO/.test(b[1])).sort((a,b)=>a[1].localeCompare(b[1]));
const clock=c.NineDeterministicClock,market=c.ThehanMarket,raw=c.NineDeterministicPrices(clock,market),news=c.NineDeterministicNews(clock,raw,market,c.ThehanCorporate,c.ThehanEconomy,c.NineCalendar,bases);
raw.setEventSource(news.priceEvents);
const cache=new Map(),cached=(key,fn)=>{if(cache.has(key))return cache.get(key);const value=fn();cache.set(key,value);return value},prices={...raw,closingAnchor(b,d){return cached('c:'+b[1]+':'+d,()=>raw.closingAnchor(b,d))},daily(b,d){return cached('d:'+b[1]+':'+d,()=>raw.daily(b,d))}};
const products=c.NineDeterministicProducts(clock,prices,market,bases),D=86400000,K=32400000,START=Date.UTC(2026,11,8)-K;
const days=Number(process.env.DAYS||30),hold=Number(process.env.HOLD_DAYS||5),capital=20000000,slippage=.0015;
assert(Number.isSafeInteger(days)&&days>=2&&days<=365&&Number.isSafeInteger(hold)&&hold>=1&&hold<=days);
const strategies=['dip','momentum','diversified','growth','leveraged','inverse'],results=Object.fromEntries(strategies.map(k=>[k,[]]));
const close=(b,d)=>prices.closingAnchor(b,d),rate=(b,d,n)=>close(b,d-1)/close(b,d-1-n)-1;
function select(d){
 const rows=bases.map(b=>({b,r:rate(b,d,1),week:rate(b,d,5),quality:market.profile(b).growth}));
 const sorted=(fn)=>rows.slice().sort((a,b)=>fn(a,b)||a.b[1].localeCompare(b.b[1]));
 const dip=sorted((a,b)=>a.r-b.r).filter(x=>x.r<=-.05).slice(0,5);
 const momentum=sorted((a,b)=>b.week-a.week).filter(x=>x.week>0).slice(0,5);
 const growth=sorted((a,b)=>b.quality-a.quality).slice(0,5);
 const sectors=new Set(),diversified=rows.filter(x=>{if(sectors.has(x.b[3]))return false;sectors.add(x.b[3]);return true}).slice(0,5);
 const ids=x=>x.map(v=>v.b[1]);return {dip:ids(dip),momentum:ids(momentum),growth:ids(growth),diversified:ids(diversified),leveraged:ids(dip).map(id=>id+'-L5'),inverse:ids(momentum).map(id=>id+'-S5')};
}
function trade(id,entry,exit,budget){
 const base=bases.find(v=>v[1]===id.replace(/-[LS][1235]$/,''));
 if(!base)return {net:budget,traded:false,wiped:false};
 // Advance to the next active market minute, bounded to one calendar day.
 const nextActive=t=>{for(let n=0;n<1440;n++,t+=60000)if(market.session(base[0],t))return t;return null};
 entry=nextActive(entry);exit=nextActive(exit);
 if(entry===null||exit===null||exit<=entry)return {net:budget,traded:false,wiped:false};
 const a=products.quote(id,entry),b=products.quote(id,exit);
 if(a.dead||!a.active||!(a.p>0))return {net:budget,traded:false,wiped:false};
 const buy=a.p*(1+slippage),qty=c.NineTrade.max(budget,buy),cost=c.NineTrade.total(qty,buy);
 if(!qty)return {net:budget,traded:false,wiped:false};
 const gross=b.dead?0:qty*b.p*(1-slippage),net=budget-cost+gross-c.NineTrade.fee(gross);
 assert(Number.isFinite(net)&&net>=-1e-6);
 return {net,traded:true,wiped:!!b.dead};
}
for(let i=0;i+hold<=days;i+=hold){
 const entry=START+i*D+9*3600000,exit=entry+hold*D,d=Math.floor((entry+K)/D),selected=select(d);
 for(const k of strategies){
  const ids=selected[k],budget=capital/5,legs=ids.map(id=>trade(id,entry,exit,budget)),net=legs.reduce((s,x)=>s+x.net,capital-ids.length*budget);
  results[k].push({entry:new Date(entry).toISOString(),exit:new Date(exit).toISOString(),return:net/capital-1,positions:legs.filter(x=>x.traded).length,wiped:legs.filter(x=>x.wiped).length});
 }
}
function summarize(rows){const values=rows.map(x=>x.return),n=values.length,active=rows.filter(x=>x.positions>0),mean=values.reduce((a,b)=>a+b,0)/n;return {periods:n,activePeriods:active.length,positions:rows.reduce((a,b)=>a+b.positions,0),meanPct:mean*100,winRatePct:100*values.filter(x=>x>0).length/n,activeWinRatePct:active.length?100*active.filter(x=>x.return>0).length/active.length:null,worstPct:Math.min(...values)*100,bestPct:Math.max(...values)*100,compoundedPct:(values.reduce((a,b)=>a*(1+b),1)-1)*100,wiped:rows.reduce((a,b)=>a+b.wiped,0)}}
console.log(JSON.stringify({simulation:true,startKST:'2026-12-08',days,hold,capital,feeRate:.00015,slippagePerSide:slippage,limitations:'Paper execution at minute quote plus fixed slippage; no shared depth, taxes or real user orders. Independent equal-budget cohorts.',summary:Object.fromEntries(strategies.map(k=>[k,summarize(results[k])])),periods:results},null,2));
