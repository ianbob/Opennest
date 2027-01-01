/* ---------- QR code maker (byte mode, versions 1 to 15) ----------
   No dependencies. Follows ISO/IEC 18004; written for this hub and checked against an independent decoder (see test/qr-check.py).
   qrMatrix(text, ecl) returns a square array of rows of booleans. qrSvg(text, opts) returns an <svg> string. */
'use strict';
const QR=(()=>{
  const ECC={L:[1,[-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22],[-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6]],
             M:[0,[-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24],[-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10]],
             Q:[3,[-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30],[-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12]],
             H:[2,[-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24],[-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18]]};
  const MAXV=15;
  function rawModules(v){let r=(16*v+128)*v+64;if(v>=2){const n=Math.floor(v/7)+2;r-=(25*n-10)*n-55;if(v>=7)r-=36}return r}
  const dataCodewords=(v,e)=>Math.floor(rawModules(v)/8)-ECC[e][1][v]*ECC[e][2][v];
  /* Reed-Solomon over GF(256), polynomial 0x11D */
  function mul(x,y){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11D);z^=((y>>>i)&1)*x}return z&255}
  function rsDivisor(d){const r=new Array(d).fill(0);r[d-1]=1;let root=1;for(let i=0;i<d;i++){for(let j=0;j<d;j++){r[j]=mul(r[j],root);if(j+1<d)r[j]^=r[j+1]}root=mul(root,2)}return r}
  function rsRemainder(data,div){const r=div.map(()=>0);for(const b of data){const f=b^r.shift();r.push(0);div.forEach((c,i)=>r[i]^=mul(c,f))}return r}
  function utf8(s){return Array.from(new TextEncoder().encode(s))}
  function encode(text,ecl){
    ecl=ecl||'M';const bytes=utf8(text);let v=1;
    for(;v<=MAXV;v++){const cap=dataCodewords(v,ecl)*8,need=4+(v<10?8:16)+bytes.length*8;if(need<=cap)break}
    if(v>MAXV)throw new Error('Text too long for a QR label');
    const bits=[];const put=(val,len)=>{for(let i=len-1;i>=0;i--)bits.push((val>>>i)&1)};
    put(4,4);put(bytes.length,v<10?8:16);bytes.forEach(b=>put(b,8));
    const cap=dataCodewords(v,ecl)*8;put(0,Math.min(4,cap-bits.length));put(0,(8-bits.length%8)%8);
    for(let p=0xEC;bits.length<cap;p^=0xEC^0x11)put(p,8);
    const data=[];for(let i=0;i<bits.length;i+=8)data.push(parseInt(bits.slice(i,i+8).join(''),2));
    /* split into blocks, add error correction, interleave */
    const nb=ECC[ecl][2][v],ecLen=ECC[ecl][1][v],raw=Math.floor(rawModules(v)/8),nShort=nb-raw%nb,shortLen=Math.floor(raw/nb);
    const div=rsDivisor(ecLen),blocks=[];
    for(let i=0,k=0;i<nb;i++){const dat=data.slice(k,k+shortLen-ecLen+(i<nShort?0:1));k+=dat.length;const ec=rsRemainder(dat,div);if(i<nShort)dat.push(0);blocks.push(dat.concat(ec))}
    const out=[];for(let i=0;i<blocks[0].length;i++)blocks.forEach((b,j)=>{if(i!==shortLen-ecLen||j>=nShort)out.push(b[i])});
    return{v,ecl,codewords:out}}
  function build(text,ecl,forceMask){
    const{v,codewords}=encode(text,ecl);const n=v*4+17;
    const M=[...Array(n)].map(()=>Array(n).fill(false)),F=[...Array(n)].map(()=>Array(n).fill(false));
    const set=(x,y,d)=>{M[y][x]=d;F[y][x]=true};
    for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
    const finder=(x,y)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy)),xx=x+dx,yy=y+dy;if(xx>=0&&xx<n&&yy>=0&&yy<n)set(xx,yy,d!==2&&d!==4)}};
    finder(3,3);finder(n-4,3);finder(3,n-4);
    const align=v===1?[]:(()=>{const num=Math.floor(v/7)+2,step=Math.floor((v*8+num*3+5)/(num*4-4))*2,r=[6];for(let p=n-7;r.length<num;p-=step)r.splice(1,0,p);return r})();
    align.forEach((a,i)=>align.forEach((b,j)=>{if((i===0&&j===0)||(i===0&&j===align.length-1)||(i===align.length-1&&j===0))return;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(a+dx,b+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}));
    const fmt=mask=>{const d=ECC[ecl][0]<<3|mask;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const b=(d<<10|r)^0x5412;const g=i=>((b>>>i)&1)===1;
      for(let i=0;i<=5;i++)set(8,i,g(i));set(8,7,g(6));set(8,8,g(7));set(7,8,g(8));for(let i=9;i<15;i++)set(14-i,8,g(i));
      for(let i=0;i<8;i++)set(n-1-i,8,g(i));for(let i=8;i<15;i++)set(8,n-15+i,g(i));set(8,n-8,true)};
    fmt(0);
    if(v>=7){let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1F25);const b=v<<12|r;for(let i=0;i<18;i++){const bit=((b>>>i)&1)===1,a=n-11+i%3,c=Math.floor(i/3);set(a,c,bit);set(c,a,bit)}}
    /* place data in the zigzag */
    let i=0;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<n;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?n-1-vert:vert;
      if(!F[y][x]&&i<codewords.length*8){M[y][x]=((codewords[i>>>3]>>>(7-(i&7)))&1)===1;i++}}}
    const maskFn=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,(x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
    const apply=m=>{for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(!F[y][x]&&maskFn[m](x,y))M[y][x]=!M[y][x]};
    const penalty=()=>{let p=0;
      const runs=line=>{let s=0,run=1;for(let k=1;k<=line.length;k++){if(k<line.length&&line[k]===line[k-1])run++;else{if(run>=5)s+=run-2;run=1}}
        const str=line.map(b=>b?1:0).join('');for(const pat of['10111010000','00001011101']){let at=str.indexOf(pat);while(at>=0){s+=40;at=str.indexOf(pat,at+1)}}return s};
      for(let y=0;y<n;y++)p+=runs(M[y]);for(let x=0;x<n;x++)p+=runs(M.map(r=>r[x]));
      for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){const c=M[y][x];if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1])p+=3}
      const dark=M.reduce((a,r)=>a+r.filter(Boolean).length,0),total=n*n;p+=(Math.ceil(Math.abs(dark*20-total*10)/total)-1)*10;return p};
    let best=forceMask;if(best==null){let bp=Infinity;for(let m=0;m<8;m++){apply(m);fmt(m);const p=penalty();if(p<bp){bp=p;best=m}apply(m)}}
    apply(best);fmt(best);return M}
  function svg(text,o){o=o||{};const M=build(text,o.ecl||'M'),n=M.length,q=o.quiet==null?4:o.quiet,s=n+2*q;let d='';
    M.forEach((r,y)=>r.forEach((b,x)=>{if(b)d+=`M${x+q} ${y+q}h1v1h-1z`}));
    return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${o.size||s*4}" height="${o.size||s*4}" shape-rendering="crispEdges" role="img" aria-label="${String(o.label||'QR code').replace(/"/g,'&quot;')}"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`}
  return{matrix:build,svg}})();
if(typeof module!=='undefined')module.exports=QR;
