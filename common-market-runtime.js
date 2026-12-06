/* One market for all accounts: existing fixed-clock market model, never seeded from a user's account. */
(function(root){
'use strict';
const clock=root.NineDeterministicClock,M=root.ThehanMarket,D=86400000,K=32400000,MIN=60000,day=t=>Math.floor((t+K)/D),stamp=d=>d*D-K;
const pending=new Set(root.NineActions.dailyCatalog.map(b=>b[1])),catalog=[...new Map(root.NineCatalog.create().map(b=>[b[1],b])).values()],standard=catalog.filter(b=>!pending.has(b[1])&&!/^[KU]X?IPO/.test(b[1]));
const raw=root.NineDeterministicPrices(clock,M),anchorCache=new Map(),dailyCache=new Map(),quoteCache=new Map();
let quoteAt=-1,last=null;
function cache(map,k,make,limit){if(map.has(k))return map.get(k);const v=make();if(map.size>=limit)map.delete(map.keys().next().value);map.set(k,v);return v}
const prices={...raw,closingAnchor(b,d){return cache(anchorCache,'close:'+b[1]+':'+d,()=>raw.closingAnchor(b,d),160000)},dayAnchor(b,d){return cache(anchorCache,b[1]+':'+d,()=>raw.dayAnchor(b,d),160000)},daily(b,d){return cache(dailyCache,b[1]+':'+d,()=>raw.daily(b,d),16000)},historicalMinute(b,t){return t===quoteAt?cache(quoteCache,b[1],()=>raw.historicalMinute(b,t),10000):raw.historicalMinute(b,t)}};
const indices=root.NineDeterministicIndices(clock,prices,M,standard),products=root.NineDeterministicProducts(clock,prices,M,standard),news=root.NineDeterministicNews(clock,prices,M,root.ThehanCorporate,root.ThehanEconomy,root.NineCalendar,standard),actions=root.NineDeterministicActions(clock,prices,M,root.NineIPO,root.NineActions,root.NineCapital,standard);
raw.setEventSource(news.priceEvents);
const baseMap=new Map(standard.map(b=>[b[1],b])),seriesCache=new Map(),indexCache=new Map();
// C01/C02: one IPO price projection for quotes, gift basis and chart history.
function volumeDelta(q,prior){return Math.max(0,(q.volume||0)-(prior&&day(prior.at)===day(q.at)?prior.volume||0:0))}
function quoteRate(price,previous){return Number.isFinite(price)&&Number.isFinite(previous)&&previous>0?(price-previous)/previous*100:0}
function ipoPrice(p,factor){return Math.max(1,Math.round(p*factor))}
function ipoPrevious(b,ipo,t,factor){return day(t)===day(ipo.list)?ipo.price:ipoPrice(prices.historicalMinute(b,t).prev,factor)}
function slot(now=Date.now()){return clock.at(clock.slot(Math.floor(now)))}
function snapshot(now=Date.now()){
 const at=slot(now);if(last?.at===at)return last;
 quoteAt=at;quoteCache.clear();seriesCache.clear();indexCache.clear();
 const assets=Object.create(null),rows=standard.slice(),ipoRows=actions.window(at,30,7).ipos;
 const samples=[],start=stamp(day(at));for(let t=start;t<at;t+=60*MIN)samples.push({t,quotes:{}});samples.push({t:at,quotes:{}});
 for(const b of standard){if(!['KR','US','COM'].includes(b[0]))continue;for(const p of samples){const q=prices.historicalMinute(b,p.t);p.quotes[b[1]]=q}}
 function add(id,b,q,lev=1){if(!q||!Number.isFinite(q.p)||q.p<0||!Number.isFinite(q.prev)||q.prev<0)return;assets[id]={id,base:b[1],name:b[2],market:b[0],sector:b[3],lev,p:q.p,prev:q.prev,volume:Math.max(0,q.volume||0),dead:!!q.dead,unlisted:!!q.unlisted,active:!!q.active,history:q.history||[q.prev,q.p]}}
 for(const b of standard){const id=b[1];for(const lev of [1,...M.LEVS]){const k=lev===1?id:id+'-'+(lev>0?'L':'S')+Math.abs(lev);try{const q=products.quote(k,at);if(lev===1&&['KR','US','COM'].includes(b[0]))add(k,b,{...q,history:[q.prev,...samples.map(p=>p.quotes[id]?.p).filter(Number.isFinite)]},lev);else add(k,b,q,lev)}catch(e){if(lev===1&&b[0]!=='ETF')throw e;/* Unsupported ETF baskets and derivatives stay unavailable; never abort the entire market. */}}}
 for(const p of ipoRows){const b=[p.market,p.id,p.name,p.sector];if(!baseMap.has(b[1]))baseMap.set(b[1],b);if(!rows.some(x=>x[1]===p.id))rows.push(b);if(p.status!=='listed'){add(p.id,b,{p:p.price,prev:p.price,unlisted:true,active:false,volume:0});continue}const q=prices.historicalMinute(b,at),ref=prices.historicalMinute(b,p.list),scale=p.listPrice/ref.p;add(p.id,b,{...q,p:ipoPrice(q.p,scale),prev:ipoPrevious(b,p,at,scale),volume:day(at)===day(p.list)?volumeDelta(q,prices.historicalMinute(b,p.list-MIN)):q.volume,history:[ipoPrevious(b,p,at,scale),ipoPrice(q.p,scale)]})}
 const ix=indices.snapshot(at,samples.at(-1).quotes),history=ix.map(x=>[[start,x.prev]]);for(const p of samples){const v=indices.historicalSnapshot(p.t,p.quotes);for(let i=0;i<v.length;i++)if(p.t>start)history[i].push([p.t,v[i].value])}
 last={version:clock.VERSION,at,assets,bases:rows,ipos:ipoRows,indices:ix,indexHistory:history,news:news.feed(at,7).slice(0,200),earnings:news.schedule(at,8)};return last
}
// Two-second public ticks are a pure function of the fixed market minute and UTC slot.
// Keep the underlying minute engine and its historical close series unchanged.
const LIVE_STEP=2000;
// V01/V02: deterministic correlated two-second tape, joined to the next minute anchor.
// Preserve pre-upgrade gift quotes and previously generated historical ticks.
const TAPE_V2_AT=Date.UTC(2026,10,30,13,0);
const tapeCache=new Map();
function legacyOffset(q,at,minute){const phase=(at-minute)/MIN,rng=clock.random('live-v1:'+q.id,Math.floor((at-clock.EPOCH)/LIVE_STEP));return (rng()-.5)*2*Math.min(.0018,.00065*Math.sqrt(Math.abs(q.lev||1)))*Math.sin(Math.PI*phase)}
function nextMinutePrice(q,minute){
 const b=baseMap.get(q.base||q.id);if(!b)return q.p;
 try{if(b[0]==='ETF')return products.quote(q.id,minute+MIN).p;
 const ipo=last?.ipos.find(p=>p.id===q.id&&p.status==='listed'),next=prices.historicalMinute(b,minute+MIN);
 return ipo?ipoPrice(next.p,ipo.listPrice/prices.historicalMinute(b,ipo.list).p):next.p
 }catch{return q.p}
}
// V03/V04: stable per-symbol volatility and a declining post-listing premium.
// Versioned at a fixed market minute; historical V1/V2 price paths are not rewritten.
const TAPE_V3_AT=Date.UTC(2026,10,30,13,30);
function volatilityProfile(q,minute){
 if(minute<TAPE_V3_AT)return {base:1,listing:1,multiplier:1};
 const b=baseMap.get(q.base||q.id);
 const base=b&&b[0]!=='ETF'?Math.max(.55,Math.min(2.2,M.profile(b).vol)):.65;
 const ipo=last?.ipos.find(p=>p.id===q.id&&p.status==='listed');
 const age=ipo?(minute-ipo.list)/MIN:Infinity;
 const listing=age<0?1:age<30?5:age<180?3:age<360?2.5:age<1440?2:age<4320?1.5:age<10080?1.2:1;
 return {base,listing,multiplier:Math.min(6,base*listing)};
}
function tape(q,minute){
 return cache(tapeCache,q.id+':'+minute+':'+q.p,()=>{
 const target=nextMinutePrice(q,minute),profile=volatilityProfile(q,minute),mult=profile.multiplier,rng=clock.random('live-v2:'+q.id,clock.slot(minute)),steps=MIN/LIVE_STEP,walk=[0];let velocity=0;
 for(let i=1;i<=steps;i++){velocity=.68*velocity+(rng()-.5)*.00135*mult;walk.push(walk[i-1]+velocity)}
 const terminal=walk[steps],rows=[];
 for(let i=0;i<=steps;i++){const f=i/steps,bridge=Math.max(-.0045*mult,Math.min(.0045*mult,walk[i]-f*terminal));rows.push(Math.max(.01,Math.round(Math.exp(Math.log(Math.max(.01,q.p))*(1-f)+Math.log(Math.max(.01,target))*f+bridge)*100)/100))}
 rows[0]=q.p;rows[steps]=target;return rows
 },12000)
}
function liveQuote(q,at,minute){
 const active=q.active&&!q.dead&&!q.unlisted;
 if(!active||at===minute)return {...q,at};
 const p=minute<TAPE_V2_AT?Math.max(.01,Math.round(q.p*(1+legacyOffset(q,at,minute))*100)/100):tape(q,minute)[Math.max(0,Math.min(30,Math.floor((at-minute)/LIVE_STEP)))];
 return {...q,p,at,volume:q.volume,history:[...q.history.slice(0,-1),p]};
}
let liveLast=null;
function liveSnapshot(now=Date.now()){
 const base=snapshot(now),at=Math.floor(now/LIVE_STEP)*LIVE_STEP;
 if(liveLast?.at===at&&liveLast.minuteAt===base.at)return liveLast;
 const assets=Object.fromEntries(Object.entries(base.assets).filter(([id,q])=>q.lev===1).map(([id,q])=>[id,liveQuote(q,at,base.at)]));
 for(const [id,q] of Object.entries(base.assets)){if(q.lev===1)continue;const underlying=assets[q.base],anchor=base.assets[q.base];let v={...q,at};if(q.active&&!q.dead&&!q.unlisted&&underlying&&anchor?.prev>0){const p=Math.max(.01,Math.round((q.p+q.prev*q.lev*(underlying.p-anchor.p)/anchor.prev)*100)/100);v={...v,p,history:[...q.history.slice(0,-1),p]}}assets[id]=v}
 const liveIndices=base.indices.map(ix=>{
 if(ix.id===5)return ix;
 let weighted=0,total=0;for(const id of ix.members){const q=base.assets[id],v=assets[id],b=baseMap.get(id);if(!q||!v||!b||q.p<=0)continue;const w=Math.sqrt(M.profile(b).shares);weighted+=(v.p/q.p-1)*w;total+=w}
 const value=Math.round(ix.value*(1+(total?weighted/total:0))*100)/100;
 return {...ix,value,delta:Math.round((value-ix.prev)*100)/100,change:Math.round((value/ix.prev-1)*10000)/100,at};
 });
 liveLast={...base,at,minuteAt:base.at,assets,indices:liveIndices};return liveLast;
}
const historicalIndexHours=new Map();
function indexData(i){
 const s=liveLast?.minuteAt===last.at?liveLast:last, x=s.indices[i];
 let history;
 if(i===5){
  history=s.indexHistory[i].map(p=>p.slice());
  if(s.at>last.at)history.push([s.at,x.value]);
  history.domain=[stamp(day(s.at)),stamp(day(s.at)+1)];
 }else{
  const market=i<2?'KR':'US', session=M.sessionInfo(market,s.at);
  const open=session.active?M.sessionInfo(market,session.next-D).next:session.next-D;
  const close=M.sessionInfo(market,open).next, end=Math.min(s.at,close);
  const known=new Map(s.indexHistory[i]);
  history=[];
  for(let t=open;t<end;t+=60*MIN){
   const value=t!==stamp(day(s.at))?known.get(t):undefined;
   history.push([t,value??cache(historicalIndexHours,t,()=>indices.historicalSnapshot(t),72)[i].value]);
  }
  const value=session.active?x.value:cache(historicalIndexHours,close,()=>indices.historicalSnapshot(close),72)[i].value;
  history.push([end,value]);
  history.domain=[open,close];
 }
 return {...x,history,members:x.members.map(id=>baseMap.get(id)).filter(Boolean)}
}
function indexHistory(i,days){const s=last,k=i+':'+days;return cache(indexCache,k,()=>{const end=day(s.at),rows=[];for(let d=end-days;d<end;d++)rows.push([stamp(d),indices.dayValue(i,d)]);rows.push([s.at,s.indices[i].value]);return rows},50)}
function historicalBars(x,minutes){const s=last,id=x.id,b=baseMap.get(x.base||id);if(!b||!s.assets[id]||s.assets[id].unlisted)return [];const key=id+':'+minutes;return cache(seriesCache,key,()=>{const d=day(s.at),rows=[],isBase=x.lev===1&&['KR','US','COM'].includes(b[0]),ipo=s.ipos.find(p=>p.id===id),factor=ipo&&ipo.status==='listed'?ipo.listPrice/prices.historicalMinute(b,ipo.list).p:1;
 if(minutes===1/60)return [];
 if(isBase){if(minutes<1440){let first=Math.max(stamp(d-6),ipo?.list||0);let previous=prices.historicalMinute(b,first-MIN);for(let t=first;t<=s.at;t+=MIN){const q=prices.historicalMinute(b,t),listing=ipo&&t===ipo.list,o=listing?ipo.price:ipo?ipoPrice(previous.p,factor):previous.p,c=ipo?ipoPrice(q.p,factor):q.p;let hi=Math.max(o,c),lo=Math.min(o,c);if(t>=TAPE_V2_AT&&t<s.at&&q.active){const tickBase={...q,id,base:b[1],lev:1,p:c,history:[c]};const ts=tape(tickBase,t).slice(0,-1);hi=Math.max(hi,...ts);lo=Math.min(lo,...ts)}rows.push({t,o,h:hi,l:lo,c,v:volumeDelta(q,previous),...(listing?{listing:true}:{})});previous=q}return minutes===1?rows:root.NineBook.aggregate(rows,minutes)}let first=Math.max(d-364,ipo?day(ipo.list):d-364);for(let k=first;k<=d;k++){const end=k===d?s.at:stamp(k+1)-MIN;if(ipo&&k===day(ipo.list)){let o=ipo.price,h=o,l=o,c=o,v=0;let prior=prices.historicalMinute(b,ipo.list-MIN);for(let t=ipo.list;t<=end;t+=MIN){const q=prices.historicalMinute(b,t);c=ipoPrice(q.p,factor);h=Math.max(h,c);l=Math.min(l,c);v+=volumeDelta(q,prior);prior=q}rows.push({t:stamp(k),o,h,l,c,v,listing:true});continue}const q=k===d?prices.historicalMinute(b,end):prices.daily(b,k);const scale=p=>ipo?ipoPrice(p,factor):p;rows.push({t:stamp(k),o:scale(k===d?q.prev:q.o),h:scale(k===d?q.high:q.h),l:scale(k===d?q.low:q.l),c:scale(k===d?q.p:q.c),v:k===d?q.volume:q.v})}return minutes===1440?rows:root.NineBook.aggregate(rows,minutes)}
 // Product history is only available from the fixed product epoch. Do not invent older bars.
 const first=Math.max(clock.EPOCH,minutes<1440?(b[0]==='ETF'?Math.max(stamp(d),s.at-180*MIN):stamp(d-6)):stamp(d-364)),step=minutes<1440?MIN:D;let prior=null;if(minutes<1440&&first>clock.EPOCH){try{prior=products.quote(id,first-MIN)}catch{}}for(let t=first;t<=s.at;t+=step){let q;try{q=products.quote(id,Math.min(s.at,minutes>=1440?t+D-MIN:t))}catch{continue}if(!Number.isFinite(q.p)||q.p<0)continue;const o=prior?.p??q.prev??q.p,v=minutes>=1440?q.volume||0:volumeDelta(q,prior);rows.push({t:minutes>=1440?stamp(day(t)):t,o,h:Math.max(o,q.p),l:Math.min(o,q.p),c:q.p,v});prior=q;if(q.dead)break}return minutes>1440?aggregateBars(rows,minutes):rows
 },12)}
// Overlay only the in-progress bar; completed minute and daily records stay immutable.
function calendarBucket(t,minutes){
 const d=day(t),date=new Date(d*D);
 if(minutes===10080)return stamp(d-(date.getUTCDay()+6)%7);
 if(minutes===43200)return Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1)-K;
 if(minutes===525600)return Date.UTC(date.getUTCFullYear(),0,1)-K;
 return Math.floor((t+K)/(minutes*MIN))*minutes*MIN-K;
}
function aggregateBars(rows,minutes){
 const out=[];for(const b of rows){const t=calendarBucket(b.t,minutes),p=out.at(-1);if(p&&p.t===t){p.h=Math.max(p.h,b.h);p.l=Math.min(p.l,b.l);p.c=b.c;p.v+=b.v;p.listing=!!(p.listing||b.listing)}else out.push({...b,t})}return out;
}
function currentTicks(id){
 const s=last,q=s?.assets[id],live=liveLast?.minuteAt===s?.at?liveLast:null;if(!q||q.unlisted||q.dead)return [];
 const end=live?.at??s.at,rows=[];let prev=q.p;
 for(let t=s.at;t<=end;t+=LIVE_STEP){const anchor=s.assets[q.base];const v=q.lev!==1&&anchor?.prev>0&&q.active?Math.max(.01,Math.round((q.p+q.prev*q.lev*(liveQuote(anchor,t,s.at).p-anchor.p)/anchor.prev)*100)/100):liveQuote(q,t,s.at).p;rows.push({t,o:prev,h:Math.max(prev,v),l:Math.min(prev,v),c:v,v:0});prev=v}
 return rows;
}
// Reconstruct the recent public tick tape from the same fixed clock, not from login time.
// The current-minute overlay remains separate so earlier ticks cannot alter the current candle.
function recentTicks(x){
 const s=last,q=s?.assets[x.id],b=baseMap.get(x.base||x.id);
 if(!q||q.unlisted||q.dead||!b)return [];
 if(q.lev!==1||!['KR','US','COM'].includes(b[0]))return currentTicks(x.id);
 const ipo=s.ipos.find(p=>p.id===x.id),factor=ipo?ipo.listPrice/prices.historicalMinute(b,ipo.list).p:1;
 const first=Math.max(clock.EPOCH,s.at-4*MIN,ipo?.list||0),rows=cache(seriesCache,'ticks:'+x.id,()=>{const rows=[];
 for(let minute=first;minute<s.at;minute+=MIN){
  const raw=prices.historicalMinute(b,minute),price=ipo?ipoPrice(raw.p,factor):raw.p;
  const base={...raw,id:x.id,base:b[1],lev:1,p:price,history:[price]};
  let previous=price;
  for(let t=minute;t<minute+MIN;t+=LIVE_STEP){const p=liveQuote(base,t,minute).p;rows.push({t,o:previous,h:Math.max(previous,p),l:Math.min(previous,p),c:p,v:0});previous=p}
 }
 return rows},12);return rows.concat(currentTicks(x.id));
}
function history(x,minutes){
 const s=last;if(!s||!s.assets[x.id]||s.assets[x.id].unlisted||![1/60,1,5,15,30,60,120,240,1440,10080,43200,525600].includes(minutes))return [];
 if(minutes===1/60)return recentTicks(x);
 const unit=minutes>=1440?1440:1;
 const base=historicalBars(x,unit),ticks=currentTicks(x.id);if(!ticks.length)return minutes===unit?base:aggregateBars(base,minutes);
 const rows=base.slice(),lastBar=rows.at(-1),tick=ticks.at(-1),t=calendarBucket(tick.t,unit);
 if(lastBar?.t===t){rows[rows.length-1]={...lastBar,h:Math.max(lastBar.h,...ticks.map(v=>v.h)),l:Math.min(lastBar.l,...ticks.map(v=>v.l)),c:tick.c}}
 else if(!lastBar||lastBar.t<t){const o=ticks[0].o;rows.push({t,o,h:Math.max(o,...ticks.map(v=>v.h)),l:Math.min(o,...ticks.map(v=>v.l)),c:tick.c,v:0})}
 const current=liveLast?.minuteAt===s.at?liveLast.assets[x.id]:s.assets[x.id];const tail=rows.at(-1);if(tail&&current&&!current.dead&&Number.isFinite(current.p)){rows[rows.length-1]={...tail,c:current.p,h:Math.max(tail.h,current.p),l:Math.min(tail.l,current.p)}}return minutes===unit?rows:aggregateBars(rows,minutes);
}
function giftQuoteAt(id,now){const b=baseMap.get(id);if(!b||!['KR','US'].includes(b[0])||!Number.isFinite(now)||now<clock.EPOCH)return null;const minute=slot(now),at=Math.floor(now/LIVE_STEP)*LIVE_STEP;const ipo=last?.ipos.find(p=>p.id===id);if(ipo&&now<ipo.list)return null;if(/^[KU]X?IPO/.test(id)&&!ipo)return null;const q=prices.historicalMinute(b,minute);const factor=ipo?ipo.listPrice/prices.historicalMinute(b,ipo.list).p:1;const v=liveQuote({...q,id,lev:1,p:ipo?ipoPrice(q.p,factor):q.p,history:[q.p],active:q.active},at,minute);return v.p}
function companyReports(id,now=last?.at){return news.reports(id,now)}
function fundamentals(id){const s=last,b=baseMap.get(id),q=s?.assets[id];if(!b||!q||q.unlisted||q.dead||!['KR','US'].includes(b[0]))return null;const reports=companyReports(id,s.at);if(!reports.length)return null;const shares=M.profile(b).shares,net=reports.reduce((n,r)=>n+r.net,0)*4/reports.length;let h=2166136261;for(const c of id)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;const book=prices.dayAnchor(b,Math.floor((clock.EPOCH+K)/D)-1)*shares/(.55+(h%230)/100),payout=h%5===0?0:.18+(h%58)/100;return {per:net>0?q.p*shares/net:null,pbr:q.p*shares/book,yield:Math.max(0,net*payout)/(q.p*shares)*100,reports,shares,book,payout,net}}
function strategy(x,k){const s=last,b=baseMap.get(x.id);if(!b||x.lev!==1)return false;if(['value','yield','growth'].includes(k)){const f=fundamentals(x.id);if(!f)return false;const [a,b]=f.reports;return k==='value'?f.per>0&&f.per<=10&&f.pbr>0&&f.pbr<=1.5:k==='yield'?f.yield>=3:!!(a&&b&&b.revenue>0&&a.revenue>=b.revenue*1.1&&a.profit>0)}if(k==='earnings')return s.earnings.some(p=>p.id===x.id&&p.at<=s.at+7*D);if(k==='ipo')return s.ipos.some(p=>p.id===x.id&&p.status==='listed'&&s.at-p.list<7*D);if(!['KR','US'].includes(b[0]))return false;const d=day(s.at),p=Array.from({length:6},(_,i)=>prices.closingAnchor(b,d-6+i));const trend=(n,sign)=>p.slice(-n-1).slice(1).every((v,i)=>sign*(v-p.slice(-n-1)[i])>0);if(k==='streak3'||k==='streak5')return trend(Number(k.at(-1)),1);if(k==='fall3'||k==='fall5')return trend(Number(k.at(-1)),-1);if(k==='volume'){const ipo=s.ipos.find(v=>v.id===x.id),first=ipo?day(ipo.list):d-6;if(first>d-6)return false;const vols=Array.from({length:6},(_,i)=>prices.daily(b,d-6+i).v),avg=vols.slice(0,5).reduce((a,v)=>a+v,0)/5;return avg>0&&Math.max(vols[5],s.assets[x.id]?.volume||0)>=2*avg}if(k==='rebound')return p.at(-2)<p.at(-3)&&p.at(-1)>p.at(-2);if(k==='volatile'){const r=p.slice(1).map((v,i)=>v/p[i]-1),m=r.reduce((a,v)=>a+v,0)/r.length;return Math.sqrt(r.reduce((a,v)=>a+(v-m)**2,0)/r.length)>=.03}return null}
root.NineClockMarket={volatilityProfile,quoteRate,snapshot,liveSnapshot,liveQuote,slot,indexData,indexHistory,history,strategy,giftQuoteAt,companyReports,fundamentals,get:()=>last};
})(window);
