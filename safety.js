(function(root){
'use strict';
const MAX=1e12;
function positive(v){return Number.isFinite(v)&&v>0&&v<=MAX}
function inspect(s){let errors=[];for(let k of ['cash','deposit','loanLow','loanHigh'])if(!Number.isFinite(s[k]??0)||(s[k]??0)<-1e-5)errors.push(k);for(let [id,a] of Object.entries(s.assets||{}))if(!positive(a.p)||!positive(a.prev))errors.push('price:'+id);for(let p of s.positions||[])if(!s.assets[p.id]||!positive(p.entry)||!['spot','margin','borrow'].includes(p.kind)||(p.kind==='spot'?!Number.isSafeInteger(p.qty)||p.qty<=0:!positive(p.margin))||(p.kind==='borrow'&&(!Number.isSafeInteger(p.qty)||p.qty<=0))||(p.kind==='margin'&&(![1,2,3,5,10,20,50].includes(p.lev)||![1,-1].includes(p.direction))))errors.push('position:'+p.id);let reserved={};for(let o of s.orders||[]){if(!s.assets[o.id]||!positive(o.limit)||!Number.isSafeInteger(o.qty)||o.qty<=0||!['buy','sell'].includes(o.side))errors.push('order:'+o.id);if(o.side==='sell')reserved[o.id]=(reserved[o.id]||0)+o.qty}for(let id of Object.keys(reserved))if(reserved[id]>(s.positions||[]).filter(p=>p.id===id&&p.kind==='spot').reduce((n,p)=>n+p.qty,0))errors.push('reserve:'+id);return errors}
function validAmount(n){return Number.isSafeInteger(n)&&n>0&&n<=MAX}
function save(storage,key,s){let errors=inspect(s);if(errors.length)return {ok:false,reason:'계좌 데이터 검증 오류: '+errors[0]};try{storage.setItem(key,JSON.stringify(s));return {ok:true}}catch(e){return {ok:false,reason:'저장 공간 부족 또는 저장 권한 오류'}}}
root.NineSafety={inspect,validAmount,save,MAX};
})(typeof window==='undefined'?globalThis:window);