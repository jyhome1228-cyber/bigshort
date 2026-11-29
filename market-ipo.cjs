'use strict';
const crypto=require('node:crypto');
function supply(id){return 500+crypto.createHash('sha256').update(id).digest().readUInt32LE(0)%4501}
function project(s,bases,now){const names=new Map(bases.map(b=>[b[1],b]));return Object.entries(s.actions?.ipos||{}).filter(([id,p])=>p.open>0&&p.list>=now-7*86400000&&p.open<=now+7*86400000).map(([id,p])=>({id,name:names.get(id)?.[2]||id,market:names.get(id)?.[0]||'',price:p.price,open:p.open,close:p.close,list:p.list,supply:supply(id),status:p.settled?'listed':now>=p.close?'closed':now>=p.open?'open':'scheduled',openingPrice:p.settled?p.openingPrice??null:null})).sort((a,b)=>a.open-b.open||a.id.localeCompare(b.id))}
module.exports={project,supply};
