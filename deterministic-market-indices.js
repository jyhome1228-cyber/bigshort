/* D03 candidate: deterministic weighted price indices; not connected to live market. VIX is a fictional volatility proxy. */
(function(root){'use strict';
function createIndices(clock,prices,market,bases){
 if(clock?.VERSION!=='ninestock-market-v1'||prices?.VERSION!=='D02-v1'||typeof market?.profile!=='function'||!Array.isArray(bases))throw Error('D03 dependencies required');
 const VERSION='D03-v1',names=['나인코스피','나인코스닥','나인나스닥','나인 S&P 500','나인다우존스','나인 VIX'],starts=[2500,850,15000,5000,38000,20],KST=32400000,D=86400000,anchor=Math.floor((clock.EPOCH+KST)/D)-1;
 const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0};
 const all=bases.filter(b=>['KR','US'].includes(b[0])).map(b=>Object.freeze(b.slice(0,4))).sort((a,b)=>a[1]<b[1]?-1:a[1]>b[1]?1:0);
 if(new Set(all.map(b=>b[1])).size!==all.length)throw Error('duplicate ticker');
 const groups=starts.slice(0,5).map((_,i)=>all.filter(b=>i<2?b[0]==='KR'&&(i===0?hash(b[1])%3!==0:hash(b[1])%3===0):b[0]==='US'&&(i===2?['AI','반도체','소프트웨어','로봇','바이오'].includes(b[3]):i===4?hash(b[1])%3===0:true)).map(b=>{let w=Math.sqrt(market.profile(b).shares),ref=prices.dayAnchor(b,anchor);if(!(w>0&&ref>0))throw Error('invalid index weight');return {b,w,ref}}));
 if(groups.some(g=>!g.length))throw Error('empty index basket');
 const round=x=>Math.round(x*100)/100;
 function basket(i,lookup){let sum=0,w=0;for(const m of groups[i]){const p=lookup(m.b);if(!(Number.isFinite(p)&&p>0))throw Error('missing quote '+m.b[1]);sum+=m.w*p/m.ref;w+=m.w}return starts[i]*sum/w}
 const dailyCache=new Map();
 function dayValue(i,d){if(i===5)return vix(d,0);if(!Number.isInteger(i)||i<0||i>4||!Number.isSafeInteger(d))throw Error('invalid index day');const k=i+':'+d;if(dailyCache.has(k))return dailyCache.get(k);const v=basket(i,b=>(prices.closingAnchor||prices.dayAnchor)(b,d));if(dailyCache.size>=2000)dailyCache.delete(dailyCache.keys().next().value);dailyCache.set(k,v);return v}
 function vix(d){let sum=0,count=0;for(let k=d-19;k<=d;k++)for(const i of [0,3]){const prev=dayValue(i,k-2),next=dayValue(i,k-1),r=Math.log(next/prev);sum+=r*r;count++}const baseline=Math.max(9,Math.min(90,10+Math.sqrt(sum/count)*Math.sqrt(252)*100));return baseline}
 function historicalSnapshot(at,quotes){if(!Number.isSafeInteger(at)||at%60000!==0)throw Error('invalid minute');const d=Math.floor((at+KST)/D),q=quotes||Object.fromEntries(all.map(b=>[b[1],prices.historicalMinute(b,at)]));const values=groups.map((_,i)=>basket(i,b=>q[b[1]]?.p));const prev=groups.map((_,i)=>dayValue(i,d-1));const base=vix(d,0),old=vix(d-1,0),elapsed=Math.floor((at-(d*D-KST))/60000)/1439;const move=Math.sqrt(((values[0]/prev[0]-1)**2+(values[3]/prev[3]-1)**2)/2);values.push(Math.max(9,Math.min(90,old+(base-old)*elapsed+move*100*Math.sin(Math.PI*elapsed))));prev.push(old);return Object.freeze(names.map((name,i)=>{const value=round(values[i]),previous=round(prev[i]);return Object.freeze({id:i,name,value,prev:previous,delta:round(value-previous),change:round((value/previous-1)*100),members:Object.freeze(i===5?[]:groups[i].map(m=>m.b[1])),at})}))}
 function snapshot(now,quotes){return historicalSnapshot(clock.at(clock.slot(now)),quotes)}
 return Object.freeze({VERSION,names:Object.freeze(names),snapshot,historicalSnapshot,dayValue:(i,d)=>round(i===5?vix(d):dayValue(i,d))});
}
if(typeof module==='object'&&module.exports)module.exports=createIndices;else root.NineDeterministicIndices=createIndices;
})(typeof window==='undefined'?globalThis:window);
