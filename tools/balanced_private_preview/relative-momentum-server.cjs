/* Reuse the existing loopback server and real website. No public route or Feed. */
'use strict';
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),base=require('./rating-b-server.cjs'),N=require('../../src/balanced_weather/relative-momentum.cjs');
function create(input,result){
 const p=JSON.parse(fs.readFileSync(path.join(result,'research.json')));if(p.latest?.model_version!==N.VERSION||p.private_only!==true||p.publication_approved!==false)throw Error('relative_private_payload_required');
 const parent=base.create(input,result);
 return http.createServer((req,res)=>{if(req.url==='/private/view.js'){if(req.method!=='GET'||req.headers.host!==`127.0.0.1:${req.socket.localPort}`){res.writeHead(403);return res.end();}res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store','X-Robots-Tag':'noindex,nofollow','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});return res.end(fs.readFileSync(path.join(__dirname,'relative-momentum-view.js')));}parent.emit('request',req,res);});
}
if(require.main===module)create(process.argv[2],process.argv[3]).listen(Number(process.argv[4]||8799),'127.0.0.1',()=>console.log('Private relative-momentum preview ready on loopback.'));
module.exports={create};
