/* D08 candidate: read-only account transition and settlement planning. No live writes; activation and atomic persistence are separate. */
(function(root){'use strict';
function createAccountBridge(clock,products,actions,safety){
 if(clock?.VERSION!=='ninestock-market-v1'||products?.VERSION!=='D07-v1'||actions?.VERSION!=='D06-v1'||typeof safety?.inspect!=='function')throw Error('D08 dependencies required');
 const VERSION='D08-v1',clone=v=>JSON.parse(JSON.stringify(v)),MAX=1e12,own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),protectedKeys=['cash','initialCapital','positions','orders','fills','deposit','loanLow','loanHigh','financeLedger','bankStatements','bankApplications','welcomeGift','watch','stats','alerts','exitRules','personal','profileInfo','actions'];
 function preview(state,now){
  if(!state||!state.assets||!Array.isArray(state.positions)||!Array.isArray(state.orders||[]))throw Error('invalid account');
  const issues=safety.inspect(state);if(issues.length)return {ok:false,issues:issues.slice(),state:null};
  const at=clock.at(clock.slot(now)),ids=[...new Set([...state.positions.map(p=>p.id),...(state.orders||[]).map(o=>o.id)])].sort(),quotes={},warnings=[];
  for(const id of ids){try{const q=products.quote(id,at);if(!q||q.at!==at||!Number.isFinite(q.p)||q.p<0||q.p>MAX||!Number.isFinite(q.prev)||q.prev<0||q.prev>MAX)throw Error('invalid quote');if(q.dead||q.p===0||q.prev===0){warnings.push({id,reason:'terminal settlement requires review'});continue}if(state.assets[id]?.dead||state.assets[id]?.unlisted){warnings.push({id,reason:'legacy listing status requires review'});continue}quotes[id]=q}catch(e){warnings.push({id,reason:'unmapped or invalid common quote'})}}
  // A pending legacy IPO cannot be silently converted to a new market schedule.
  for(const [id,p] of Object.entries(state.actions?.ipos||{}))if(!p.settled&&p.qty>0)warnings.push({id,reason:'pending legacy IPO requires review'});
  if(warnings.length)return {ok:false,at,issues:warnings,state:null};
  const next=clone(state);for(const [id,q] of Object.entries(quotes)){const a=next.assets[id];a.p=q.p;a.prev=q.prev;a.volume=q.volume??0;a.history=[q.prev,q.p];delete a.bars;delete a.histDaily;delete a.histSeed;}
  for(const k of protectedKeys)if(JSON.stringify(state[k])!==JSON.stringify(next[k]))throw Error('protected account field changed: '+k);
  const errors=safety.inspect(next);if(errors.length)return {ok:false,at,issues:errors,state:null};
  return {ok:true,at,version:VERSION,quotes:clone(quotes),state:next,requiresTradingReview:true};
 }
 // Settlement plans are read-only and require an explicit eligibility snapshot captured at the record time.
 function dividendPlan(row,eligibility,receipts,now){
  if(!row||!eligibility||eligibility.eventId!==row.eventId||eligibility.recordAt!==row.recordAt||eligibility.capturedAt!==row.recordAt)throw Error('record-time eligibility required');
  if(own(receipts||{},row.eventId))return {duplicate:true,eventId:row.eventId};
  const p=actions.dividendPreview(row,eligibility.shares,eligibility.shortShares,now);return {...p,duplicate:false,requiresAtomicCommit:true};
 }
 function ipoPlan(row,subscription,receipts,now){
  if(!row||!subscription||subscription.eventId!==row.eventId||subscription.id!==row.id||subscription.price!==row.price||subscription.reserved!==subscription.qty*row.price||!Number.isSafeInteger(subscription.reserved)||subscription.reserved<0)throw Error('verified reservation required');
  if(own(receipts||{},row.eventId))return {duplicate:true,eventId:row.eventId};
  return {...actions.allocation(row,subscription.qty,now),duplicate:false,requiresAtomicCommit:true};
 }
 return Object.freeze({VERSION,preview,dividendPlan,ipoPlan});
}
if(typeof module==='object'&&module.exports)module.exports=createAccountBridge;else root.NineDeterministicAccountBridge=createAccountBridge;
})(typeof window==='undefined'?globalThis:window);
