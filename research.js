(function(root){
function init(s){return s.research??={groups:[],notes:{},seq:0}}
function create(s,name){let r=init(s);name=String(name).trim().slice(0,30);if(!name||r.groups.length>=20||r.groups.some(g=>g.name===name))return false;r.groups.push({id:++r.seq,name,items:[]});return true}
function toggle(s,g,id){let group=init(s).groups.find(x=>x.id===g);if(!group||!s.assets[id])return false;group.items=group.items.includes(id)?group.items.filter(x=>x!==id):[...group.items,id];return true}
function memo(s,id,value){if(!s.assets[id])return false;let r=init(s);value=String(value).trim().slice(0,1000);if(value)r.notes[id]=value;else delete r.notes[id];return true}
function flow(a){let volume=Math.max(0,Math.round(a.volume||0)),r=(a.p/a.prev-1),pressure=Math.max(-1,Math.min(1,(a.flow||0)*.4+r*8)),foreign=Math.round(volume*pressure*.22),institution=Math.round(volume*pressure*.13),individual=-foreign-institution;return {foreign,institution,individual}}
function rank(rows,key){return rows.filter(x=>Number.isFinite(x[key])&&(key!=='per'||x.per>0)).sort((a,b)=>(['per','pbr'].includes(key)?a[key]-b[key]:b[key]-a[key])||a.id.localeCompare(b.id))}
root.NineResearch={init,create,toggle,memo,flow,rank};
})(typeof window==='undefined'?globalThis:window);