(function(root){
const depths=new WeakMap();
function tickSize(p){return p>=100000?100:p>=10000?10:p>=100?1:.01}
function quotes(a){
 const t=tickSize(a.p),mid=Math.max(1,Math.round(a.p/t)),epoch=a.bookAt||0,key=[a.p,a.volume||0,epoch].join('|'),cached=depths.get(a);if(cached?.key===key)return cached.q;
 const recent=(a.history||[]).filter(p=>Number.isFinite(p)&&p>0).slice(-12),lastMove=Math.abs(Number(a.bookMove)||0);
 const range=recent.length>1?(Math.max(...recent)-Math.min(...recent))/Math.max(.01,a.p):0,stress=Math.min(1,lastMove*160+range*8),half=1+Math.floor(stress*3);
 const liquidity=Math.max(.4,Math.min(3,Math.sqrt(Math.max(1,a.volume||0)/50000))),seed=(a.bookSeed||0)+Math.floor(epoch/2000),price=n=>Number((n*t).toFixed(2));
 let h=2166136261;for(const c of String(seed)+'|'+String(mid))h=Math.imul(h^c.charCodeAt(0),16777619);
 const rng=()=>{h=(h+0x6D2B79F5)|0;let v=Math.imul(h^h>>>15,1|h);v^=v+Math.imul(v^v>>>7,61|v);return ((v^v>>>14)>>>0)/4294967296};
 const tilt=Math.max(-.4,Math.min(.4,(Number(a.bookMove)||0)*65));
 const quantity=(i,side)=>Math.max(1,Math.round((70+rng()*650)*(1+i*.065)*liquidity*(1-.45*stress)*(1+side*tilt)));
 const asks=Array.from({length:10},(_,i)=>({p:price(mid+half+i),q:quantity(i,-1)})),bids=Array.from({length:10},(_,i)=>({p:price(mid-half-i),q:quantity(i,1)})).filter(v=>v.p>0);
 const reserveQty=Math.max(1,Math.round(asks.reduce((n,v)=>n+v.q,0)*3));const q={get ask(){return asks.find(v=>v.q>0)?.p??asks[0].p},get bid(){return bids.find(v=>v.q>0)?.p??bids[0]?.p??Math.max(t,a.p)},asks,bids,reserve:{buy:{used:0,qty:reserveQty},sell:{used:0,qty:reserveQty}},stress};depths.set(a,{key,q});return q
}
// Market orders can access finite, progressively priced reserve liquidity beyond the displayed ladder.
// Limit orders continue to consume only displayed eligible levels.
function plan(a,side,qty,limit){
 const empty={legs:[],filled:0,left:0,gross:0,average:0};
 if(!a||!Number.isFinite(a.p)||a.p<=0||!['buy','sell'].includes(side)||!Number.isSafeInteger(qty)||qty<=0)return empty;
 const marketOrder=limit===undefined,edge=marketOrder?(side==='buy'?Infinity:0):limit,book=quotes(a),levels=side==='buy'?book.asks:book.bids;
 let left=qty,legs=[];
 for(const v of levels){if(side==='buy'?v.p>edge:v.p<edge)break;const n=Math.min(left,Math.max(0,v.q));if(n>0){legs.push({level:v,p:v.p,qty:n});left-=n}if(!left)break}
 if(marketOrder&&left>0){
  const reserve=book.reserve[side],base=levels.at(-1)?.p??(side==='buy'?book.ask:book.bid),t=tickSize(a.p);
  // Three finite reserve bands. Splitting orders cannot reset consumed bands within this quote.
  for(let i=0;i<3&&left>0;i++){
   const start=Math.floor(reserve.qty*i/3),end=Math.floor(reserve.qty*(i+1)/3),available=Math.max(0,end-Math.max(start,reserve.used)),n=Math.min(left,available);
   const impact=(i+1)*(.0015+.0035*book.stress),raw=base*(1+(side==='buy'?impact:-impact)),p=Number((Math.max(t,side==='buy'?Math.ceil(raw/t)*t:Math.floor(raw/t)*t)).toFixed(2));
   if(n>0&&Number.isFinite(p)&&p>0){legs.push({level:null,p,qty:n,reserve:true,reserveState:reserve});left-=n}
  }
 }
 const filled=qty-left,gross=legs.reduce((n,v)=>n+v.p*v.qty,0);return {legs,filled,left,gross,average:filled?gross/filled:0};
}
function maxMarketBuy(a,cash){
 if(!a||!Number.isFinite(cash)||cash<=0||!Number.isFinite(a.p)||a.p<=0)return 0;
 const book=quotes(a),minPrice=book.asks[0]?.p;
 if(!Number.isFinite(minPrice)||minPrice<=0)return 0;
 let lo=0,hi=Math.min(1e12,Math.floor(Math.min(cash,1e15)/minPrice));
 while(lo<hi){const n=lo+Math.ceil((hi-lo)/2),p=plan(a,'buy',n);if(p.filled===n&&p.gross<=1e15&&p.gross+root.NineTrade.fee(p.gross)<=cash)lo=n;else hi=n-1}
 return lo;
}
function consume(p){for(const v of p.legs){if(v.level)v.level.q-=v.qty;else if(v.reserveState)v.reserveState.used+=v.qty}}
function init(s){s.orders??=[];s.fills??=[];s.orderSeq??=0}
function reserved(s,id){return (s.orders||[]).filter(o=>o.id===id&&o.side==='sell').reduce((n,o)=>n+o.qty,0)}
function available(s,id){return s.positions.filter(p=>p.id===id&&p.kind==='spot').reduce((n,p)=>n+p.qty,0)-reserved(s,id)}
function submit(s,id,side,qty,limit,now){init(s);if(!s.assets[id]||s.assets[id].dead||s.assets[id].unlisted||!Number.isSafeInteger(qty)||qty<=0||!Number.isFinite(limit)||limit<=0||limit>1e12||!Number.isFinite(qty*limit)||qty*limit>1e15||!['buy','sell'].includes(side))return false;let reservedFee=side==='buy'?root.NineTrade.fee(qty*limit):0;if(side==='buy'){if(qty*limit+reservedFee>s.cash)return false;s.cash-=qty*limit+reservedFee}else if(qty>available(s,id))return false;s.orders.push({n:++s.orderSeq,id,side,qty,limit,at:now,reservedFee});root.NineAlerts?.add(s,'trade','지정가 주문을 등록했어요',(root.NineAlertName?.(id)||id)+' · '+qty+'주 · '+Math.round(limit).toLocaleString('ko-KR')+'원',now,id,null,'orders');return true}
function cancel(s,n){init(s);let i=s.orders.findIndex(o=>o.n===n);if(i<0)return false;let o=s.orders.splice(i,1)[0];if(o.side==='buy')s.cash+=o.qty*o.limit+(o.reservedFee||0);root.NineAlerts?.add(s,'trade','지정가 주문이 취소됐어요',(root.NineAlertName?.(o.id)||o.id)+' · '+o.qty+'주',Date.now(),o.id,null,'orders');return true}
function amend(s,n,qty,limit,now){init(s);let o=s.orders.find(o=>o.n===n),a=o&&s.assets[o.id];if(!o||!a||a.dead||a.unlisted||!Number.isSafeInteger(qty)||qty<=0||!Number.isFinite(limit)||limit<=0||limit>1e12||qty*limit>1e15)return false;let fee=o.side==='buy'?root.NineTrade.fee(qty*limit):0;if(o.side==='buy'){let old=o.qty*o.limit+(o.reservedFee||0),next=qty*limit+fee;if(next>old+s.cash)return false;s.cash+=old-next}else if(o.side==='sell'){if(qty>available(s,o.id)+o.qty)return false}else return false;if(o.limit!==limit||qty>o.qty)o.at=now;o.qty=qty;o.limit=limit;o.reservedFee=fee;o.amendedAt=now;return true}
function record(s,id,side,qty,p,now,orderId=null){init(s);s.fills.unshift({id,side,qty,p,at:now,...(orderId===null?{}:{orderId})});s.fills=s.fills.slice(0,100);root.NineAlerts?.add(s,'trade','주문이 체결됐어요',(root.NineAlertName?.(id)||id)+' · '+({buy:'구매',sell:'판매',short:'공매도'}[side]||side)+' '+qty+'주 · '+Math.round(p).toLocaleString('ko-KR')+'원',now,id)}
function process(s,byId,session,now){init(s);let count=0;
let orders=[...s.orders].sort((a,b)=>a.id.localeCompare(b.id)||a.side.localeCompare(b.side)||(a.side==='buy'?b.limit-a.limit:a.limit-b.limit)||a.at-b.at||a.n-b.n);
for(const o of orders){let a=s.assets[o.id],x=byId(o.id);if(!a||!x)continue;if(a.dead){if(cancel(s,o.n))count++;continue}if(!session(x.market)||(root.NineActions&&!root.NineActions.tradable(s,o.id,now)))continue;
let p=plan(a,o.side,o.qty,o.limit);if(!p.filled)continue;
let realized=null;
let n=p.filled,gross=p.gross,fee=root.NineTrade.fee(gross);
if(o.side==='buy'){let oldReserve=o.reservedFee||0,newReserve=o.reservedFee===undefined?0:Math.min(oldReserve,root.NineTrade.fee(p.left*o.limit)),charged=o.reservedFee===undefined?0:Math.min(fee,oldReserve-newReserve+Math.max(0,n*o.limit-gross));s.cash+=n*o.limit-gross+oldReserve-newReserve-charged;o.reservedFee=newReserve;s.positions.push({id:o.id,kind:'spot',qty:n,entry:(gross+charged)/n})}
else{let ps=s.positions.filter(v=>v.id===o.id&&v.kind==='spot');if(ps.reduce((n,v)=>n+v.qty,0)<o.qty){if(cancel(s,o.n))count++;continue}let left=n,profit=0;for(let v of ps){let k=Math.min(left,v.qty);profit+=k*(p.average-v.entry);v.qty-=k;left-=k;if(!left)break}realized=profit-fee;root.NineStats?.record(s,now,o.id,'지정가 매도',profit-fee,gross);s.positions=s.positions.filter(v=>v.kind!=='spot'||v.qty>0);s.cash+=gross-fee}
consume(p);o.filled=(o.filled||0)+n;o.qty=p.left;if(!o.qty)s.orders=s.orders.filter(v=>v.n!==o.n);for(const v of p.legs)record(s,o.id,o.side,v.qty,v.p,now,o.n);if(realized!==null)s.fills[0].settlement={profit:realized,net:gross-fee};count++}return count}
function market(s,id,side,qty,now){let realized=null;if(!Number.isSafeInteger(qty)||qty<=0||!['buy','sell'].includes(side))return {ok:false};let a=s.assets[id];if(!a||a.dead||a.unlisted)return {ok:false};let p=plan(a,side,qty);if(p.filled!==qty||!Number.isFinite(p.gross)||p.gross>1e15)return {ok:false};let fee=root.NineTrade.fee(p.gross);
if(side==='buy'){if(p.gross+fee>s.cash)return {ok:false};s.cash-=p.gross+fee;s.positions.push({id,kind:'spot',qty:p.filled,entry:(p.gross+fee)/p.filled})}else{if(available(s,id)<qty)return {ok:false};let left=p.filled,profit=0;for(const v of s.positions.filter(v=>v.id===id&&v.kind==='spot')){let k=Math.min(left,v.qty);profit+=k*(p.average-v.entry);v.qty-=k;left-=k;if(!left)break}s.positions=s.positions.filter(v=>v.kind!=='spot'||v.qty>0);s.cash+=p.gross-fee;realized=profit-fee;root.NineStats?.record(s,now,id,'시장가 매도',profit-fee,p.gross)}
consume(p);for(const v of p.legs)record(s,id,side,v.qty,v.p,now);if(realized!==null)s.fills[0].settlement={profit:realized,net:p.gross-fee};return {ok:true,realized,filled:p.filled,left:p.left,gross:p.gross,fee}}
function capture(s,id,now){let a=s.assets[id];a.bars??=[];let t=Math.floor(now/60000)*60000,v=Math.max(0,a.volume>= (a.lastVol??a.volume)?a.volume-(a.lastVol??a.volume):a.volume);a.lastVol=a.volume;let last=a.bars[a.bars.length-1];if(last&&last.t===t){last.h=Math.max(last.h,a.p);last.l=Math.min(last.l,a.p);last.c=a.p;last.v+=v}else{a.bars.push({t,o:a.p,h:a.p,l:a.p,c:a.p,v});a.bars=a.bars.slice(-1440)}}
function aggregate(bars,minutes){let out=[];for(let b of bars){let t=Math.floor((b.t+32400000)/(minutes*60000))*minutes*60000-32400000,last=out[out.length-1];if(last&&last.t===t){last.h=Math.max(last.h,b.h);last.l=Math.min(last.l,b.l);last.c=b.c;last.v+=b.v}else out.push({...b,t})}return out}
root.NineBook={quotes,tickSize,plan,maxMarketBuy,market,init,reserved,available,submit,cancel,amend,record,process,capture,aggregate};
})(typeof window==='undefined'?globalThis:window);