/* D11 isolated in-memory spot trading pilot; never writes a live account. */
(function(root){'use strict';
function createTradingPilot(clock,products,book,safety,actions,bridge,initial){
 if(clock?.VERSION!=='ninestock-market-v1'||products?.VERSION!=='D07-v1'||typeof book?.market!=='function'||typeof safety?.inspect!=='function'||actions?.VERSION!=='D06-v1'||bridge?.VERSION!=='D08-v1')throw Error('pilot dependencies required');
 const clone=x=>JSON.parse(JSON.stringify(x)),VERSION='D11-v1';
 let state=initial?clone(initial):{cash:20000000,initialCapital:20000000,assets:{},positions:[],orders:[],fills:[],actions:{ipos:{}},pilotReceipts:{}};
 if(safety.inspect(state).length)throw Error('invalid initial pilot account');
 let lastAt=-1;
 const time=now=>{const at=clock.at(clock.slot(now));if(at<lastAt)throw Error('market clock moved backwards');return at};
 function project(s,id,at){const q=products.quote(id,at);if(q.at!==at||q.dead||!Number.isFinite(q.p)||q.p<=0||!Number.isFinite(q.prev)||q.prev<=0)throw Error('unsupported or terminal quote: '+id);s.assets[id]={p:q.p,prev:q.prev,volume:q.volume||0,history:[q.prev,q.p]};return q}
 function atomic(now,fn){const at=time(now),next=clone(state);const result=fn(next,at);if(result===false||result?.ok===false)return {ok:false,reason:'order rejected'};const errors=safety.inspect(next);if(errors.length)throw Error('account validation: '+errors.join(','));state=next;lastAt=at;return {ok:true,result,at}}
 function market(id,side,qty,now){return atomic(now,(s,at)=>{const q=project(s,id,at);if(!q.active)throw Error('market closed');return book.market(s,id,side,qty,at)})}
 function limit(id,side,qty,price,now){return atomic(now,(s,at)=>{project(s,id,at);return book.submit(s,id,side,qty,price,at)})}
 function cancel(n,now){return atomic(now,s=>book.cancel(s,n))}
 function refresh(now){return atomic(now,(s,at)=>{const ids=[...new Set([...s.positions.map(p=>p.id),...s.orders.map(o=>o.id)])],active=new Set();for(const id of ids){const q=project(s,id,at);if(q.active)active.add(id)}return book.process(s,id=>({market:id}),id=>active.has(id),at)})}
 function snapshot(){return clone(state)}
 return Object.freeze({VERSION,market,limit,cancel,refresh,snapshot});
}
if(typeof module==='object'&&module.exports)module.exports=createTradingPilot;else root.NineDeterministicTradingPilot=createTradingPilot;
})(typeof window==='undefined'?globalThis:window);
