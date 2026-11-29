/* Shared market clock and deterministic stream primitives. Not yet connected to trading. */
(function(root){'use strict';
function createClock(){
 const VERSION='ninestock-market-v1', EPOCH=Date.UTC(2026,10,29,0,0,0), STEP=60000;
 function hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
 function slot(now){if(!Number.isSafeInteger(now)||now<EPOCH)throw new RangeError('invalid market time');return Math.floor((now-EPOCH)/STEP)}
 function at(n){if(!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(EPOCH+n*STEP))throw new RangeError('invalid slot');return EPOCH+n*STEP}
 function random(stream,n){at(n);if(typeof stream!=='string'||!stream)throw new TypeError('stream required');let s=hash(JSON.stringify([VERSION,stream,n]));return ()=>{s=(s+0x6D2B79F5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296}}
 function replay(last,target,limit=120){at(target);if(!Number.isSafeInteger(last)||last< -1||last>target||!Number.isSafeInteger(limit)||limit<1||limit>1440)throw new RangeError('invalid replay range');const end=Math.min(target,last+limit);return {slots:Array.from({length:end-last},(_,i)=>last+i+1),next:end,complete:end===target}}
 return Object.freeze({VERSION,EPOCH,STEP,slot,at,random,replay})
}
const api=createClock();if(typeof module==='object'&&module.exports)module.exports=api;else root.NineDeterministicClock=api;
})(typeof window==='undefined'?globalThis:window);
