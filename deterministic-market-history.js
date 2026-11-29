/* D04 candidate: shared chart periods and historical OHLCV. Not connected to live UI. */
(function(root){'use strict';
function createHistory(clock,prices,indices){
 if(clock?.VERSION!=='ninestock-market-v1'||prices?.VERSION!=='D02-v1'||indices?.VERSION!=='D03-v1')throw Error('D04 dependencies required');
 const D=86400000,M=60000,KST=32400000,periods=Object.freeze(['1d','1w','1m','3m','1y']);
 function range(period,now){if(!periods.includes(period))throw Error('invalid chart period');const end=clock.at(clock.slot(now)),d=Math.floor((end+KST)/D),start=d*D-KST;return {end,d,start,days:({'1w':7,'1m':30,'3m':90,'1y':365})[period]||1}}
 function stock(b,period,now){const r=range(period,now),current=prices.historicalMinute(b,r.end),rows=[];
 if(period==='1d'||period==='1w'){const first=r.start-(period==='1w'?6*D:0),step=period==='1w'?60:5;let bar=null,prior=prices.historicalMinute(b,first-M);for(let t=first;t<=r.end;t+=M){const q=prices.historicalMinute(b,t),v=Math.max(0,q.volume-(Math.floor((prior.at+KST)/D)===Math.floor((t+KST)/D)?prior.volume:0));if(!bar||Math.floor((t-first)/M)%step===0){bar={t,o:prior.p,h:Math.max(prior.p,q.p),l:Math.min(prior.p,q.p),c:q.p,v};rows.push(bar)}else{bar.h=Math.max(bar.h,q.p);bar.l=Math.min(bar.l,q.p);bar.c=q.p;bar.v+=v}prior=q}}
 else{for(let d=r.d-r.days+1;d<r.d;d++)rows.push(prices.daily(b,d));rows.push({t:r.start,o:current.prev,h:current.high,l:current.low,c:current.p,v:current.volume})}
 return Object.freeze({period,asOf:r.end,dayEnd:r.start+D,reference:period==='1d'?current.prev:rows[0].o,points:Object.freeze(rows.map(v=>Object.freeze(v)))})}
 function index(i,period,now){if(!Number.isInteger(i)||i<0||i>5)throw Error('invalid index');const r=range(period,now),current=indices.snapshot(r.end)[i],rows=[];
 // Daily completed points use the same index close formula. Intraday samples can be expensive with a large catalog;
 // use an explicit small sample count until a batched index cache is integrated.
 if(period==='1d'){const step=60*M;for(let t=r.start;t<r.end;t+=step)rows.push([t,indices.historicalSnapshot(t)[i].value]);rows.push([r.end,current.value])}
 else{for(let d=r.d-r.days+1;d<r.d;d++)rows.push([d*D-KST,indices.dayValue(i,d)]);rows.push([r.end,current.value])}
 return Object.freeze({period,asOf:r.end,dayEnd:r.start+D,reference:period==='1d'?current.prev:rows[0][1],points:Object.freeze(rows.map(v=>Object.freeze(v)))})}
 return Object.freeze({VERSION:'D04-v1',periods,stock,index});
}
if(typeof module==='object'&&module.exports)module.exports=createHistory;else root.NineDeterministicHistory=createHistory;
})(typeof window==='undefined'?globalThis:window);
