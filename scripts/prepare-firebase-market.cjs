'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'functions','market-engine');
const names=['companies','economy','corporate','commodities','market','finance','orderbook','risk','bank','calendar','stats','safety','trading','actions','catalog','credit','volatility','major','speculation','crisis','survival','capital','merger','growth','themes','cycle','explore','archive','ipo','ai-investors','dashboard'].map(n=>n+'.js').concat(['market-history.cjs','market-sessions.cjs','market-publisher.cjs','market-disclosures.cjs','market-ipo.cjs','market-investors.cjs','market-rebase.cjs']);
fs.mkdirSync(out,{recursive:true});
for(const name of names)fs.copyFileSync(path.join(root,name),path.join(out,name));
console.log('Firebase market engine bundled:',names.length,'files');
