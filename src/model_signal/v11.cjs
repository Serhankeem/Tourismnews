/* Offline wrapper: independent expected snapshot SHA before the SAME browser policy. */
'use strict';
const crypto=require('node:crypto'),core=require('../../site/market-signal-v11.js');
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
function evaluateSnapshot(raw,options={}){
 let sha=null,reason=null;
 if(!Buffer.isBuffer(raw)||raw.length>32*1024*1024)reason='snapshot_bytes_required';
 else{sha=hash(raw);if(!/^[a-f0-9]{64}$/.test(options.expected_sha256||'')||sha!==options.expected_sha256)reason='snapshot_hash_mismatch';}
 let db;
 if(!reason)try{db=JSON.parse(raw.toString('utf8'));}catch{reason='snapshot_or_contract_invalid';}
 const result=core.evaluate(db,options);
 return reason?{...result,reason,input_sha256:sha}:{...result,input_sha256:sha};
}
module.exports=Object.freeze({...core,evaluateSnapshot,hash});
