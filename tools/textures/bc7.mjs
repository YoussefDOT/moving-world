// BC7 mode 6 encoder (RGBA, one subset, 7-bit endpoints + p-bit, 4-bit indices). Straight alpha, no colour management.
const W4=[0,4,9,13,17,21,26,30,34,38,43,47,51,55,60,64];
export function encodeBlock(px, out, off, wt=[1,1,1,1]) { // px: Float64Array(64)
  const m=[0,0,0,0];for(let i=0;i<16;i++)for(let c=0;c<4;c++)m[c]+=px[i*4+c]/16;
  let v=[0,0,0,0];{let b=-1;for(let i=0;i<16;i++){let d=0;for(let c=0;c<4;c++)d+=(px[i*4+c]-m[c])**2*wt[c];if(d>b){b=d;for(let c=0;c<4;c++)v[c]=(px[i*4+c]-m[c])*wt[c];}}}
  for(let k=0;k<6;k++){const n=[0,0,0,0];for(let i=0;i<16;i++){let d=0;for(let c=0;c<4;c++)d+=(px[i*4+c]-m[c])*wt[c]*v[c];for(let c=0;c<4;c++)n[c]+=d*(px[i*4+c]-m[c])*wt[c];}const l=Math.hypot(...n)||1;v=n.map(x=>x/l);}
  let lo=1e9,hi=-1e9;const vv=v.reduce((s,x,c)=>s+x*x/(wt[c]||1),0)||1;const dir=v.map((x,c)=>x/(wt[c]||1));const dd=dir.reduce((s,x)=>s+x*x,0)||1;
  for(let i=0;i<16;i++){let d=0;for(let c=0;c<4;c++)d+=(px[i*4+c]-m[c])*dir[c];d/=dd;lo=Math.min(lo,d);hi=Math.max(hi,d);}
  let e0=m.map((x,c)=>x+dir[c]*lo),e1=m.map((x,c)=>x+dir[c]*hi),best=null;const idx=new Uint8Array(16);
  for(let it=0;it<3;it++){
    for(let pb=0;pb<4;pb++){const p0=pb&1,p1=pb>>1;const q=(e,p)=>e.map(x=>{const t=Math.max(0,Math.min(127,Math.round((x-p)/2)));return t;});const a=q(e0,p0),b=q(e1,p1);const A=a.map(x=>x*2+p0),B=b.map(x=>x*2+p1);
      const D=B.map((x,c)=>x-A[c]);const DD=D.reduce((s,x,c)=>s+x*x*wt[c],0);let err=0;const id=new Uint8Array(16);
      for(let i=0;i<16;i++){let t=0;if(DD>0){for(let c=0;c<4;c++)t+=(px[i*4+c]-A[c])*D[c]*wt[c];t/=DD;}let k=Math.max(0,Math.min(15,Math.round(t*15)));let be=1e18,bk=k;for(let kk=Math.max(0,k-1);kk<=Math.min(15,k+1);kk++){let s=0;for(let c=0;c<4;c++){const val=(A[c]*(64-W4[kk])+B[c]*W4[kk]+32)>>6;s+=(px[i*4+c]-val)**2*wt[c];}if(s<be){be=s;bk=kk;}}id[i]=bk;err+=be;}
      if(!best||err<best.err){best={err,a,b,p0,p1,id};}}
    // least squares refit
    let aa=0,ab=0,bb=0;const xa=[0,0,0,0],xb=[0,0,0,0];for(let i=0;i<16;i++){const w=W4[best.id[i]]/64,u=1-w;aa+=u*u;ab+=u*w;bb+=w*w;for(let c=0;c<4;c++){xa[c]+=u*px[i*4+c];xb[c]+=w*px[i*4+c];}}
    const det=aa*bb-ab*ab;if(Math.abs(det)<1e-6)break;e0=xa.map((x,c)=>(x*bb-xb[c]*ab)/det);e1=xb.map((x,c)=>(x*aa-xa[c]*ab)/det);
  }
  let {a,b,p0,p1,id}=best;if(id[0]&8){[a,b]=[b,a];[p0,p1]=[p1,p0];id=id.map(x=>15-x);}
  let bit=0;out.fill(0,off,off+16);const put=(val,n)=>{for(let i=0;i<n;i++,bit++)if(val>>i&1)out[off+(bit>>3)]|=1<<(bit&7);};
  put(64,7);for(let c=0;c<4;c++){put(a[c],7);put(b[c],7);}put(p0,1);put(p1,1);put(id[0],3);for(let i=1;i<16;i++)put(id[i],4);
  return best.err;
}
export function encode(rgba,w,h,wt){const bw=Math.ceil(w/4),bh=Math.ceil(h/4),out=new Uint8Array(bw*bh*16),px=new Float64Array(64);let err=0;
  for(let by=0;by<bh;by++)for(let bx=0;bx<bw;bx++){for(let y=0;y<4;y++)for(let x=0;x<4;x++){const o=(Math.min(h-1,by*4+y)*w+Math.min(w-1,bx*4+x))*4;for(let c=0;c<4;c++)px[(y*4+x)*4+c]=rgba[o+c];}err+=encodeBlock(px,out,(by*bw+bx)*16,wt);}
  return{data:out,rms:Math.sqrt(err/(w*h*4))};}
