/* One market for all accounts: existing fixed-clock market model, never seeded from a user's account. */
(function(root){
'use strict';
const clock=root.NineDeterministicClock,M=root.ThehanMarket,D=86400000,K=32400000,MIN=60000,day=t=>Math.floor((t+K)/D),stamp=d=>d*D-K;
const pending=new Set(root.NineActions.dailyCatalog.map(b=>b[1])),catalog=[...new Map(root.NineCatalog.create().map(b=>[b[1],b])).values()],standard=catalog.filter(b=>!pending.has(b[1])&&!/^[KU]X?IPO/.test(b[1]));
const raw=root.NineDeterministicPrices(clock,M),anchorCache=new Map(),dailyCache=new Map(),quoteCache=new Map();
let quoteAt=-1,last=null;
function cache(map,k,make,limit){if(map.has(k))return map.get(k);const v=make();if(map.size>=limit)map.delete(map.keys().next().value);map.set(k,v);return v}
const prices={...raw,dayAnchor(b,d){return cache(anchorCache,b[1]+':'+d,()=>raw.dayAnchor(b,d),160000)},daily(b,d){return cache(dailyCache,b[1]+':'+d,()=>raw.daily(b,d),16000)},historicalMinute(b,t){return t===quoteAt?cache(quoteCache,b[1],()=>raw.historicalMinute(b,t),10000):raw.historicalMinute(b,t)}};
const indices=root.NineDeterministicIndices(clock,prices,M,standard),products=root.NineDeterministicProducts(clock,prices,M,standard),news=root.NineDeterministicNews(clock,prices,M,root.ThehanCorporate,root.ThehanEconomy,root.NineCalendar,standard),actions=root.NineDeterministicActions(clock,prices,M,root.NineIPO,root.NineActions,root.NineCapital,standard);
const baseMap=new Map(standard.map(b=>[b[1],b])),seriesCache=new Map(),indexCache=new Map();
function slot(now=Date.now()){return clock.at(clock.slot(Math.floor(now)))}
function snapshot(now=Date.now()){
 const at=slot(now);if(last?.at===at)return last;
 quoteAt=at;quoteCache.clear();seriesCache.clear();indexCache.clear();
 const assets=Object.create(null),rows=standard.slice(),ipoRows=actions.window(at,30,7).ipos;
 const samples=[],start=stamp(day(at));for(let t=start;t<at;t+=60*MIN)samples.push({t,quotes:{}});samples.push({t:at,quotes:{}});
 for(const b of standard){if(!['KR','US','COM'].includes(b[0]))continue;for(const p of samples){const q=prices.historicalMinute(b,p.t);p.quotes[b[1]]=q}}
 function add(id,b,q,lev=1){if(!q||!Number.isFinite(q.p)||q.p<0||!Number.isFinite(q.prev)||q.prev<0)return;assets[id]={id,base:b[1],name:b[2],market:b[0],sector:b[3],lev,p:q.p,prev:q.prev,volume:q.volume||0,dead:!!q.dead,unlisted:!!q.unlisted,active:!!q.active,history:q.history||[q.prev,q.p]}}
 for(const b of standard){const id=b[1];for(const lev of [1,...M.LEVS]){const k=lev===1?id:id+'-'+(lev>0?'L':'S')+Math.abs(lev);try{const q=products.quote(k,at);if(lev===1&&['KR','US','COM'].includes(b[0]))add(k,b,{...q,history:[q.prev,...samples.map(p=>p.quotes[id]?.p).filter(Number.isFinite)]},lev);else add(k,b,q,lev)}catch(e){if(lev===1&&b[0]!=='ETF')throw e;/* Unsupported ETF baskets and derivatives stay unavailable; never abort the entire market. */}}}
 for(const p of ipoRows){const b=[p.market,p.id,p.name,p.sector];if(!baseMap.has(b[1]))baseMap.set(b[1],b);if(!rows.some(x=>x[1]===p.id))rows.push(b);if(p.status!=='listed'){add(p.id,b,{p:p.price,prev:p.price,unlisted:true,active:false,volume:0});continue}const q=prices.historicalMinute(b,at),ref=prices.historicalMinute(b,p.list),scale=p.listPrice/ref.p;add(p.id,b,{...q,p:Math.max(1,Math.round(q.p*scale)),prev:day(at)===day(p.list)?p.price:Math.max(1,Math.round(q.prev*scale))})}
 const ix=indices.snapshot(at,samples.at(-1).quotes),history=ix.map(x=>[[start,x.prev]]);for(const p of samples){const v=indices.historicalSnapshot(p.t,p.quotes);for(let i=0;i<v.length;i++)if(p.t>start)history[i].push([p.t,v[i].value])}
 last={version:clock.VERSION,at,assets,bases:rows,ipos:ipoRows,indices:ix,indexHistory:history,news:news.feed(at,7).slice(0,200),earnings:news.schedule(at,8)};return last
}
function indexData(i){const s=last,x=s.indices[i],history=s.indexHistory[i].map(p=>p.slice());history.domain=[stamp(day(s.at)),stamp(day(s.at)+1)];return {...x,history,members:x.members.map(id=>baseMap.get(id)).filter(Boolean)}}
function indexHistory(i,days){const s=last,k=i+':'+days;return cache(indexCache,k,()=>{const end=day(s.at),rows=[];for(let d=end-days;d<end;d++)rows.push([stamp(d),indices.dayValue(i,d)]);rows.push([s.at,s.indices[i].value]);return rows},50)}
function history(x,minutes){const s=last,id=x.id,b=baseMap.get(x.base||id);if(!b||!s.assets[id]||s.assets[id].unlisted)return [];const key=id+':'+minutes;return cache(seriesCache,key,()=>{const d=day(s.at),rows=[],isBase=x.lev===1&&['KR','US','COM'].includes(b[0]),ipo=s.ipos.find(p=>p.id===id),factor=ipo&&ipo.status==='listed'?ipo.listPrice/prices.historicalMinute(b,ipo.list).p:1;
 if(minutes===1/60)return [];
 if(isBase){if(minutes<1440){let first=Math.max(stamp(d-6),ipo?.list||0);let previous=prices.historicalMinute(b,first-MIN);for(let t=first;t<=s.at;t+=MIN){const q=prices.historicalMinute(b,t),o=previous.p*factor,c=q.p*factor;rows.push({t,o,h:Math.max(o,c),l:Math.min(o,c),c,v:Math.max(0,q.volume-(day(previous.at)===day(t)?previous.volume:0))});previous=q}return minutes===1?rows:root.NineBook.aggregate(rows,minutes)}let first=Math.max(d-364,ipo?day(ipo.list):d-364);for(let k=first;k<d;k++){const q=prices.daily(b,k);rows.push({...q,o:q.o*factor,h:q.h*factor,l:q.l*factor,c:q.c*factor})}const q=prices.historicalMinute(b,s.at);rows.push({t:stamp(d),o:q.prev*factor,h:q.high*factor,l:q.low*factor,c:q.p*factor,v:q.volume});return minutes===1440?rows:root.NineBook.aggregate(rows,minutes)}
 // Product history is only available from the fixed product epoch. Do not invent older bars.
 const first=Math.max(clock.EPOCH,minutes<1440?stamp(d-6):stamp(d-364)),step=minutes<1440?Math.max(60,minutes)*MIN:D;let prior=null;for(let t=first;t<=s.at;t+=step){let q;try{q=products.quote(id,Math.min(s.at,minutes>=1440?t+D-MIN:t))}catch{continue}if(q.p<=0)continue;const o=prior?.p||q.prev||q.p;rows.push({t,o,h:Math.max(o,q.p),l:Math.min(o,q.p),c:q.p,v:q.volume||0});prior=q}return minutes>1440?root.NineBook.aggregate(rows,minutes):rows
 },12)}
function strategy(x,k){const s=last,b=baseMap.get(x.id);if(!b||x.lev!==1)return false;if(k==='earnings')return s.earnings.some(p=>p.id===x.id&&p.at<=s.at+7*D);if(k==='ipo')return s.ipos.some(p=>p.id===x.id&&p.status==='listed'&&s.at-p.list<7*D);if(!['KR','US'].includes(b[0]))return false;const d=day(s.at),p=Array.from({length:6},(_,i)=>prices.dayAnchor(b,d-6+i));const trend=(n,sign)=>p.slice(-n-1).slice(1).every((v,i)=>sign*(v-p.slice(-n-1)[i])>0);if(k==='streak3'||k==='streak5')return trend(Number(k.at(-1)),1);if(k==='fall3'||k==='fall5')return trend(Number(k.at(-1)),-1);if(k==='rebound')return p.at(-2)<p.at(-3)&&p.at(-1)>p.at(-2);if(k==='volatile'){const r=p.slice(1).map((v,i)=>v/p[i]-1),m=r.reduce((a,v)=>a+v,0)/r.length;return Math.sqrt(r.reduce((a,v)=>a+(v-m)**2,0)/r.length)>=.03}return null}
root.NineClockMarket={snapshot,slot,indexData,indexHistory,history,strategy,get:()=>last};
})(window);
