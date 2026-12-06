/* D07 candidate: ETF and daily-reset leveraged/inverse prices. No live account writes. */
(function(root){'use strict';
function createProducts(clock,prices,market,bases){
 if(clock?.VERSION!=='ninestock-market-v1'||prices?.VERSION!=='D02-v1'||typeof prices.daily!=='function'||!market?.ETF_PRODUCTS||!Array.isArray(market.LEVS)||!Array.isArray(bases))throw Error('D07 dependencies required');
 const VERSION='D07-v1',D=86400000,M=60000,K=32400000,epoch=Math.floor((clock.EPOCH+K)/D),day=t=>Math.floor((t+K)/D),stamp=d=>d*D-K,round=v=>Math.round(v*100)/100;
 const all=bases.filter(b=>['KR','US','COM'].includes(b[0])&&!/^[KU]X?IPO/.test(b[1])).map(b=>b.slice(0,4)).sort((a,b)=>a[1]<b[1]?-1:a[1]>b[1]?1:0);
 const byId=new Map(all.map(b=>[b[1],b]));if(byId.size!==all.length)throw Error('duplicate ticker');
 const etfs=Object.entries(market.ETF_PRODUCTS).map(([id,p])=>[id,{...p,sectors:p.sectors?.slice()||null}]).sort((a,b)=>a[0]<b[0]?-1:1),products=new Map(etfs),levels=market.LEVS.slice(),memo=new Map(),limit=4096;
 function cached(k,fn){if(memo.has(k))return memo.get(k);const v=fn();if(memo.size>=limit)memo.delete(memo.keys().next().value);memo.set(k,v);return v}
 const closePrice=(b,d)=>(prices.closingAnchor||prices.dayAnchor)(b,d);
 function weights(id,d){return cached('w:'+id+':'+d,()=>{const p=products.get(id);if(!p)throw Error('unknown ETF');let rows=all.filter(b=>['KR','US'].includes(b[0])&&(!p.market||b[0]===p.market)&&(!p.sectors||p.sectors.includes(b[3]))).map(b=>({b,prev:closePrice(b,d-1),shares:market.profile(b).shares}));for(const r of rows){r.weight=r.prev*r.shares;if(!(r.weight>0&&Number.isFinite(r.weight)))throw Error('invalid ETF weight')}if(p.top)rows.sort((a,b)=>b.weight-a.weight||(a.b[1]<b.b[1]?-1:1)).splice(p.top);let total=rows.reduce((s,r)=>s+r.weight,0);if(!total)throw Error('empty ETF '+id);return rows.map(r=>({...r,w:r.weight/total}))})}
 function factor(id,d,lookup){return weights(id,d).reduce((s,r)=>s+r.w*lookup(r.b)/r.prev,0)}
 // Daily compounding, using prior-day capitalization; TOP10 membership is fixed for each Korean calendar day.
 function etfClose(id,d){if(d<epoch)return 10000;return cached('ec:'+id+':'+d,()=>{let v=10000;for(let k=epoch;k<=d;k++)v*=factor(id,k,b=>closePrice(b,k));return Math.max(.01,v)})}
 function underlying(id,at){const b=byId.get(id),d=day(at);if(b)return prices.historicalMinute(b,at);if(!products.has(id))throw Error('unknown underlying '+id);const prev=etfClose(id,d-1),members=weights(id,d),quotes=members.map(r=>({r,q:prices.historicalMinute(r.b,at)})),f=quotes.reduce((s,{r,q})=>s+r.w*q.p/r.prev,0);return {at,p:Math.max(.01,prev*f),prev,active:quotes.some(x=>x.q.active),volume:Math.round(quotes.reduce((s,{r,q})=>s+r.w*q.volume,0))}}
 function bounds(id,d){return cached('bounds:'+id+':'+d,()=>{const b=byId.get(id);if(b){const q=prices.daily(b,d);return {lo:q.l/q.o,hi:q.h/q.o,close:q.c/q.o}}const rows=weights(id,d).map(r=>({r,q:prices.daily(r.b,d)}));return {lo:rows.reduce((s,{r,q})=>s+r.w*q.l/r.prev,0),hi:rows.reduce((s,{r,q})=>s+r.w*q.h/r.prev,0),close:factor(id,d,b=>closePrice(b,d))}})}
 // A mathematical zero may be a tiny positive floating-point residual (e.g. 5x at -20%).
 const wiped=f=>f<=1e-12;
 function hit(id,l,d,end){const q=bounds(id,d);if(!wiped(1+l*((l>0?q.lo:q.hi)-1)))return null;for(let t=stamp(d);t<=end;t+=M){const x=underlying(id,t);if(wiped(1+l*(x.p/x.prev-1)))return t}return null}
 function prior(id,l,d){return cached('lp:'+id+':'+l+':'+d,()=>{let p=10000;for(let k=epoch;k<d;k++){const terminal=hit(id,l,k,stamp(k+1)-M);if(terminal!==null)return {p:0,terminal};const f=1+l*(bounds(id,k).close-1);if(wiped(f))throw Error('inconsistent daily close');p*=f;if(!Number.isFinite(p))throw Error('product overflow')}return {p,terminal:null}})}
 function leveraged(id,l,at){if(!levels.includes(l))throw Error('unsupported leverage');const d=day(at),old=prior(id,l,d),u=underlying(id,at),terminal=old.terminal??hit(id,l,d,at),dead=terminal!==null,p=dead?0:old.p*(1+l*(u.p/u.prev-1));return Object.freeze({id:id+'-'+(l>0?'L':'S')+Math.abs(l),base:id,lev:l,at,p:dead?0:Math.max(.01,round(p)),prev:old.p===0?0:Math.max(.01,round(old.p)),dead,terminalAt:terminal,terminalPrice:dead?0:null,active:!dead&&u.active,volume:dead?0:Math.round(u.volume/4)})}
 function quote(id,now){const at=clock.at(clock.slot(now));if(day(at)<epoch)throw Error('before product epoch');const m=id.match(/-([LS])([1235])$/);if(m)return leveraged(id.slice(0,-3),Number(m[2])*(m[1]==='S'?-1:1),at);const q=underlying(id,at);return Object.freeze({...q,id,p:round(q.p),prev:round(q.prev),lev:1,dead:false})}
 function composition(id,now){const d=day(clock.at(clock.slot(now)));return weights(id,d).map(r=>({id:r.b[1],weight:r.w}))}
 return Object.freeze({VERSION,quote,composition,etfIds:Object.freeze(etfs.map(x=>x[0])),levels:Object.freeze(levels)});
}
if(typeof module==='object'&&module.exports)module.exports=createProducts;else root.NineDeterministicProducts=createProducts;
})(typeof window==='undefined'?globalThis:window);
