/* D02 candidate: pure deterministic base quotes. Not wired into live trading; ETF/derivatives and events follow in later stages. */
(function(root){'use strict';
function createPrices(clock,market){
 if(!clock||clock.VERSION!=='ninestock-market-v1'||typeof market?.session!=='function'||typeof market?.profile!=='function')throw Error('D02 dependencies required');
 const VERSION='D02-v1',DAY=1440,ANCHOR_DAY=clock.EPOCH/86400000|0,KST=32400000;
 let eventSource=null;const NEWS_START=Date.UTC(2026,10,30,15,0);function setEventSource(fn){eventSource=typeof fn==='function'?fn:null;cache.clear();carryCache.clear()}const cache=new Map(),round=n=>Math.max(1,Math.round(n)),clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 function validate(b){if(!Array.isArray(b)||!['KR','US','COM'].includes(b[0])||typeof b[1]!=='string'||!b[1]||typeof b[3]!=='string')throw Error('D02 base asset required')}
 function random(stream,n){return clock.random(VERSION+':'+stream,n)}
 // Fixed calendar-day anchors, independent of account, catalogue ordering and previous visits.
 function dayAnchor(b,d){validate(b);if(!Number.isSafeInteger(d))throw Error('invalid day');let n=d-ANCHOR_DAY+370;if(n< -64)throw Error('unsupported history date');const seed=random('anchor:'+b[1],0)(),v=market.profile(b).vol;
 const base=5000+Math.floor(seed*95000);let trend=0;
 // Smooth, bounded monthly and weekly factors, with stable daily innovations.
 const month=Math.floor(n/30),mf=(n-month*30)/30,week=Math.floor(n/7),wf=(n-week*7)/7;
 const level=(k,i)=>(random(i<0?'prehistory:'+k:k,i<0?-i:i)()-.5)*2;
 trend+=.10*((1-mf)*level('market:'+b[0],month)+mf*level('market:'+b[0],month+1));
 trend+=.08*((1-mf)*level('asset:'+b[1],month)+mf*level('asset:'+b[1],month+1));
 trend+=.025*((1-wf)*level('week:'+b[1],week)+wf*level('week:'+b[1],week+1));
 trend+=.012*level('day:'+b[1],n);
 return round(base*Math.exp(trend*clamp(v,.5,2.5)));
 }
 // B01: fixed Korean calendar cutover. Preserve all earlier closing anchors.
 const B01_DAY=Math.floor((Date.UTC(2026,11,8,0)+KST)/86400000);
 const carryCache=new Map();
 function dailyShock(b,d){
  if(d<B01_DAY||!eventSource)return 0;
  const start=d*86400000-KST;
  let sum=0;
  for(const e of eventSource(b,d)||[]){
   if(!Number.isFinite(e.timestamp)||!Number.isFinite(e.impact)||e.timestamp<start||e.timestamp>=start+86400000)continue;
   let i=Math.max(0,Math.ceil((e.timestamp-start)/60000));
   while(i<DAY&&!market.session(b[0],start+i*60000))i++;
   if(i>=DAY)continue;
   let remaining=0;for(let j=i;j<DAY;j++)if(market.session(b[0],start+j*60000))remaining++;
   sum+=clamp(e.impact,-.12,.12)*(1-Math.pow(.88,remaining));
  }
  return clamp(sum,-.22,.22);
 }
 // A shock is carried into subsequent sessions, with no forced same-day recovery.
 // Finite lookback and independent forecast anchors avoid recursive event generation.
 function carry(b,d){
  if(d<B01_DAY||!eventSource)return 0;
  const k=b[1]+':'+d;if(carryCache.has(k))return carryCache.get(k);
  let sum=0;for(let lag=0;lag<14&&d-lag>=B01_DAY;lag++)sum+=dailyShock(b,d-lag)*Math.pow(.94,lag);
  const v=clamp(sum,-.75,.75);if(carryCache.size>=160000)carryCache.delete(carryCache.keys().next().value);carryCache.set(k,v);return v;
 }
 // B02: persistent company-specific regimes, applied on a fixed future date.
 const B02_DAY=Math.floor((Date.UTC(2026,11,8,0)+KST)/86400000);
 const regimeCache=new Map(),trendCache=new Map();
 function companyRegime(b,block){
  const key=b[1]+':'+block;if(regimeCache.has(key))return regimeCache.get(key);
  const r=random('company-regime-b02:'+b[1],block),u=r(),quality=clamp(market.profile(b).growth||0,-1,1);
  const bias=quality*.09,down=.25-bias,up=.25+bias;
  let direction=0,strength=0;
  if(u<.07){direction=-1;strength=.012+r()*.008}
  else if(u<.07+down){direction=-1;strength=.002+r()*.004}
  else if(u<.07+down+up){direction=1;strength=.002+r()*.004}
  else if(u<.64){direction=1;strength=.012+r()*.008}
  const value=Object.freeze({direction,drift:direction*strength*(b[0]==='COM'?.45:1)});
  if(regimeCache.size>=16000)regimeCache.delete(regimeCache.keys().next().value);regimeCache.set(key,value);return value;
 }
 function companyOffset(b,d){
  if(d<B02_DAY)return 0;
  const key=b[1]+':'+d;if(trendCache.has(key))return trendCache.get(key);
  const phase=Math.floor(random('company-phase-b02:'+b[1],0)()*14);
  let sum=0;
  // A bounded 90-day carry produces distinct multiweek paths without unbounded inflation.
  for(let lag=0;lag<90&&d-lag>=B02_DAY;lag++){
   const age=d-lag-B02_DAY+phase,block=Math.floor(age/14);
   sum+=companyRegime(b,block).drift*Math.pow(.988,lag);
  }
  const v=clamp(sum,-.85,.85);if(trendCache.size>=160000)trendCache.delete(trendCache.keys().next().value);trendCache.set(key,v);return v;
 }
 function closingAnchor(b,d){return round(dayAnchor(b,d)*Math.exp(carry(b,d)+companyOffset(b,d)))}
 // Volume activity is deterministic by symbol and date, independent of price RNG.
 function volumeFactor(b,d){const n=d-ANCHOR_DAY+370,r=random('volume-day:'+b[1],n),u=r();return (.65+r()*.7)*(u<.075?3.2+r()*2.8:u<.20?1.4+r()*.8:1)}
 function getDay(b,d){const k=JSON.stringify([b[0],b[1],b[3],d]);if(cache.has(k))return cache.get(k);
 const start=d*86400000-KST,n=d-ANCHOR_DAY+370;if(n<1)throw Error('unsupported history date');
 const revised=d>=B01_DAY,baseOpen=dayAnchor(b,d-1),baseClose=dayAnchor(b,d),priorCarry=carry(b,d-1),trendOpen=companyOffset(b,d-1),trendClose=companyOffset(b,d),oldest=d-14>=B01_DAY?dailyShock(b,d-14)*Math.pow(.94,14):0,open=closingAnchor(b,d-1),close=closingAnchor(b,d),rng=random('intraday:'+b[1],n),group=random('intraday-group:'+b[0],n);
 const active=Array.from({length:DAY},(_,i)=>market.session(b[0],start+i*60000)),total=active.filter(Boolean).length;
 const v=clamp(market.profile(b).vol,.5,2.5),walk=new Float64Array(total+1);let count=0;
 for(let i=0;i<DAY;i++)if(active[i]){count++;walk[count]=walk[count-1]+(rng()-.5)*.0008*v+(group()-.5)*.00045}
 // V05/V06: effective from the next Korean calendar day to preserve all prior trades.
// A bounded correlated trend overlay returns to zero at the daily closing anchor.
 const TREND_START=Date.UTC(2026,10,30,15,0),enhanced=start>=TREND_START;
 const trend=new Float64Array(total+1);
 if(enhanced){const tr=random('trend-v05:'+b[1],n),marketR=random('market-trend-v05:'+b[0],n);let pressure=0,target=0,remaining=0,marketPressure=0,marketTarget=0,marketRemaining=0;
 for(let j=1;j<=total;j++){if(remaining--<=0){target=(tr()-.5)*.0015*v;remaining=12+Math.floor(tr()*48)}if(marketRemaining--<=0){marketTarget=(marketR()-.5)*.0005;marketRemaining=25+Math.floor(marketR()*65)}pressure=.88*pressure+.12*target;marketPressure=.94*marketPressure+.06*marketTarget;trend[j]=trend[j-1]+pressure+marketPressure}
 }
 // V07: event schedule uses fixed daily anchors only, never recursively generated minute prices.
 const events=start>=NEWS_START&&eventSource?eventSource(b,d):[],impulses=new Map();
 for(const e of events){if(!Number.isFinite(e.timestamp)||!Number.isFinite(e.impact)||e.timestamp<NEWS_START)continue;let j=Math.max(0,Math.ceil((e.timestamp-start)/60000));while(j<DAY&&!active[j])j++;if(j<DAY)impulses.set(j,(impulses.get(j)||0)+clamp(e.impact,-.12,.12))}
 let newsOffset=0,newsRemaining=0,applied=0;
 const activity=volumeFactor(b,d);let price=open,volume=0,hi=open,lo=open;count=0;const rows=[];
 for(let i=0;i<DAY;i++){if(active[i]){count++;const f=count/total,bridge=walk[count]-f*walk[total],overlay=enhanced?clamp(trend[count]-f*trend[total],-.12,.12):0,previous=price;newsRemaining+=impulses.get(i)||0;const shock=newsRemaining*.12;newsRemaining-=shock;newsOffset=clamp(newsOffset*.994+shock,-.20,.20);const fade=Math.min(1,(total-count)/90);applied+=shock;const persistent=clamp(priorCarry*Math.pow(.94,f)-oldest*f+clamp(applied,-.22,.22),-.75,.75);price=count===total?close:revised?round(baseOpen*Math.exp(Math.log(baseClose/baseOpen)*f+bridge+overlay+persistent+trendOpen+(trendClose-trendOpen)*f)):round(open*Math.exp(Math.log(close/open)*f+bridge+overlay+newsOffset*fade));const move=Math.abs(Math.log(price/previous)),baseVolume=(30+rng()*180*v)*activity,flow=enhanced?1+Math.min(4,move*950):1;volume+=Math.floor(baseVolume*flow);hi=Math.max(hi,price);lo=Math.min(lo,price)}rows.push(Object.freeze({at:start+i*60000,p:price,prev:open,volume,high:hi,low:lo,active:active[i]}))}
 const result=Object.freeze(rows);if(cache.size>=32)cache.delete(cache.keys().next().value);cache.set(k,result);return result;
 }
 function quote(b,now){validate(b);const slot=clock.slot(now),at=clock.at(slot),d=Math.floor((at+KST)/86400000),i=Math.floor((at-(d*86400000-KST))/60000);return getDay(b,d)[i]}
 function snapshot(bases,now){if(!Array.isArray(bases))throw Error('catalog required');clock.slot(now);const seen=new Set(),out=Object.create(null);for(const b of bases){if(!['KR','US','COM'].includes(b[0]))continue;validate(b);if(seen.has(b[1]))throw Error('duplicate asset '+b[1]);seen.add(b[1]);out[b[1]]=quote(b,now)}return Object.freeze(out)}
 // Explicit historical minute access for charts; never use caller-supplied future time in trading.
 function historicalMinute(b,at){validate(b);if(!Number.isSafeInteger(at)||at%60000!==0)throw Error('invalid minute');const d=Math.floor((at+KST)/86400000),i=Math.floor((at-(d*86400000-KST))/60000);return getDay(b,d)[i]}
 function daily(b,d){validate(b);if(!Number.isSafeInteger(d))throw Error('invalid day');const rows=getDay(b,d),last=rows[rows.length-1];return Object.freeze({t:rows[0].at,o:last.prev,h:last.high,l:last.low,c:last.p,v:last.volume})}
 return Object.freeze({VERSION,quote,snapshot,dayAnchor,closingAnchor,companyOffset,historicalMinute,daily,setEventSource});
}
if(typeof module==='object'&&module.exports)module.exports=createPrices;else root.NineDeterministicPrices=createPrices;
})(typeof window==='undefined'?globalThis:window);
