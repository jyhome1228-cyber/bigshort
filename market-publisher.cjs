'use strict';
const crypto=require('node:crypto'),history=require('./market-history.cjs'),marketSessions=require('./market-sessions.cjs'),disclosures=require('./market-disclosures.cjs'),ipo=require('./market-ipo.cjs'),investors=require('./market-investors.cjs');
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
function project(state,clock,bases,session,finance={}){
 const disclosure=disclosures.project(state,bases,clock.last,finance);disclosure.ipos=ipo.project(state,bases,clock.last);disclosure.investors=investors.project(state,clock.last);const strategyMap=new Map(disclosure.companies.map(c=>[c.id,c.strategies]));
 const names=new Map(bases.map(b=>[b[1],b]));
 const rows=Object.entries(state.assets).sort(([a],[b])=>a.localeCompare(b)).map(([id,a])=>{
 const base=id.replace(/-[LS][1235]$/,''),b=names.get(base);
 const p=a.terminalPrice??a.p,prev=a.prev;
 if(!Number.isFinite(p)||p<0||!Number.isFinite(prev)||prev<=0)throw Error('Invalid public quote '+id);
 return {id,name:b?.[2]||id,market:b?.[0]||'OTHER',sector:b?.[3]||'',p,prev,volume:Number.isFinite(a.volume)?a.volume:0,dead:!!a.dead,unlisted:!!a.unlisted,haltUntil:Number.isFinite(a.haltUntil)?a.haltUntil:0,strategies:[...history.strategies(state.sharedDaily?.rows?.[id]||[],a,clock.last),...(strategyMap.get(id)||[])]};
 });
 const shards=[];for(let i=0;i<rows.length;i+=250){const quotes=rows.slice(i,i+250),json=JSON.stringify(quotes);shards.push({id:String(shards.length).padStart(4,'0'),json,sha256:crypto.createHash('sha256').update(json).digest('hex'),count:quotes.length})}
 const indices=Array.from({length:6},(_,i)=>Number(state.marketEngine?.indices?.[i]??(i===5?20:0)));
 const indexPrev=Array.from({length:6},(_,i)=>Number(state.marketEngine?.indexPrev?.[i]??indices[i]));
 const indexSeries=Array.from({length:6},(_,i)=>{
  const series=state.marketEngine?.indexSeries?.[i],vix=state.marketEngine?.volatilityIndex;
  const ticks=(series?.ticks||[]).filter(p=>Array.isArray(p)&&p.slice(0,2).every(Number.isFinite)).slice(-300);
  const daily=(series?.daily||[]).filter(p=>Array.isArray(p)&&p.slice(0,2).every(Number.isFinite)).slice(-366);
  return {ticks,daily,seedDaily:(i===5?(vix?.seedDaily||[]):(series?.seedDaily||[])).slice(-365),seedTicks:i===5?(vix?.seedTicks||[]).slice(-144):[]};
 });
 const sessionDetails=marketSessions.all(state,clock.last),sessions=Object.fromEntries(Object.entries(sessionDetails).map(([m,v])=>[m,v.active]));
 const daily=history.projection(state,clock.last),historyDay=history.day(clock.last),historyVersion=2;return {disclosure,daily,historyDay,historyVersion,schemaVersion:1,epoch:clock.epoch,revision:clock.revision,simulationAt:clock.last,ready:true,count:rows.length,indices,indexPrev,indexSeries,sessions,sessionDetails,shards};
}
function createPublisher(db,FieldValue,owner){
 const pointer=db.doc('marketPublic/current'),lease=db.doc('marketOperations/writer');let busy=false;
 async function publish(snapshot){
 if(busy)return false;busy=true;try{
 const {shards,daily,historyDay,disclosure,...meta}=snapshot;if(!meta.ready||!shards.length)throw Error('Snapshot not ready');
 const disclosureChunks=[];for(const [kind,rows] of Object.entries(disclosure)){for(let i=0;i<rows.length;i+=50){const json=JSON.stringify(rows.slice(i,i+50));disclosureChunks.push({id:kind+'-'+i,kind,json,sha256:crypto.createHash('sha256').update(json).digest('hex')})}}
 const {indexSeries,...safeMeta}=meta;
 const manifest={...safeMeta,indexSeriesJson:JSON.stringify(indexSeries||[]),disclosures:disclosureChunks.map(({id,kind,sha256})=>({id,kind,sha256})),shards:shards.map(({id,sha256,count})=>({id,sha256,count}))};
 const rev=pointer.collection('revisions').doc(meta.epoch+'-'+meta.revision);
 // One atomic transaction; no staged incomplete public revisions.
 if(shards.length+disclosureChunks.length>400||disclosureChunks.some(c=>bytes(c)>750*1024)||bytes(manifest)>750*1024||shards.some(s=>bytes(s)>750*1024))throw Error('Snapshot exceeds bounds');
 const committed=await db.runTransaction(async tx=>{
 const historyPointer=db.doc('marketPublic/history'),[l,p,h]=await Promise.all([tx.get(lease),tx.get(pointer),tx.get(historyPointer)]),now=Date.now(),held=l.data(),current=p.data();
 if(held&&held.owner!==owner&&held.expiresAt>now)throw Error('Another writer owns market publication');
 if(current&&current.epoch!==meta.epoch)throw Error('Market epoch mismatch; operator migration required');
 if(current&&current.revision>=meta.revision)return false;
 tx.set(lease,{owner,epoch:meta.epoch,expiresAt:now+60000});
 const expireAt=new Date(now+3600000);
 for(const s of shards)tx.set(rev.collection('quotes').doc(s.id),{epoch:meta.epoch,revision:meta.revision,json:s.json,sha256:s.sha256,expireAt});
 for(const c of disclosureChunks)tx.set(rev.collection('disclosures').doc(c.id),{...c,epoch:meta.epoch,revision:meta.revision,expireAt});
 tx.set(rev,{...manifest,expireAt});
 const prior=h.data();if(prior?.epoch!==meta.epoch||prior?.day!==historyDay||prior?.version!==meta.historyVersion){
 const chunks=[];for(let i=0;i<daily.length;){let end=Math.min(i+20,daily.length),json=JSON.stringify(daily.slice(i,end));while(Buffer.byteLength(json)>600*1024&&end>i+1){end--;json=JSON.stringify(daily.slice(i,end))}i=end;chunks.push({id:String(chunks.length).padStart(4,'0'),json,sha256:crypto.createHash('sha256').update(json).digest('hex')})}
 if(chunks.length+shards.length+disclosureChunks.length>400||chunks.some(c=>bytes(c)>750*1024))throw Error('History exceeds bounds');
 const hr=historyPointer.collection('revisions').doc(meta.epoch+'-'+historyDay+'-v'+meta.historyVersion);
 for(const c of chunks)tx.set(hr.collection('chunks').doc(c.id),{...c,epoch:meta.epoch,day:historyDay,version:meta.historyVersion});
 tx.set(hr,{epoch:meta.epoch,day:historyDay,version:meta.historyVersion,count:daily.length,chunks:chunks.map(({id,sha256})=>({id,sha256}))});
 tx.set(historyPointer,{epoch:meta.epoch,day:historyDay,version:meta.historyVersion,count:daily.length,chunks:chunks.map(({id,sha256})=>({id,sha256}))});
 }
 tx.set(pointer,{...manifest,historyDay,publishedAt:FieldValue.serverTimestamp()});return true;
 });return committed;
 }finally{busy=false}
 }
 return {publish};
}
module.exports={project,createPublisher};
