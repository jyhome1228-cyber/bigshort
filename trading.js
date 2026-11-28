(function(root){
const rate=.00015;
function fee(n){return Math.ceil(n*rate)}
function total(q,p){return q*p+fee(q*p)}
function max(c,p){if(!Number.isFinite(p)||p<=0)return 0;let q=Math.max(0,Math.floor(c/(p*(1+rate))));while(q>0&&total(q,p)>c)q--;return q}
function preview(s,id,q,p){let h=root.NineDetail.holdings(s,id);return {qty:h.qty+q,average:(h.cost+total(q,p))/(h.qty+q),cost:total(q,p),fee:fee(q*p),pnl:(h.qty+q)*s.assets[id].p-h.cost-total(q,p)}}
root.NineTrade={fee,total,max,preview};
})(typeof window==='undefined'?globalThis:window);