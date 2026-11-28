(function(root){
'use strict';
// All headlines are fictional scenarios, never real news.
const templates=[
['trade','무역 갈등 심화','경제','관세 협상이 결렬되면서 수출 기업의 비용 부담이 커질 수 있어요.',{'반도체':-.025,'자동차':-.03,'제조':-.02,'물류':-.015},{GOLD:.012},'무역 협상 재개',.65],
['war','해외 지역 군사적 긴장 고조','국제정세','해외 분쟁으로 에너지 공급과 운송 경로에 불확실성이 생겼어요.',{'방산':.045,'에너지':.035,'자동차':-.02,'물류':-.025},{OIL:.045,NGAS:.035,GOLD:.025},'휴전 협상 소식',.7],
['rates','중앙은행 기준금리 인상','통화정책','시장 전망보다 높은 금리가 성장기업의 자금 조달 비용에 영향을 줄 수 있어요.',{'금융':.018,'AI':-.025,'바이오':-.025,'건설':-.035,'소프트웨어':-.02},{GOLD:-.015},'금리 동결 가능성 확대',.45],
['cut','중앙은행 기준금리 인하','통화정책','금리 부담 완화에 따라 기업 투자와 소비 회복 기대가 높아졌어요.',{'금융':-.012,'AI':.023,'건설':.03,'유통':.015,'자동차':.015},{GOLD:.012},'경기 회복 전망 조정',.35],
['quake','해외 생산시설 자연재해 피해','자연재해','자연재해로 일부 생산 및 운송 일정이 지연되고 있어요.',{'반도체':-.028,'물류':-.02,'제조':-.022,'건설':.018},{COPR:.02},'생산시설 복구 진행',.65],
['mine','신규 보석 광산 매장량 확인','광물','새로운 공급원이 확인돼 보석 공급 확대가 예상돼요.',{'화장품':0},{TURQ:-.04,OPAL:-.025,EMER:-.02},'광산 개발 일정 발표',-.35],
['export','희귀광물 수출 제한 발표','광물','수출 제한으로 희귀광물 및 관련 소재 조달 비용이 높아질 수 있어요.',{'반도체':-.018,'배터리':-.028,'로봇':-.015},{TURQ:.04,LITH:.035,COPR:.02,DIAM:.025},'수출 제한 일부 완화',.7],
['oil','원유 생산 감축 합의','에너지','생산량 감소 전망에 에너지 공급 부족 우려가 커졌어요.',{'에너지':.03,'자동차':-.022,'물류':-.022},{OIL:.05,NGAS:.025},'생산량 재협상',.55],
['ai','차세대 인공지능 기술 상용화','기술','새로운 기술이 공개되면서 연산 장비와 자동화 수요 확대가 예상돼요.',{'AI':.035,'반도체':.03,'로봇':.025,'소프트웨어':.018},{COPR:.01},'상용화 일정 및 비용 공개',-.35],
['bank','금융기관 유동성 불안','금융','금융기관의 자금 조달 문제로 위험자산에 대한 경계감이 높아졌어요.',{'금융':-.055,'건설':-.035,'AI':-.025,'유통':-.018},{GOLD:.035,SILV:.015},'유동성 지원 대책 발표',.75],
['food','주요 농산물 작황 악화','농산물','기상 조건 변화로 농산물 생산량 감소 전망이 나왔어요.',{'식품':-.025,'유통':-.012},{WHEAT:.045,COFF:.035},'수확 전망 재조정',.5],
['health','신규 치료 기술 연구 성과 발표','바이오','연구기관이 새로운 치료 기술의 초기 성과를 발표했어요.',{'바이오':.04},{},'추가 임상 검증 결과 공개',-.35],
['consumer','소비심리 개선 발표','경제','소비 지표가 예상보다 좋아 내수 기업 실적 기대가 높아졌어요.',{'유통':.025,'화장품':.025,'게임':.018,'식품':.012},{DIAM:.012,RUBY:.015,SAPH:.012},'소비 전망 수정',-.3],
['cyber','기업 네트워크 장애 확산','기술','기업들의 서비스 장애가 발생해 복구 비용 및 보안 수요에 관심이 모이고 있어요.',{'통신':-.02,'금융':-.012,'소프트웨어':.012},{},'서비스 복구 및 원인 조사',.6],
['battery','차세대 배터리 기술 발표','기술','새로운 전지 기술에 대한 기대가 관련 소재와 자동차 시장으로 확산되고 있어요.',{'배터리':.035,'자동차':.02},{LITH:.028,COPR:.012},'양산 가능성 검토',-.4],
['shipping','국제 운송 차질 발생','공급망','항만 물류 지연으로 운송 비용과 수입 물가가 오를 수 있어요.',{'물류':.012,'유통':-.02,'제조':-.018},{OIL:.012,WHEAT:.018},'운송 경로 정상화',.65]
];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function init(state,now){return state.economy??={next:now+60000,seq:0,chains:[],pending:{},latest:[]}}
function emit(state,bases,t,now,rng,follow,chain){let e=init(state,now),[type,title,category,body,sectors,commodities,followTitle,reverse]=t;let intensity=.65+rng()*.7,sign=follow?-reverse:1,affected=[];for(const b of bases){if(b[0]==='ETF')continue;let raw=b[0]==='COM'?(commodities[b[1]]||0):(sectors[b[3]]||0);if(!raw)continue;let impact=raw*intensity*sign*(.7+rng()*.6);e.pending[b[1]]=clamp((e.pending[b[1]]||0)+impact,-.2,.2);affected.push(b[1])}let item={id:'ALL',eventId:'E'+(++e.seq),category,title:follow?followTitle:title,body:(follow?'앞선 '+title+' 사건의 후속 보도예요. 기존 전망이 달라질 수 있어요.':body),time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}),timestamp:now,affected,chain:chain||'C'+e.seq};e.latest.unshift(item);e.latest=e.latest.slice(0,40);return item}
function marketBulletins(state,bases,now){let e=init(state,now),day=Math.floor((now+32400000)/86400000),start=day*86400000-32400000,out=[];e.bulletins??={};if(e.bulletinDay!==day){e.bulletins={};e.bulletinDay=day}for(let [market,h,kind] of [['KR',8,'개장'],['KR',20,'마감'],['US',10,'마감'],['US',18,'개장']]){let at=start+h*3600000,key=market+kind;if(now<at||e.bulletins[key])continue;e.bulletins[key]=true;if(now-at>60000)continue;let rows=bases.filter(b=>b[0]===market&&state.assets[b[1]]&&!state.assets[b[1]].dead&&!state.assets[b[1]].unlisted),up=0,down=0;for(let b of rows){let a=state.assets[b[1]];if(a.p>a.prev)up++;else if(a.p<a.prev)down++}let name=market==='KR'?'국내':'미국';out.push({id:'ALL',eventId:'SESSION:'+day+':'+key,category:'시장 브리핑',title:name+' 시장 '+kind,body:kind==='개장'?name+' 가상 주식시장의 거래가 시작됐어요. 상장 기업 '+rows.length+'개를 확인할 수 있어요.':name+' 가상 주식시장 거래가 마감됐어요. 상승 '+up+'개, 하락 '+down+'개, 보합 '+(rows.length-up-down)+'개 종목으로 집계됐어요.',timestamp:now,time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}),market,importance:'일반',sentiment:'neutral',fictional:true,affected:[]})}return out}
function advance(state,bases,now,rng=Math.random){let e=init(state,now),out=marketBulletins(state,bases,now);let due=e.chains.filter(c=>c.at<=now);e.chains=e.chains.filter(c=>c.at>now);for(const c of due)if(templates[c.index])out.push(emit(state,bases,templates[c.index],now,rng,true,c.chain));if(now>=e.next){e.recent??=[];let pool=templates.map((_,i)=>i).filter(i=>!e.recent.includes(i));if(!pool.length){e.recent=[];pool=templates.map((_,i)=>i)}let i=pool[Math.floor(rng()*pool.length)];e.recent.push(i);e.recent=e.recent.slice(-6);let item=emit(state,bases,templates[i],now,rng,false);item.importance='주요';item.fictional=true;out.push(item);if(rng()<.8)e.chains.push({index:i,chain:item.chain,at:now+(15+rng()*75)*60000});e.next=now+(30+rng()*30)*60000}return out}
function consume(state,id){let e=state.economy;if(!e)return 0;let p=e.pending[id]||0;delete e.pending[id];return p}
root.ThehanEconomy={advance,consume,templates};
})(typeof window==='undefined'?globalThis:window);
