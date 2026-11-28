(function(root){
'use strict';
const DAY=86400000,KST=9*3600000,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
const day=t=>Math.floor((t+KST)/DAY);
const company=b=>b[0]==='KR'||b[0]==='US';
const items=[
['공식 공시','대규모 공급 계약 체결','새로운 고객사와 공급 계약을 체결했어요. 향후 매출이 늘어날 가능성이 있어요.',.035],
['공식 공시','주요 공급 계약 해지','기존 계약이 종료되어 향후 매출 전망이 불확실해졌어요.',-.045],
['기업 소식','신제품 출시','신제품을 공개했어요. 실제 판매 성과는 아직 확인되지 않았어요.',.023],
['기업 소식','신제품 출시 지연','품질 검증에 시간이 더 필요해 출시 일정이 미뤄졌어요.',-.025],
['공식 공시','대표이사 교체','이사회가 경영진 교체를 발표했어요. 새로운 경영 방향에 관심이 모이고 있어요.',-.008],
['미확인 소문','대표이사 건강 이상설','경영진 일정이 취소됐다는 소문이 나왔어요. 회사의 공식 확인은 아직 없어요.',-.026],
['미확인 소문','경영권 분쟁 가능성','주요 주주 간 갈등 가능성이 제기됐어요. 확정된 내용은 아니에요.',-.019],
['공식 공시','회계 조사 착수','회사가 회계 관련 조사를 받고 있다고 공시했어요. 조사 결과는 아직 나오지 않았어요.',-.055],
['공식 공시','자사주 매입 계획','회사가 자기 주식을 매입할 계획을 밝혔어요.',.028],
['공식 공시','유상증자 계획','새 주식 발행을 통한 자금 조달 계획을 발표했어요. 기존 주주의 지분이 희석될 수 있어요.',-.035],
['기업 소식','해외 시장 진출','신규 해외 판매망 구축 계획을 공개했어요.',.018],
['기업 소식','생산시설 가동 중단','시설 점검으로 일부 생산이 중단됐어요.',-.03],
['애널리스트 전망','실적 전망 상향','분석기관이 향후 이익 전망을 높였어요. 실제 실적은 다를 수 있어요.',.02],
['애널리스트 전망','실적 전망 하향','분석기관이 비용 증가를 이유로 이익 전망을 낮췄어요.',-.021],
['공식 공시','인수합병 검토','새로운 사업 확보를 위한 인수합병 검토 사실을 밝혔어요. 계약은 확정되지 않았어요.',.018],
['기업 소식','직원 파업 발생','노사 협의가 지연되면서 일부 업무에 차질이 생겼어요.',-.023],
['공식 공시','배당 확대 계획','이사회가 배당 확대 방안을 공개했어요. 실제 지급은 별도 일정에 따릅니다.',.016],
['기업 소식','특허 분쟁 발생','기술 관련 권리 분쟁으로 법률 비용이 증가할 수 있어요.',-.022],
['기업 소식','연구개발 성과 공개','신규 기술의 초기 검증 결과를 공개했어요. 상용화까지는 시간이 필요해요.',.025],
['기업 소식','제품 리콜 발표','품질 문제로 일부 제품을 회수하기로 했어요.',-.04]
];
function init(s,now){return s.corporate??={next:now+20000,seq:0,profiles:{},pending:{},history:{},follow:[]}}
function schedule(b,now){let h=hash(b[1]),d=day(now),offset=h%7;let slot=b[0]==='KR'?9*60+30+(h%330):18*60+30+(h%300);let target=d+((offset-d%7+7)%7);let at=target*DAY-KST+slot*60000;if(at<=now)at+=7*DAY;return at}
function record(s,b,now){let c=init(s,now),id=b[1],h=hash(id);if(!c.profiles[id]){let a=s.assets[id],shares=root.ThehanMarket?.profile(b).shares||10000000,eps=a.p/Math.max(1,a.per||15),profit=Math.round(eps*shares/4),revenue=Math.round(profit/(.05+(h%180)/1000));c.profiles[id]={next:schedule(b,now),revenue,profit,forecastRevenue:Math.round(revenue*(1.02+(h%9)/100)),forecastProfit:Math.round(profit*(1.01+(h%11)/100)),reports:[],shares}}return c.profiles[id]}
function publish(s,b,now,category,title,body,impact,extra={}){let c=init(s,now),id=b[1],n={id,eventId:'CORP'+(++c.seq),category,title:b[2]+' · '+title,body:body,timestamp:now,time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}),...extra};root.NineCredit?.impact(s,b,now,impact,category);c.pending[id]=clamp((c.pending[id]||0)+impact,-.25,.25);if(category==='공식 공시'||category==='기업 소식'||category==='공식 입장'){let p=record(s,b,now);p.businessImpact=clamp((p.businessImpact||0)+impact*.7,-.35,.35)}(c.history[id]??=[]).unshift(n);c.history[id]=c.history[id].slice(0,12);return n}
function earningsImpact(s,b,now){let p=s.corporate?.profiles?.[b[1]];if(!p)return {drift:0,volume:1};let e=p.earningsReaction,drift=0,volume=1;if(e&&Math.abs(e.remaining)>1e-7){let chunk=e.remaining*(e.ticks===0?.45:.018);e.remaining-=chunk;e.ticks++;drift+=chunk;volume+=Math.min(4,Math.abs(e.remaining)*18+Math.abs(chunk)*30)}let left=p.next-now;if(left>0&&left<=3600000){let expectation=clamp((p.forecastProfit-p.profit)/Math.max(1,Math.abs(p.profit),p.revenue*.01),-.5,.5);let weight=1-left/3600000;let delta=expectation*.000025*weight;drift+=delta;p.pricedExpectation=clamp((p.pricedExpectation||0)+delta,-.04,.04);volume+=weight*.7}return {drift,volume}}
function earnings(s,b,now,rng){let p=record(s,b,now),scheduledAt=p.next,fr=p.forecastRevenue,fp=p.forecastProfit,previousProfit=p.profit,model=root.ThehanFinance?.outlook(s,b,now,p),r=Math.max(1,Math.round((model?.revenue??fr)*(.88+rng()*.24))),margin=clamp((model?.margin??fp/Math.max(1,fr))+(rng()-.5)*.09,-.65,.55),profit=Math.round(r*margin),net=Math.round(profit*(profit>0?.78:1)),surprise=(profit-fp)/Math.max(1,Math.abs(fp),fr*.01),label=previousProfit<0&&profit>=0?'흑자 전환':previousProfit>=0&&profit<0?'적자 전환':surprise>=.5?'초대형 어닝 서프라이즈':surprise<=-.5?'어닝 쇼크':surprise>.08?'어닝 서프라이즈':surprise<-.08?'실적 전망 하회':'시장 전망 부합';
let target=clamp(surprise*.35+(label==='흑자 전환'?.06:label==='적자 전환'?-.06:0)-(p.pricedExpectation||0),-.30,.26);p.earningsReaction={remaining:Math.log1p(target),ticks:0,at:now};p.pricedExpectation=0;let report={impactTarget:target,at:now,scheduledAt,revenue:r,profit,net,eps:net/Math.max(1,p.shares),forecastRevenue:fr,forecastProfit:fp,surprise,label,revenueGrowth:(r-p.revenue)/Math.max(1,p.revenue),margin,model: model?{growth:model.growth,stress:model.stress,news:model.news,theme:model.theme,macro:model.macro}:null};p.reports.unshift(report);p.reports=p.reports.slice(0,8);p.revenue=r;p.profit=profit;p.businessImpact=(p.businessImpact||0)*.35;let next=root.ThehanFinance?.outlook(s,b,now,p);p.forecastRevenue=next?.revenue??Math.max(1,Math.round(r*1.02));p.forecastProfit=next?.profit??profit;p.forecastNet=next?.net??net;p.forecastEPS=next?.eps??report.eps;p.forecastUpdatedAt=now;p.next=schedule(b,now);return publish(s,b,now,'실적 발표',label,'영업이익이 시장 예상보다 '+(surprise>=0?'높았어요.':'낮았어요.')+' 예상 대비 '+(surprise*100).toFixed(1)+'% 차이가 발생했어요.',0,{report,major:Math.abs(surprise)>=.5||label==='흑자 전환'||label==='적자 전환'})}
function advance(s,bases,now,rng=Math.random){let c=init(s,now),bs=bases.filter(b=>company(b)&&!s.assets[b[1]].dead&&!s.assets[b[1]].unlisted),out=[];for(const b of bs){let p=record(s,b,now);if(p.next<=now)out.push(earnings(s,b,now,rng))}let due=c.follow.filter(x=>x.at<=now);c.follow=c.follow.filter(x=>x.at>now);for(const q of due){let b=bs.find(x=>x[1]===q.id);if(!b)continue;let denied=rng()<.65;out.push(publish(s,b,now,'공식 입장',denied?'기존 소문 부인':'관련 사실 일부 확인',denied?'회사가 앞서 제기된 소문이 사실이 아니라고 밝혔어요.':'회사가 일부 사실을 확인했으며 추가 검토 중이라고 밝혔어요.',denied?-q.impact*.85:q.impact*.5,{related:q.eventId}))}if(bs.length&&now>=c.next){let b=bs[Math.floor(rng()*bs.length)],t=items[Math.floor(rng()*items.length)],impact=t[3]*(.6+rng()*.8),n=publish(s,b,now,t[0],t[1],t[2],impact);out.push(n);if(t[0]==='미확인 소문')c.follow.push({id:b[1],eventId:n.eventId,impact,at:now+(5+rng()*25)*60000});c.next=now+(25+rng()*65)*1000}return out}
function consume(s,id){let c=s.corporate;if(!c)return 0;let p=c.pending[id]||0;delete c.pending[id];return p}
function upcoming(s,bases,now){return bases.filter(b=>company(b)&&!s.assets[b[1]].unlisted&&!s.assets[b[1]].dead).map(b=>({id:b[1],name:b[2],...record(s,b,now)})).sort((a,b)=>a.next-b.next)}
function scheduleRange(s,bases,now,start,end){let out=[];for(const b of bases){let a=s.assets[b[1]];if(!company(b)||!a||a.unlisted||a.dead)continue;let p=record(s,b,now);if(!Number.isFinite(p.next))p.next=schedule(b,now);for(let at=p.next;at<end;at+=7*DAY){if(at<start)continue;let confirmed=at===p.next;out.push({id:b[1],name:b[2],market:b[0],at,eventId:'EARN:'+b[1]+':'+at,confirmed,forecastRevenue:confirmed?p.forecastRevenue:null,forecastProfit:confirmed?p.forecastProfit:null,forecastNet:confirmed?p.forecastNet??null:null,forecastEPS:confirmed?p.forecastEPS??null:null})}}return out.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id))}
root.ThehanCorporate={advance,consume,record,upcoming,items,earnings,scheduleRange,earningsImpact};
})(typeof window==='undefined'?globalThis:window);
