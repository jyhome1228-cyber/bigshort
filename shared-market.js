(function(root){
let snapshot=null,busy=false,error='',lastAttempt=0;
async function poll(){if(busy)return;busy=true;lastAttempt=Date.now();try{let r=await fetch('/api/market',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('시장 연결 대기');let d=await r.json();if(d.version!==1||!Number.isSafeInteger(d.revision)||!d.assets||!Number.isFinite(d.at))throw Error('시장 데이터 오류');snapshot=d;error=''}catch(e){error=e.message}finally{busy=false}}
root.NineShared={poll,get:()=>snapshot,status:()=>({busy,error,lastAttempt,ready:!!snapshot&&!error&&Date.now()-snapshot.at<15000})};
})(window);