(function(root){
'use strict';
const names=['나인코스피','나인코스닥','나인나스닥','나인 S&P 500','나인다우존스'],starts=[2500,850,15000,5000,38000];
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
function indexMembers(bases,i){return bases.filter(b=>i<2?b[0]==='KR'&&(i===0?hash(b[1])%3!==0:hash(b[1])%3===0):b[0]==='US'&&(i===2?['AI','반도체','소프트웨어','로봇','바이오'].includes(b[3]):i===4?hash(b[1])%3===0:true))}
function indexData(s,bases,i){let v=s.marketEngine?.indices?.[i]??starts[i],prev=s.marketEngine?.indexPrev?.[i]??starts[i],members=indexMembers(bases,i).filter(b=>!s.assets[b[1]].unlisted&&!s.assets[b[1]].dead),len=members.length?Math.min(40,...members.map(b=>s.assets[b[1]].history.length)):0;let h=Array.from({length:len},(_,j)=>{let sum=0,w=0;for(let b of members){let a=s.assets[b[1]],weight=Math.sqrt(root.ThehanMarket.profile(b).shares);sum+=a.history[a.history.length-len+j]/a.prev*weight;w+=weight}return w?sum/w:1});return {name:names[i],value:v,change:(v/prev-1)*100,history:h}}
function rank(items,s,sort){let change=x=>(s.assets[x.id].p/s.assets[x.id].prev-1)*100,score=x=>{let a=s.assets[x.id];return sort==='volume'?a.volume:sort==='up'?change(x):sort==='down'?-change(x):sort==='short'?(a.short||0):a.p*a.volume};return [...items].sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))}
function money(n){let abs=Math.abs(n);return abs>=1e12?(n/1e12).toFixed(2)+'조':abs>=1e8?(n/1e8).toFixed(1)+'억':abs>=1e4?(n/1e4).toFixed(1)+'만':Math.round(n).toLocaleString('ko-KR')}
root.NineDashboard={names,indexData,rank,money};
})(typeof window==='undefined'?globalThis:window);