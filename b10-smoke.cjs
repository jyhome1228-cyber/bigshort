'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),history=require('./market-history.cjs'),publisher=require('./market-publisher.cjs');
const root=vm.createContext({console,TextEncoder,TextDecoder});root.window=root;
const modules=['companies','economy','corporate','commodities','market','finance','orderbook','risk','bank','calendar','stats','safety','trading','actions','catalog','credit','volatility','major','speculation','crisis','survival','capital','merger','growth','themes','cycle','explore','archive','ipo','ai-investors','dashboard'];
for(const name of modules)vm.runInContext(fs.readFileSync(name+'.js','utf8'),root,{filename:name+'.js'});
const now=Date.UTC(2026,10,29,6),bases=root.NineCatalog.create(),s={cash:0,positions:[],orders:[],watch:[],news:[],assets:{},authoritativeMarket:true};let seed=42;const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
root.NineCatalog.init(s,bases);root.NineActions.init(s,now);root.NineIPO.ensure(s,bases,now);root.NineArchive.backfill(s,bases,now);history.init(s,bases,now);root.NineAI.init(s,now);
for(let i=0;i<12;i++){let t=now+i*3000;root.ThehanMarket.step(s,bases,t,rng);root.NineDashboard.capture(s,t);history.capture(s,bases,t)}
history.indexBackfill(s,bases,now+33000);
const snap=publisher.project(s,{epoch:'qa',revision:12,last:now+33000},bases,root.ThehanMarket.session,{});
assert.equal(snap.indices.length,6);assert.ok(snap.indices.every(v=>Number.isFinite(v)&&v>0));assert.equal(snap.indexPrev.length,6);assert.equal(snap.indexSeries.length,6);assert.equal(snap.historyVersion,2);
for(const shard of snap.shards){assert.equal(crypto.createHash('sha256').update(shard.json).digest('hex'),shard.sha256);assert.equal(JSON.parse(shard.json).length,shard.count)}
for(const row of snap.daily){assert.ok(row.bars.length<=365);for(const bar of row.bars){assert.ok(bar.h>=Math.max(bar.o,bar.c)&&bar.l<=Math.min(bar.o,bar.c));assert.ok(bar.source==='seeded'||bar.source==='observed')}}
const data=new Map();const ref=path=>({path,collection:n=>({doc:id=>ref(path+'/'+n+'/'+id)})});
function check(value,insideArray=false){if(Array.isArray(value)){assert.ok(!insideArray,'Nested Firestore array');for(const x of value)check(x,true)}else if(value&&typeof value==='object'&&!(value instanceof Date)){for(const x of Object.values(value))check(x,false)}}
const db={doc:ref,runTransaction:async fn=>{const writes=[];const result=await fn({get:async r=>({data:()=>data.get(r.path)}),set:(r,v)=>{check(v);writes.push([r.path,v])}});for(const [k,v] of writes)data.set(k,v);return result}};
(async()=>{const p=publisher.createPublisher(db,{serverTimestamp:()=>new Date()},'qa-writer');assert.equal(await p.publish(snap),true);const published=data.get('marketPublic/current');assert.equal(JSON.parse(published.indexSeriesJson).length,6);assert.equal(published.revision,12);assert.equal(await p.publish(snap),false);console.log('B10 smoke passed:',snap.count,'instruments',snap.daily.length,'history series')})().catch(e=>{console.error(e);process.exitCode=1});
