'use strict';
// B03: offline, read-only market rebasing plan. Never edits a live checkpoint or Firestore.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const VERSION='B03-v1',STARTS=[2500,850,15000,5000,38000,20],MOVES=[.0032,-.0048,.0072,-.0024,.0015,-.0125];
const finite=n=>Number.isFinite(n)&&n>0;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const unit=id=>crypto.createHash('sha256').update(VERSION+':'+id).digest().readUInt32LE(0)/4294967296;
const round=n=>Math.round(n*100)/100;
function plan(checkpoint){
 if(!checkpoint||typeof checkpoint.epoch!=='string'||!Number.isSafeInteger(checkpoint.revision)||!Number.isFinite(checkpoint.last)||!checkpoint.state?.assets)throw Error('Invalid market checkpoint');
 const s=checkpoint.state,rows=[],skipped=[],issues=[];
 for(const [id,a] of Object.entries(s.assets).sort(([a],[b])=>a.localeCompare(b))){
  if(a.dead||a.unlisted||a.terminalPrice!==undefined){skipped.push({id,reason:'dead, unlisted or terminal'});continue}
  if(!finite(a.p)||!finite(a.prev))throw Error('Invalid quote '+id);
  const derivative=/-[LS][1235]$/.test(id),anchor=derivative?10000:finite(a.initial)?a.initial:finite(a.fair)?a.fair:a.prev;
  const prev=Math.max(1,round(anchor)),move=(unit(id)-.5)*.024;
  const price=Math.max(.01,round(prev*(1+move))),scale=price/a.p;
  rows.push({id,oldPrice:a.p,oldPrev:a.prev,price,prev,changePct:round((price/prev-1)*100),scale,derivative});
 }
 // Derivative opening return must correspond to the underlying return.
 const byId=new Map(rows.map(r=>[r.id,r]));
 for(const r of rows.filter(r=>r.derivative)){
  const m=r.id.match(/-([LS])([1235])$/),base=byId.get(r.id.slice(0,-3));
  if(!base){issues.push('Missing active underlying: '+r.id);continue}
  const lev=Number(m[2])*(m[1]==='S'?-1:1);r.price=Math.max(.01,round(r.prev*(1+lev*(base.price/base.prev-1))));r.scale=r.price/r.oldPrice;r.changePct=round((r.price/r.prev-1)*100);
 }
 const indices=STARTS.map((prev,i)=>({id:i,prev,price:round(prev*(1+MOVES[i])),changePct:round(MOVES[i]*100)}));
 const pending=(v)=>Object.keys(v||{}).length;
 if(pending(s.capital?.pending)||pending(s.merger?.pending))issues.push('Pending corporate actions require reconciliation');
 if(Object.values(s.actions?.ipos||{}).some(p=>!p.settled&&p.qty>0))issues.push('Reserved IPO quantities require reconciliation');
 if((s.positions||[]).length||(s.orders||[]).length)issues.push('Checkpoint contains positions or orders');
 return {version:VERSION,source:{epoch:checkpoint.epoch,revision:checkpoint.revision,at:checkpoint.last},mode:'dry-run-only',indices,rows,skipped,issues,summary:{active:rows.length,excluded:skipped.length,up:rows.filter(r=>r.changePct>0).length,down:rows.filter(r=>r.changePct<0).length,flat:rows.filter(r=>r.changePct===0).length,maxAbsMove:Math.max(0,...rows.map(r=>Math.abs(r.changePct)))},requirements:['Freeze trading and stop writer','Back up checkpoint and Firestore','Reconcile account positions, cost bases, orders, IPO reservations and corporate actions','Rebuild price histories and index history for the new baseline','Publish coordinated new epoch or explicit migration revision','Verify two accounts before reopening']};
}
function selfTest(){
 const checkpoint={epoch:'test',revision:1,last:1,state:{assets:{ABC:{p:200,prev:180,initial:100},'ABC-L5':{p:20000,prev:10000},'ABC-S3':{p:5000,prev:10000},DEAD:{p:0,dead:true},IPO:{p:1,unlisted:true}}}};
 const original=JSON.stringify(checkpoint),a=plan(checkpoint),b=plan(checkpoint);
 assert.deepEqual(a,b);assert.equal(JSON.stringify(checkpoint),original);assert.equal(a.indices.length,6);assert.equal(a.rows.length,3);assert.equal(a.skipped.length,2);
 const base=a.rows.find(r=>r.id==='ABC');for(const r of a.rows.filter(r=>r.derivative)){const lev=Number(r.id.at(-1))*(r.id.includes('-S')?-1:1);assert.ok(Math.abs(r.price/r.prev-1-lev*(base.price/base.prev-1))<.000002)}
 assert.equal(a.mode,'dry-run-only');return 'B03 dry-run tests passed';
}
if(require.main===module){if(process.argv[2]==='--self-test'){console.log(selfTest())}else{const file=process.argv[2];if(!file||process.argv.length!==3)throw Error('Usage: node market-rebase.cjs <checkpoint.json> (prints plan only)');const raw=fs.readFileSync(file,'utf8');const result=plan(JSON.parse(raw));result.source.sha256=crypto.createHash('sha256').update(raw).digest('hex');console.log(JSON.stringify(result,null,2))}}
module.exports={plan,selfTest};
