'use strict';
// Firebase-only market writer. A deployment stages the existing market engine here.
// Public documents are immutable revisions; the pointer is committed only after all data is staged.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),zlib=require('node:zlib');
const ENGINE=path.join(__dirname,'market-engine'),TICK=3000,INTERVAL=60000,LEASE=180000,MAX_TICKS=400,MAX_CHUNKS=128;
const MODULES=['companies','economy','corporate','commodities','market','finance','orderbook','risk','bank','calendar','stats','safety','trading','actions','catalog','credit','volatility','major','speculation','crisis','survival','capital','merger','growth','themes','cycle','explore','archive','ipo','ai-investors','dashboard'];
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),positive=n=>Number.isFinite(n)&&n>0;
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
const validCheckpoint=c=>c&&typeof c.epoch==='string'&&Number.isSafeInteger(c.revision)&&c.revision>=1&&Number.isSafeInteger(c.last)&&Number.isInteger(c.rngState)&&c.rngState>=0&&c.rngState<=0xffffffff&&c.state?.assets&&Array.isArray(c.state.news);
function targetMinute(now){return Math.floor(now/INTERVAL)*INTERVAL}
function simulate(checkpoint,target,maxWorkMs=42000){
 const root=ENGINE,history=require(path.join(root,'market-history.cjs')),sessions=require(path.join(root,'market-sessions.cjs')),projector=require(path.join(root,'market-publisher.cjs'));
 let last=checkpoint?.last??target,revision=checkpoint?.revision??1,epoch=checkpoint?.epoch??crypto.randomUUID(),rngState=checkpoint?.rngState??crypto.randomBytes(4).readUInt32LE(0),simulationAt=last;
 const random=()=>{rngState=(rngState+0x6D2B79F5)>>>0;let t=Math.imul(rngState^(rngState>>>15),1|rngState);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296};
 const ctx=vm.createContext({console,TextEncoder,TextDecoder,marketRandom:random,marketNow:()=>simulationAt});ctx.window=ctx;vm.runInContext('Math.random=marketRandom;Date.now=marketNow;',ctx);
 for(const n of MODULES)vm.runInContext(fs.readFileSync(path.join(root,n+'.js'),'utf8'),ctx,{filename:n+'.js'});
 const state=checkpoint?.state??{cash:0,positions:[],orders:[],watch:[],news:[],assets:{},authoritativeMarket:true},bases=ctx.NineCatalog.create();
 state.authoritativeMarket=true;ctx.NineCatalog.init(state,bases);ctx.NineActions.init(state,last);ctx.NineIPO.ensure(state,bases,last);
 if(!checkpoint){
  const plan=require(path.join(root,'market-rebase.cjs')).plan({epoch,revision,last,state});
  for(const q of plan.rows){const a=state.assets[q.id];a.p=q.price;a.prev=q.prev;a.initial=q.prev;a.fair=q.prev;a.history=[q.prev,q.price];a.volume=0;a.momentum=0;a.flow=0;a.eventPressure=0}
  state.marketEngine={day:ctx.ThehanMarket.day(last),ticks:0,regime:0,markets:{KR:0,US:0,COM:0},sectors:{},indices:Object.fromEntries(plan.indices.map(q=>[q.id,q.price])),indexPrev:Object.fromEntries(plan.indices.map(q=>[q.id,q.prev])),volatilityIndex:{variance:0,level:plan.indices[5].price}};
 }
 ctx.NineArchive.backfill(state,bases,last);
 if(state.sharedDaily?.version!==2)history.init(state,bases,last);
 history.capture(state,bases,last);ctx.ThehanMarket.ensureVix(state,last);ctx.NineDashboard.capture(state,last);history.indexBackfill(state,bases,last);state.sharedSessions=sessions.all(state,last);ctx.NineAI.init(state,last);
 const adjust=ctx.NineArchive.adjust;ctx.NineArchive.adjust=(s,id,f)=>{adjust(s,id,f);history.adjust(s,id,f)};
 const started=Date.now();let ticks=0;
 while(last+TICK<=target&&ticks<MAX_TICKS&&Date.now()-started<maxWorkMs){
  const now=last+TICK;simulationAt=now;ctx.NineIPO.ensure(state,bases,now);
  const events=ctx.NineActions.advance(state,bases,now,random);
  events.push(...ctx.ThehanMarket.step(state,bases,now,random));ctx.NineDashboard.capture(state,now);
  events.push(...ctx.NineGrowth.advance(state,bases,now),...ctx.NineCredit.advance(state,bases,now));
  ctx.NineArchive.advance(state,bases,now,events);history.capture(state,bases,now);
  events.push(...sessions.transitions(state,now));ctx.NineAI.advance(state,bases,now,random);
  const seen=new Set();state.news=[...events,...state.news].filter(n=>{const k=n.eventId||[n.id,n.timestamp,n.title].join('|');if(seen.has(k))return false;seen.add(k);return true}).slice(0,200);
  last=now;revision++;ticks++;
 }
 const ready=target-last<TICK;
 let snapshot=null;
 if(ready){
  ctx.NineCalendar.schedule(state,last,0,8);const finance={};for(const b of bases){const a=state.assets[b[1]];if(['KR','US'].includes(b[0])&&a&&!a.dead&&!a.unlisted)finance[b[1]]=ctx.ThehanFinance.calculate(state,b,last)}
  snapshot=projector.project(state,{epoch,revision,last},bases,ctx.ThehanMarket.session,finance);
  if(snapshot.indices.length!==6||!snapshot.indices.every(positive)||!snapshot.indexPrev.every(positive))throw Error('Invalid public indices');
  snapshot.writerMode='firebase-minute';snapshot.updateIntervalMs=INTERVAL;
  snapshot.cutoverReady=process.env.NINESTOCK_COMMON_MARKET_DEFAULT==='1';
 }
 return {checkpoint:{schemaVersion:2,epoch,revision,last,rngState,state},snapshot,ticks,lag:target-last};
}
function packCheckpoint(c){
 if(!validCheckpoint(c))throw Error('Invalid checkpoint');
 const compressed=zlib.gzipSync(Buffer.from(JSON.stringify(c)),{level:4}),chunks=[];
 for(let i=0;i<compressed.length;i+=420*1024)chunks.push(compressed.subarray(i,i+420*1024).toString('base64'));
 if(!chunks.length||chunks.length>MAX_CHUNKS)throw Error('Checkpoint exceeds storage budget');
 return {chunks,hash:sha(compressed)};
}
function unpackCheckpoint(pointer,parts){
 const b=Buffer.concat(parts.map(v=>Buffer.from(v,'base64')));if(sha(b)!==pointer.hash)throw Error('Checkpoint hash mismatch');
 const c=JSON.parse(zlib.gunzipSync(b,{maxOutputLength:256*1024*1024}).toString('utf8'));
 if(!validCheckpoint(c)||c.epoch!==pointer.epoch||c.revision!==pointer.revision||c.last!==pointer.last)throw Error('Checkpoint metadata mismatch');return c;
}
async function writeBatches(db,writes){
 let batch=db.batch(),n=0,size=0;
 for(const [ref,value] of writes){const b=bytes(value);if(b>750*1024)throw Error('Oversized Firestore document '+ref.path);if(n&&(n>=100||size+b>4*1024*1024)){await batch.commit();batch=db.batch();n=0;size=0}batch.set(ref,value);n++;size+=b}
 if(n)await batch.commit();
}
function publicWrites(db,snapshot,priorHistory,now){
 const {shards,daily,historyDay,disclosure,indexSeries,...meta}=snapshot;
 const pointer=db.doc('marketPublic/current'),rev=pointer.collection('revisions').doc(meta.epoch+'-'+meta.revision),expires=new Date(now+3600000),writes=[],disclosures=[];
 for(const s of shards)writes.push([rev.collection('quotes').doc(s.id),{epoch:meta.epoch,revision:meta.revision,json:s.json,sha256:s.sha256,expireAt:expires}]);
 for(const [kind,rows] of Object.entries(disclosure)){for(let i=0;i<rows.length;i+=50){const json=JSON.stringify(rows.slice(i,i+50)),id=kind+'-'+i,hash=sha(json);disclosures.push({id,kind,sha256:hash});writes.push([rev.collection('disclosures').doc(id),{id,kind,json,sha256:hash,epoch:meta.epoch,revision:meta.revision,expireAt:expires}])}}
 const manifest={...meta,historyDay,indexSeriesJson:JSON.stringify(indexSeries||[]),disclosures,shards:shards.map(({id,sha256,count})=>({id,sha256,count}))};
 writes.push([rev,{...manifest,expireAt:expires}]);
 let historyManifest=null;
 if(priorHistory?.epoch!==meta.epoch||priorHistory?.day!==historyDay||priorHistory?.version!==meta.historyVersion){
  const root=db.doc('marketPublic/history'),hr=root.collection('revisions').doc(meta.epoch+'-'+historyDay+'-v'+meta.historyVersion),chunks=[];
  for(let i=0;i<daily.length;){let end=Math.min(i+20,daily.length),json=JSON.stringify(daily.slice(i,end));while(Buffer.byteLength(json)>550*1024&&end>i+1){end--;json=JSON.stringify(daily.slice(i,end))}i=end;const id=String(chunks.length).padStart(4,'0'),hash=sha(json);chunks.push({id,sha256:hash});writes.push([hr.collection('chunks').doc(id),{id,json,sha256:hash,epoch:meta.epoch,day:historyDay,version:meta.historyVersion}])}
  if(chunks.length>400)throw Error('History exceeds reader budget');
  historyManifest={epoch:meta.epoch,day:historyDay,version:meta.historyVersion,count:daily.length,chunks};writes.push([hr,historyManifest]);
 }
 if(shards.length>400||disclosures.length>400)throw Error('Snapshot exceeds reader budget');
 return {writes,manifest,historyManifest};
}
async function runFirebaseMarket(db,FieldValue){
 const owner='firebase-minute:'+crypto.randomUUID(),lease=db.doc('marketOperations/writer'),privatePtr=db.doc('marketPrivate/checkpoint'),publicPtr=db.doc('marketPublic/current'),historyPtr=db.doc('marketPublic/history');
 const acquired=await db.runTransaction(async tx=>{
  const [l,c,p,h]=await Promise.all([tx.get(lease),tx.get(privatePtr),tx.get(publicPtr),tx.get(historyPtr)]),held=l.data(),checkpoint=c.data(),published=p.data(),history=h.data(),now=Date.now();
  if(held?.expiresAt>now)return null;
  if(published&&!checkpoint)throw Error('Existing public market has no Firebase checkpoint. Import it explicitly before switching writers.');
  if(checkpoint&&published&&(published.epoch!==checkpoint.epoch||published.revision>checkpoint.revision))throw Error('Market checkpoint/public revision mismatch');
  tx.set(lease,{owner,mode:'firebase-minute',epoch:checkpoint?.epoch||published?.epoch||null,expiresAt:now+LEASE});return {checkpoint,published,history};
 });
 if(!acquired)return {skipped:'writer-active'};
 let committed=false;
 try{
  let previous=null;
  if(acquired.checkpoint){
   const p=acquired.checkpoint;if(typeof p.key!=='string'||!Number.isInteger(p.chunks)||p.chunks<1||p.chunks>MAX_CHUNKS)throw Error('Invalid private checkpoint pointer');
   const rev=privatePtr.collection('revisions').doc(p.key),parts=[];
   for(let i=0;i<p.chunks;i++){const v=(await rev.collection('chunks').doc(String(i)).get()).data();if(typeof v?.data!=='string'||v.key!==p.key)throw Error('Missing checkpoint chunk');parts.push(v.data)}
   previous=unpackCheckpoint(p,parts);
  }
  const target=targetMinute(Date.now()),out=simulate(previous,target),c=out.checkpoint;
  if(previous&&previous.revision===c.revision&&acquired.published?.revision===c.revision)return {skipped:'already-current'};
  const pack=packCheckpoint(c),key=c.epoch+'-'+c.revision+'-'+owner.slice(-12),rev=privatePtr.collection('revisions').doc(key);
  const next={epoch:c.epoch,revision:c.revision,last:c.last,key,chunks:pack.chunks.length,hash:pack.hash};
  const writes=pack.chunks.map((data,i)=>[rev.collection('chunks').doc(String(i)),{key,data}]);writes.push([rev,next]);
  const publicData=out.snapshot&&(!acquired.published||acquired.published.revision<c.revision)?publicWrites(db,out.snapshot,acquired.history,Date.now()):null;
  if(publicData)writes.push(...publicData.writes);
  await writeBatches(db,writes);
  await db.runTransaction(async tx=>{
   const [l,p,c0,h]=await Promise.all([tx.get(lease),tx.get(publicPtr),tx.get(privatePtr),tx.get(historyPtr)]),held=l.data(),before=p.data(),old=c0.data();
   if(held?.owner!==owner||held.expiresAt<=Date.now()||(old?.key||null)!==(acquired.checkpoint?.key||null)||(before?.epoch||null)!==(acquired.published?.epoch||null)||(before?.revision??null)!==(acquired.published?.revision??null))throw Error('Market writer changed during staging');
   tx.set(privatePtr,{...next,updatedAt:FieldValue.serverTimestamp()});
   if(publicData){if(publicData.historyManifest)tx.set(historyPtr,publicData.historyManifest);tx.set(publicPtr,{...publicData.manifest,publishedAt:FieldValue.serverTimestamp()})}
   tx.set(lease,{owner,mode:'firebase-minute',epoch:c.epoch,expiresAt:0});committed=true;
  });
  // The old checkpoint is no longer referenced; leave orphan cleanup to maintenance if deletion fails.
  if(acquired.checkpoint?.key&&acquired.checkpoint.key!==key){const old=privatePtr.collection('revisions').doc(acquired.checkpoint.key);try{const batch=db.batch();for(let i=0;i<acquired.checkpoint.chunks;i++)batch.delete(old.collection('chunks').doc(String(i)));batch.delete(old);await batch.commit()}catch(e){console.warn('Old checkpoint cleanup deferred:',e.message)}}
  return {epoch:c.epoch,revision:c.revision,ticks:out.ticks,lag:out.lag,published:!!publicData};
 }finally{
  if(!committed)await db.runTransaction(async tx=>{const l=await tx.get(lease);if(l.data()?.owner===owner)tx.set(lease,{...l.data(),expiresAt:0})}).catch(e=>console.warn('Writer lease release deferred:',e.message));
 }
}
module.exports={runFirebaseMarket,simulate,packCheckpoint,unpackCheckpoint,publicWrites,targetMinute};
