(function(root){
'use strict';
const types={prime:{name:'초우량주',vol:.48,beta:.65,shock:.7,rare:.000008,low:.04,high:.12},quality:{name:'우량주',vol:.72,beta:.8,shock:.85,rare:.000014,low:.05,high:.15},normal:{name:'일반 기업',vol:1,beta:1,shock:1,rare:.000025,low:.06,high:.20},growth:{name:'성장주',vol:1.5,beta:1.15,shock:1.2,rare:.000045,low:.08,high:.25},theme:{name:'테마주',vol:2.1,beta:1.3,shock:1.45,rare:.00007,low:.10,high:.35},penny:{name:'동전주',vol:3,beta:1.4,shock:1.7,rare:.0001,low:.12,high:.45},risk:{name:'위험주',vol:3.8,beta:1.5,shock:2,rare:.00013,low:.15,high:.55}};
const neutral={name:'일반 상품',vol:1,beta:1,shock:1,rare:0,low:0,high:0};
function classify(s,b,now){if(!['KR','US'].includes(b[0]))return 'other';let a=s.assets[b[1]],p=root.NineCredit.record(s,b,now);if(a.dead)return 'dead';if(p.score<45)return 'risk';if(a.p<1000)return 'penny';if(p.score>=90)return 'prime';if(p.score>=74)return 'quality';if(p.growth>=78&&p.recognition>=65)return 'theme';if(p.growth>=65)return 'growth';return 'normal'}
function get(s,b,now){let key=classify(s,b,now);return {key,...(types[key]||neutral)}}
function impulse(t,rng){if(!t.rare||rng()>=t.rare)return null;let up=rng()<.48,amount=t.low+(t.high-t.low)*rng();return {up,amount:up?amount:-amount}}
function log(s,b,t,j,now){let a=s.assets[b[1]],factor=1+j.amount;a.fair=Math.max(1,Math.min(1e12,a.fair*factor));return {id:b[1],category:'시장 변동',eventId:'VOL:'+b[1]+':'+now,title:b[2]+' · '+(j.up?'매수세 급증':'매도세 급증'),body:t.name+'의 수급 변동으로 가격이 크게 움직였어요. 확정된 기업 공시는 아니에요.',timestamp:now,time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})}}
root.NineVolatility={types,classify,get,impulse,log};
})(typeof window==='undefined'?globalThis:window);