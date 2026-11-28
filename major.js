(function(root){
'use strict';
const MIN=60000,DAY=86400000,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const catalog=[
['독점 공급 계약','글로벌 고객사와 장기 독점 공급 계약을 체결했어요.',.2,.8,[],1],
['세계 최초 기술 상용화','새로운 핵심 기술의 상용화에 성공했어요.',.35,1.5,['AI','반도체','로봇','소프트웨어','배터리'],1],
['신약 개발 성공','핵심 치료제의 개발 목표를 달성했다고 발표했어요.',.45,1.5,['바이오','의료'],1],
['역대 최대 실적','시장 예상치를 크게 웃도는 실적 전망을 공개했어요.',.15,.65,[],1],
['글로벌 시장 진출','해외 주요 시장의 신규 사업 계약을 확보했어요.',.15,.65,[],1],
['차세대 에너지 기술','새로운 에너지 생산 기술의 상용화 계약을 발표했어요.',.25,1.2,['에너지','친환경','배터리'],1],
['대규모 자사주 소각 계획','이사회가 대규모 자사주 소각 계획을 공개했어요.',.1,.35,[],1],
['초대형 투자 유치','장기 사업 확대를 위한 신규 투자 계약을 발표했어요.',.3,1.8,[],1],
['회계 부정 적발','회계 조사 결과 중대한 재무보고 문제가 확인됐어요.',.2,.65,[],-1],
['핵심 기술 유출','핵심 연구자료 유출에 대한 공식 조사 결과가 발표됐어요.',.15,.5,['AI','반도체','로봇','소프트웨어','바이오','방산','배터리'],-1],
['대규모 계약 파기','주요 매출처와의 대형 계약이 종료됐어요.',.15,.55,[],-1],
['글로벌 규제 제재','주요 시장에서 사업 제한 조치가 발표됐어요.',.12,.45,[],-1],
['대규모 제품 리콜','품질 문제로 대규모 회수와 비용 부담이 발생했어요.',.12,.5,['자동차','식품','화장품','제조','의료','배터리'],-1],
['핵심 임상 실패','주요 치료제의 개발 목표를 충족하지 못했어요.',.25,.75,['바이오','의료'],-1],
['대규모 자금 조달 실패','신규 자금 조달 계획이 무산됐어요.',.2,.65,[],-1],
['경영진 비리 확인','경영진 관련 중대한 위법 행위가 확인됐어요.',.2,.7,[],-1]];
const weights={prime:.55,quality:.8,normal:1,growth:1.2,theme:1.5,penny:1.8,risk:2};
function init(s,now){return s.major??={next:now+15*MIN,seq:0,history:[],cooldowns:{},pending:{}}}
function pick(items,weights,rng){let total=weights.reduce((a,b)=>a+b,0),v=rng()*total;for(let i=0;i<items.length;i++){v-=weights[i];if(v<0)return items[i]}return items.at(-1)}
function apply(s,b,e,now,rng=Math.random){let a=init(s,now),type=root.NineVolatility.get(s,b,now),sign=e[5],raw=e[2]+(e[3]-e[2])*rng(),boost=type.key==='penny'||type.key==='risk'?1.4:type.key==='theme'?1.15:1,amount=sign>0?clamp(raw*boost,.01,3):-clamp(raw*boost,.01,.85);if(a.pending[b[1]])return null;let n={id:b[1],eventId:'MAJOR:'+ ++a.seq,category:'공식 공시',major:true,title:b[2]+' · '+e[0],body:e[1]+' 시장 가격에 큰 변동이 발생할 수 있어요.',timestamp:now,time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})};a.pending[b[1]]={log:Math.log1p(amount),remaining:Math.round(20+rng()*40)};a.cooldowns[b[1]]=now+6*60*MIN;a.history.unshift(n);a.history=a.history.slice(0,150);root.NineCredit.impact(s,b,now,clamp(amount*.18,-.15,.15),'공식 공시');return n}
function advance(s,bases,now,rng=Math.random){let a=init(s,now);if(now<a.next)return [];a.next=now+(20+rng()*40)*MIN;let eligible=bases.filter(b=>['KR','US'].includes(b[0])&&root.ThehanMarket.session(b[0],now)&&root.NineActions.tradable(s,b[1],now)&&!a.pending[b[1]]&&!s.speculation?.active?.[b[1]]&&!root.NineCrisis?.status(s,b[1])&&!root.NineMerger?.involved(s,b[1])&&!(a.cooldowns[b[1]]>now));if(!eligible.length)return [];let b=pick(eligible,eligible.map(b=>weights[root.NineVolatility.get(s,b,now).key]||1),rng),choices=catalog.filter(e=>!e[4].length||e[4].includes(b[3])),e=choices[Math.floor(rng()*choices.length)],n=apply(s,b,e,now,rng);return n?[n]:[]}
function consume(s,id){let p=s.major?.pending[id];if(!p)return 0;let r=p.log/p.remaining;p.log-=r;if(--p.remaining<=0)delete s.major.pending[id];return r}
root.NineMajor={catalog,init,apply,advance,consume};
})(typeof window==='undefined'?globalThis:window);