'use strict';
const crypto=require('node:crypto');
const LOOKBACK=365;
const day=t=>Math.floor((t+32400000)/86400000);
function seed(id,d){return crypto.createHash('sha256').update(id+':'+d+':s04-v1').digest().readUInt32LE(0)/4294967296}
function valid(b){return Number.isInteger(b.day)&&[b.o,b.h,b.l,b.c].every(v=>Number.isFinite(v)&&v>0)&&b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c)}
function init(s,bases,now){const store=s.sharedDaily??={version:1,rows:{}};const today=day(now);store.version=2;
 for(const b of bases){const id=b[1],a=s.assets[id],ipo=s.actions?.ipos?.[id];if(!a||a.unlisted||a.dead||!(a.p>0))continue;
 const list=store.rows[id]??=[];const map=new Map(list.filter(valid).map(v=>[v.day,v]));
 for(const v of s.archive?.profiles?.[id]?.daily||[]){if(valid(v)&&v.day<today&&!map.has(v.day))map.set(v.day,{...v,v:Number.isFinite(v.v)?v.v:null,source:'observed'})}
 const listed=s.archive?.profiles?.[id]?.listedAt;const first=Number.isFinite(listed)&&listed>0?day(listed):ipo?.settled&&ipo.open>0&&ipo.list>0?day(ipo.list):today-LOOKBACK;let close=a.prev||a.p;
 for(let d=today-1;d>=Math.max(today-LOOKBACK,first);d--){if(map.has(d)){close=map.get(d).o;continue}if(d>=day(now)&&!map.has(d))continue;const r=(seed(id,d)-.49)*.105,open=close/Math.exp(r),w=.004+seed(id,d+10000)*.018;
 map.set(d,{day:d,o:open,h:Math.max(open,close)*(1+w),l:Math.min(open,close)/(1+w),c:close,v:Math.round((10000+seed(id,d+20000)*180000)*(1+Math.abs(r)*12)),source:'seeded'});close=open}
 store.rows[id]=[...map.values()].filter(v=>v.day>=Math.max(today-LOOKBACK,first)&&v.day<=today).sort((a,b)=>a.day-b.day);
 }
 return store;
}
function capture(s,bases,now){const store=s.sharedDaily??={version:1,rows:{}},d=day(now);
 for(const b of bases){const a=s.assets[b[1]];if(!a||a.unlisted||a.dead||!(a.p>0))continue;const list=store.rows[b[1]]??=[],last=list.at(-1),p=a.p,v=Math.max(0,Math.round(a.volume||0));if(last?.day===d){last.h=Math.max(last.h,p);last.l=Math.min(last.l,p);last.c=p;last.v=Math.max(last.v||0,v)}else list.push({day:d,o:p,h:p,l:p,c:p,v,source:'observed'});while(list.length&&list[0].day<d-LOOKBACK)list.shift()}
}
function adjust(s,id,f){if(!Number.isFinite(f)||f<=0)return;for(const b of s.sharedDaily?.rows?.[id]||[]){for(const k of ['o','h','l','c'])b[k]/=f;if(Number.isFinite(b.v))b.v=Math.round(b.v*f)}}
function projection(s,now){let d=day(now);return Object.entries(s.sharedDaily?.rows||{}).sort(([a],[b])=>a.localeCompare(b)).map(([id,rows])=>({id,bars:rows.filter(b=>b.day>=d-LOOKBACK&&b.day<d&&valid(b))}))}
function strategies(rows,asset,now){const b=rows.filter(x=>x.day<day(now)),z=b.slice(-6),tail=n=>b.slice(-n),streak=(n,sign)=>{let t=tail(n+1);return t.length===n+1&&t.slice(1).every((v,i)=>sign*(v.c-t[i].c)>0)},out=[];
 for(const n of [3,5]){if(streak(n,1))out.push('streak'+n);if(streak(n,-1))out.push('fall'+n)}
 if(z.length===6){const prior=z.slice(0,5),last=z[5];if(prior.every(x=>Number.isFinite(x.v))){let avg=prior.reduce((a,x)=>a+x.v,0)/5;if(avg>0&&Math.max(last.v||0,asset.volume||0)>=avg*2)out.push('volume')}
 let r=z.slice(1).map((x,i)=>x.c/z[i].c-1),m=r.reduce((a,x)=>a+x,0)/5;if(Math.sqrt(r.reduce((a,x)=>a+(x-m)**2,0)/5)>=.03)out.push('volatile')}
 const t=tail(4);if(t.length===4&&((t[0].c>t[1].c&&t[1].c>t[2].c&&t[3].c>t[2].c)||(t[1].c>t[2].c&&t[2].c>t[3].c&&asset.p>asset.prev)))out.push('rebound');
 return out;
}

// Reconstruct synthetic past index levels from the same constituent histories.
// Anchor the first reconstructed segment to the earliest observed index level.
function indexBackfill(s,bases,now){
 const e=s.marketEngine;if(!e)return;
 const today=day(now),store=e.indexSeries??={};const hash=id=>{let h=2166136261;for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);return h>>>0};
 const kr=bases.filter(b=>b[0]==='KR'),us=bases.filter(b=>b[0]==='US'),sets=[kr.filter(b=>hash(b[1])%3!==0),kr.filter(b=>hash(b[1])%3===0),us.filter(b=>['AI','반도체','소프트웨어','로봇','바이오'].includes(b[3])),us,us.filter(b=>hash(b[1])%3===0)];
 for(let i=0;i<5;i++){
  const a=store[i]??={ticks:[],daily:[]},anchorDay=a.daily[0]?.[0]??today,anchor=a.daily[0]?.[1]??e.indexPrev?.[i]??e.indices?.[i];if(!Number.isFinite(anchor)||anchor<=0)continue;
  if(a.seedVersion===2&&Array.isArray(a.seedDaily))continue;
  const sums=new Map();for(const b of sets[i]){const weight=Math.sqrt(s.corporate?.profiles?.[b[1]]?.shares||10000000),bars=(s.sharedDaily?.rows?.[b[1]]||[]).filter(valid);for(let j=1;j<bars.length;j++){const p=bars[j-1],q=bars[j];if(q.day!==p.day+1||q.day>=anchorDay)continue;const z=sums.get(q.day)||[0,0];z[0]+=(q.c/p.c-1)*weight;z[1]+=weight;sums.set(q.day,z)}}
  let value=anchor;const rows=[];for(let d=anchorDay-1;d>=today-LOOKBACK;d--){const z=sums.get(d+1);if(z?.[1]>0)value/=Math.max(.5,1+z[0]/z[1]);rows.push([d,Math.round(value*100)/100])}
  a.seedDaily=rows.reverse();a.seedVersion=2;
 }
}

module.exports={init,capture,adjust,projection,strategies,day,indexBackfill,LOOKBACK};
