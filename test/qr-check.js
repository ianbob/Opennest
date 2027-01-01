const QR=require(process.argv[2]);const tests=JSON.parse(process.argv[3]);
const out=tests.map(([t,e,m])=>{try{return QR.matrix(t,e,m).map(r=>r.map(b=>b?1:0).join(''))}catch(x){return null}});console.log(JSON.stringify(out));
