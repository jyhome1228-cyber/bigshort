// Stable fictional brand profiles. No external company data.
(function(){
const colors=['#234d88','#16766d','#784a9e','#b35632','#345c65','#9b405d','#526d32','#5853a2','#1b667e','#864f43','#3d526d','#976b29'];
const namesKR=['김서윤','이도현','박지후','최유진','정민석','윤하린','강태오','한서진','오지안','서민준','임수현','송지우','문현우','배나영','신도윤','조은재','권하준','백소연','유태경','남유리'];
const first=['Avery','Morgan','Jordan','Ellis','Riley','Sasha','Cameron','Drew','Rowan','Quinn','Casey','Taylor','Reese','Blair','Finley','Parker','Robin','Hayden','Emery','Alex'];
const last=['Venn','Alder','Merrin','Hale','Rowe','Soren','Lorne','Westfall','Briar','Kellan','Dale','Marlow','Voss','Fenn','Cairn','Vale','Arden','Hollis','Tern','Reed'];
const sectors={
'AI':['산업용 인공지능 모델','데이터 분석 플랫폼','기업용 AI 자동화'],
'반도체':['고성능 연산 칩','반도체 패키징 소재','저전력 집적회로'],
'바이오':['신약 후보 물질','정밀 진단 솔루션','바이오 연구 플랫폼'],
'자동차':['전동화 부품','차량 제어 시스템','차세대 모빌리티'],
'로봇':['산업용 로봇','자동화 제어 장치','물류 자동화 시스템'],
'금융':['기업금융','자산관리','디지털 금융 서비스'],
'에너지':['발전 설비','전력 관리 시스템','에너지 공급'],
'방산':['항공전자 장비','통신 및 탐지 시스템','방위산업 소재'],
'게임':['온라인 게임','게임 콘텐츠 제작','글로벌 퍼블리싱'],
'화장품':['스킨케어','기능성 원료','뷰티 브랜드 유통'],
'식품':['가공식품','식품 소재','식품 유통'],
'건설':['건축 시공','인프라 개발','건설 기술'],
'통신':['네트워크 장비','통신 인프라','데이터 전송 솔루션'],
'물류':['운송 서비스','물류센터 운영','공급망 관리'],
'배터리':['전지 소재','에너지 저장 장치','배터리 관리 시스템'],
'제조':['정밀 부품','산업용 소재','생산 자동화'],
'소프트웨어':['기업용 소프트웨어','클라우드 서비스','보안 솔루션'],
'유통':['온라인 유통','소매 서비스','브랜드 운영']
};
function hash(s){let h=2166136261;for(const c of s){h=Math.imul(h^c.charCodeAt(0),16777619)}return h>>>0}
function rng(s){let h=hash(s)||1;return ()=>{h^=h<<13;h^=h>>>17;h^=h<<5;return (h>>>0)/4294967296}}
window.makeThehanBrand=function(b){let [market,id,name,sector]=b,rand=rng(id),pick=a=>a[Math.floor(rand()*a.length)],products=[...(sectors[sector]||[])];let offset=Math.floor(rand()*Math.max(1,products.length));products=products.slice(offset).concat(products.slice(0,offset));let year=1978+Math.floor(rand()*47),size=['대기업','중견기업','성장기업','소형기업'][Math.floor(rand()*4)],ceo=market==='KR'?pick(namesKR):pick(first)+' '+pick(last),color=pick(colors);return {id,name,market,sector,year,size,ceo,color,products,employees:Math.round((size==='대기업'?5000:size==='중견기업'?900:size==='성장기업'?220:35)*(1+rand()*3)),focus:['연구개발 중심','안정적인 사업 운영','해외 시장 확대','신규 사업 성장'][Math.floor(rand()*4)],symbol:hash(id)%12,seed:hash(id)}};
window.thehanBrandSVG=function(p){let shapes=['M10 25 L24 8 L38 25 L24 40 Z','M9 12 H39 V18 H17 V39 H9 Z','M9 34 L24 9 L39 34 H30 L24 23 L18 34 Z','M9 9 H22 V22 H9 Z M26 26 H39 V39 H26 Z','M9 24 A15 15 0 1 0 39 24 A15 15 0 1 0 9 24 M17 24 A7 7 0 1 1 31 24 A7 7 0 1 1 17 24','M9 9 H39 L24 39 Z','M9 12 H18 V36 H9 Z M20 8 H28 V40 H20 Z M30 17 H39 V31 H30 Z','M9 24 L24 9 L39 24 L24 39 L24 24 Z','M9 10 H39 V17 H9 Z M14 22 H34 V29 H14 Z M20 34 H28 V40 H20 Z','M9 39 V9 L39 39 H28 L17 28 V39 Z','M9 17 L24 9 L39 17 V31 L24 39 L9 31 Z M17 21 V27 L24 31 L31 27 V21 L24 17 Z','M9 9 H39 V16 L16 39 H9 V32 L32 9 Z'];let angle=(p.seed%4)*90,inner=1+((p.seed>>>8)%3)*.04;return '<svg viewBox="0 0 48 48" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="48" rx="11" fill="'+p.color+'"/><g transform="rotate('+angle+' 24 24) translate(24 24) scale('+inner+') translate(-24 -24)"><path fill="#fff" fill-rule="evenodd" d="'+shapes[p.symbol]+'"/></g><circle cx="40" cy="8" r="'+(1.4+(p.seed%5)*.32)+'" fill="#fff" opacity=".72"/></svg>'};
})();
