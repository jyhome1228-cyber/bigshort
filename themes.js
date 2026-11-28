(function(root){
'use strict';
const H=3600000,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const catalog=[
['ai','AI 인프라 열풍',['AI','반도체','소프트웨어'],['통신','유통']],
['chip','반도체 슈퍼사이클',['반도체','제조','로봇'],['자동차','배터리']],
['bio','바이오·의료 혁신',['바이오','의료'],['금융','건설']],
['defense','방산 수주 확대',['방산','제조'],['물류','유통']],
['energy','에너지 공급 위기',['에너지'],['자동차','물류','화학']],
['battery','차세대 배터리 전환',['배터리','자동차','친환경'],['에너지']],
['robot','자동화 투자 확대',['로봇','AI','제조'],['물류','유통']],
['consumer','소비 회복',['유통','화장품','식품','게임'],['방산']],
['finance','금융·자본시장 회복',['금융','건설'],['바이오','AI']],
['logistics','공급망 재편',['물류','건설','제조'],['식품','유통']],
['digital','디지털 콘텐츠 성장',['게임','소프트웨어','통신'],['건설']]
].map(([id,name,leaders,lag])=>({id,name,leaders,lag}));
const phases=['formation','expansion','overheat','cooling'],labels={formation:'형성',expansion:'확산',overheat:'과열',cooling:'냉각'},pressure={formation:.000025,expansion:.000045,overheat:.000065,cooling:-.000055};
function init(s,now){return s.themes??={next:now+300000,seq:0,active:null,history:[],cooldowns:{}}}
function template(p){return catalog.find(t=>t.id===p?.id)}
function live(s,b){let a=s.assets[b[1]];return ['KR','US'].includes(b[0])&&a&&!a.dead&&!a.unlisted}
function publish(s,bases,p,now,title,body){let g=init(s,now),t=template(p),affected=bases.filter(b=>live(s,b)&&(t.leaders.includes(b[3])||t.lag.includes(b[3]))).map(b=>b[1]),n={id:'ALL',eventId:'THEME:'+ ++g.seq,category:'시장 테마',title:t.name+' · '+title,body,timestamp:now,time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}),affected,theme:t.id,phase:p.phase};g.history.unshift(n);g.history=g.history.slice(0,120);return n}
function duration(phase,rng){let r={formation:[1,2],expansion:[2,4],overheat:[1,2],cooling:[1,3]}[phase];return (r[0]+rng()*(r[1]-r[0]))*H}
function start(s,bases,t,now,rng){let g=init(s,now);if(g.active||!bases.some(b=>live(s,b)&&t.leaders.includes(b[3])))return [];let p={id:t.id,phase:'formation',since:now,due:now+duration('formation',rng),strength:.65+rng()*.7,started:now};g.active=p;return [publish(s,bases,p,now,'테마 형성','주목 산업: '+t.leaders.join(' · ')+'에 대한 투자 수요가 증가하고 있어요.')]}
function advance(s,bases,now,rng=Math.random){let g=init(s,now),p=g.active,out=[];if(p&&now>=p.due){let i=phases.indexOf(p.phase);if(i===3){out.push(publish(s,bases,p,now,'테마 종료','기존 투자 수요가 약화되고 다른 산업으로 관심이 이동할 수 있어요.'));g.cooldowns[p.id]=now+12*H;g.active=null;g.next=now+(15+rng()*45)*60000}else{p.phase=phases[i+1];p.since=now;p.due=now+duration(p.phase,rng);out.push(publish(s,bases,p,now,labels[p.phase]+' 국면', {expansion:'관련 산업에 투자 수요가 확산되고 있어요.',overheat:'거래 수요 과열로 가격 변동성이 확대돼요.',cooling:'차익 실현과 수요 감소로 가격 조정이 나타날 수 있어요.'}[p.phase]))}}
if(!g.active&&now>=g.next){let list=catalog.filter(t=>!(g.cooldowns[t.id]>now)&&bases.some(b=>live(s,b)&&t.leaders.includes(b[3])));if(list.length)out.push(...start(s,bases,list[Math.floor(rng()*list.length)],now,rng));else g.next=now+H}return out}
function signal(s,b){let p=s.themes?.active,t=template(p);if(!t||!live(s,b))return {drift:0,vol:1,volume:1,forecast:0,role:'neutral'};let lead=t.leaders.includes(b[3]),lag=t.lag.includes(b[3]);if(!lead&&!lag)return {drift:0,vol:1,volume:1,forecast:0,role:'neutral'};let d=pressure[p.phase]*p.strength*(lead?1:p.phase==='cooling'?-.45:-.38);return {drift:clamp(d,-.00015,.00015),vol:lead?(p.phase==='overheat'?1.6:1.2):1.05,volume:lead?(p.phase==='overheat'?2.5:1.5):1.1,forecast:lead?(p.phase==='cooling'?-.025:.045)*p.strength:(p.phase==='cooling'?.008:-.018)*p.strength,role:lead?'leader':'lag'}}
function summary(s,bases){let p=s.themes?.active,t=template(p),sectors={};for(let b of bases){if(!live(s,b))continue;let a=s.assets[b[1]],r=sectors[b[3]]??={sector:b[3],sum:0,count:0,turnover:0};r.sum+=(a.p/a.prev-1)*100;r.count++;r.turnover+=a.p*(a.volume||0)}return {active:p&&t?{...p,name:t.name,leaders:t.leaders,lag:t.lag,label:labels[p.phase]}:null,sectors:Object.values(sectors).map(x=>({...x,change:x.sum/x.count})).sort((a,b)=>b.change-a.change)}}
root.NineThemes={catalog,labels,init,start,advance,signal,summary};
})(typeof window==='undefined'?globalThis:window);