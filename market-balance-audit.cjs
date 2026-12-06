'use strict';
// B05: audit the production deterministic closing-price engine, not the legacy random market.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const c=vm.createContext({console,TextEncoder,TextDecoder});c.window=c;
for(const name of ['companies','economy','corporate','commodities','market','finance','actions','capital','calendar','ipo','catalog','deterministic-market-clock','deterministic-market-prices','deterministic-market-news','deterministic-market-indices'])vm.runInContext(fs.readFileSync(path.join(__dirname,name+'.js'),'utf8'),c,{filename:name+'.js'});
const pending=new Set(c.NineActions.dailyCatalog.map(b=>b[1])),bases=c.NineCatalog.create().filter(b=>['KR','US','COM'].includes(b[0])&&!pending.has(b[1])&&!/^[KU]X?IPO/.test(b[1])).sort((a,b)=>a[1].localeCompare(b[1]));
const clock=c.NineDeterministicClock,market=c.ThehanMarket,raw=c.NineDeterministicPrices(clock,market),news=c.NineDeterministicNews(clock,raw,market,c.ThehanCorporate,c.ThehanEconomy,c.NineCalendar,bases);
raw.setEventSource(news.priceEvents);
const D=86400000,K=32400000,start=Math.floor(Date.UTC(2026,11,8)/D),days=Number(process.env.DAYS||365);
assert(Number.isSafeInteger(days)&&days>=1&&days<=365);
const checkpoints=[30,90,365].filter(n=>n<=days);if(!checkpoints.includes(days))checkpoints.push(days);
const pricesByDay=new Map(),getClose=(b,d)=>{let row=pricesByDay.get(d);if(!row){row=new Map();pricesByDay.set(d,row)}if(!row.has(b[1]))row.set(b[1],raw.closingAnchor(b,d));return row.get(b[1])};
const prices={...raw,closingAnchor:getClose},indices=c.NineDeterministicIndices(clock,prices,market,bases);
const quantile=(a,q)=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.floor((s.length-1)*q)]},mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const pct=x=>Math.round(x*10000)/100,results=[];
const states=bases.map(b=>({b,initial:getClose(b,start-1),prev:getClose(b,start-1),peak:getClose(b,start-1),drawdown:0,up:0,down:0,largeUp:0,largeDown:0,maxDay:0,minDay:0,dipSamples:0,dipWins:0,dipSum:0,priorRate:null}));
const idx=indices.names.slice(0,5).map((name,i)=>{const p=indices.dayValue(i,start-1);return {name,initial:p,prev:p,peak:p,drawdown:0,largeDays:0}});
const date=d=>new Date(d*D).toISOString().slice(0,10);
function summarize(group){const rows=group.map(s=>s.prev/s.initial-1),n=group.length,dips=group.reduce((v,s)=>v+s.dipSamples,0);return {assets:n,meanReturnPct:pct(mean(rows)),medianReturnPct:pct(quantile(rows,.5)),p10Pct:pct(quantile(rows,.1)),p90Pct:pct(quantile(rows,.9)),bestPct:pct(Math.max(...rows)),worstPct:pct(Math.min(...rows)),positiveAssets:rows.filter(v=>v>0).length,negativeAssets:rows.filter(v=>v<0).length,medianMaxDrawdownPct:pct(quantile(group.map(s=>s.drawdown),.5)),worstDrawdownPct:pct(Math.max(...group.map(s=>s.drawdown))),dailyUp10:group.reduce((v,s)=>v+s.largeUp,0),dailyDown10:group.reduce((v,s)=>v+s.largeDown,0),maxDailyGainPct:pct(Math.max(...group.map(s=>s.maxDay))),maxDailyLossPct:pct(Math.min(...group.map(s=>s.minDay))),dipNextDay:{samples:dips,winRatePct:dips?pct(group.reduce((v,s)=>v+s.dipWins,0)/dips):null,meanReturnPct:dips?pct(group.reduce((v,s)=>v+s.dipSum,0)/dips):null}}}
for(let n=1;n<=days;n++){
 const d=start+n-1;
 for(const s of states){const p=getClose(s.b,d);assert(Number.isFinite(p)&&p>0,'invalid close '+s.b[1]);const r=p/s.prev-1;if(s.priorRate!==null&&s.priorRate<=-.05){s.dipSamples++;if(r>0)s.dipWins++;s.dipSum+=r}if(r>0)s.up++;if(r<0)s.down++;if(r>=.10)s.largeUp++;if(r<=-.10)s.largeDown++;s.maxDay=Math.max(s.maxDay,r);s.minDay=Math.min(s.minDay,r);s.peak=Math.max(s.peak,p);s.drawdown=Math.max(s.drawdown,1-p/s.peak);s.prev=p;s.priorRate=r}
 for(let i=0;i<idx.length;i++){const s=idx[i],p=indices.dayValue(i,d);assert(Number.isFinite(p)&&p>0,'invalid index');if(Math.abs(p/s.prev-1)>=.05)s.largeDays++;s.peak=Math.max(s.peak,p);s.drawdown=Math.max(s.drawdown,1-p/s.peak);s.prev=p}
 if(checkpoints.includes(n)){
 const markets=Object.fromEntries(['KR','US','COM'].map(m=>[m,summarize(states.filter(s=>s.b[0]===m))]));
 const equity=states.filter(s=>s.b[0]!=='COM'),all=summarize(equity),flags=[];
 if(Math.abs(all.meanReturnPct)>Math.max(15,n*.15))flags.push('MARKET_MEAN_DRIFT');
 if(all.dipNextDay.samples>=30&&all.dipNextDay.winRatePct>65)flags.push('DIP_WIN_RATE');
 if(all.dipNextDay.samples>=30&&all.dipNextDay.meanReturnPct>1)flags.push('DIP_MEAN_RETURN');
 const index=idx.map(s=>({name:s.name,returnPct:pct(s.prev/s.initial-1),maxDrawdownPct:pct(s.drawdown),daysWithAbsMove5Pct:s.largeDays}));
 results.push({days:n,end:date(d),equity:all,markets,index,flags});
 }
}
console.log(JSON.stringify({simulation:true,start:date(start),assets:bases.length,days,thresholds:'Review heuristics, not hard pass/fail rules.',limitations:'Daily closing-price audit only; excludes IPOs, account balances, order execution and intraday exhaustion.',results},null,2));
