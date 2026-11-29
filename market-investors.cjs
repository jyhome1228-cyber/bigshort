'use strict';
const styles={value:'가치 투자',momentum:'추세 추종',dividend:'배당 중심',balanced:'분산 투자',quality:'우량주 중심',growth:'성장주 중심',contrarian:'역발상 투자',defensive:'방어적 투자',theme:'테마 순환',global:'해외 주식 중심'};
const risks={safe:'안정형',balanced:'균형형',aggressive:'공격형',extreme:'초고위험형'};
function project(s,now){return (s.aiInvestors?.agents||[]).map((a,i)=>{
 const holdings=Object.entries(a.holdings||{}).filter(([id,h])=>Number.isSafeInteger(h.qty)&&h.qty>0&&Number.isFinite(h.entry)&&h.entry>0).map(([id,h])=>{const price=s.assets[id]?.terminalPrice??s.assets[id]?.p??0;return {id,qty:h.qty,entry:h.entry,price,value:h.qty*price,profit:h.qty*(price-h.entry)}});
 const equity=a.cash+holdings.reduce((n,h)=>n+h.value,0),initialCapital=a.initialCapital||20000000;
 if(!Number.isFinite(equity)||!Number.isFinite(a.cash)||a.cash<-.001)throw Error('Invalid simulated investor account');
 return {id:'SIM-'+String(i+1).padStart(2,'0'),name:a.name,kind:'simulated',label:'가상 투자자',automated:true,style:styles[a.style]||'분산 투자',risk:risks[a.risk]||'균형형',initialCapital,cash:a.cash,equity,returnRate:(equity/initialCapital-1)*100,realized:a.realized||0,holdings,trades:(a.trades||[]).filter(t=>Number.isFinite(t.at)&&t.at<=now).slice(0,20).map(t=>({id:t.id,side:t.side,qty:t.qty,price:t.price,at:t.at,amount:t.amount,profit:Number.isFinite(t.profit)?t.profit:null})),at:now};
 }).sort((a,b)=>b.equity-a.equity||a.id.localeCompare(b.id))}
module.exports={project};
