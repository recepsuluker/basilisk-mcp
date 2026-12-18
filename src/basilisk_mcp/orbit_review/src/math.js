// Minimal, read-only decoder for the Basilisk vizMessage.proto subset.
// Vectors are converted exactly once. Every UI sample refers to one recorded message.
const PI=Math.PI, TAU=2*PI, D=PI/180; let R=6378.1366;
const add=(a,b)=>a.map((x,i)=>x+b[i]), mul=(a,k)=>a.map(x=>x*k), dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const len=a=>Math.hypot(...a), unit=a=>mul(a,1/len(a)), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const degcos=x=>Math.acos(clamp(x,-1,1))/D;
const project=(a,basis)=>basis.map(x=>dot(x,a));
const unproject=(a,basis)=>add(add(mul(basis[0],a[0]),mul(basis[1],a[1])),mul(basis[2],a[2]));
const xyz=(lon,lat)=>[Math.cos(lon)*Math.cos(lat),Math.sin(lon)*Math.cos(lat),Math.sin(lat)];
const ll=a=>[Math.atan2(a[1],a[0])/D,Math.atan2(a[2],Math.hypot(a[0],a[1]))/D];
function mrp(s){
  const s2=dot(s,s), q=mul(s,2/(1+s2)), w=(1-s2)/(1+s2);
  return [[1,0,0],[0,1,0],[0,0,1]].map(v=>add(v,mul(cross(q,add(mul(v,w),cross(q,v))),2)));
}
const ensure=(ok,msg='Invalid or incomplete Protobuf record.')=>{if(!ok)throw new Error(msg)};
function varint(b,p){
  let n=0,k=1;
  for(let j=0;j<10;j++){
    ensure(p.i<b.length);let v=b[p.i++];n+=(v&127)*k;
    if(!(v&128))return n;k*=128;
  }throw Error('Could not read Protobuf length.');
}
function fields(b,fn){
  let p={i:0},stop;
  while(p.i<b.length){
    const tag=varint(b,p),w=tag%8,f=Math.floor(tag/8);
    ensure(f>0&&f<=536870911);
    if(!w){fn(f,w,varint(b,p));continue}
    if(w===2){const l=varint(b,p);stop=p.i+l}
    else {ensure(w===1||w===5);stop=p.i+(w===1?8:4)}
    ensure(stop<=b.length);fn(f,w,b.subarray(p.i,stop));p.i=stop;
  }
}
const decoder=new TextDecoder();
function doubles(v,list,max=9){
  ensure(v.byteLength%8===0&&list.length+v.byteLength/8<=max);
  const d=new DataView(v.buffer,v.byteOffset,v.byteLength);
  for(let i=0;i<v.byteLength;i+=8){const x=d.getFloat64(i,true);ensure(Number.isFinite(x));list.push(x)}
}
function nearest(rows,t){
  let lo=0,hi=rows.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].t<t)lo=mid+1;else hi=mid}
  return lo>0&&t-rows[lo-1].t<rows[lo].t-t ? lo-1:lo;
}
function windows(rows,key,threshold){
  const out=[];let x=null;
  for(let i=0;i<rows.length;i++){
    if(Number.isFinite(rows[i][key])&&rows[i][key]>=threshold){
      if(!x){x={a:i,b:i,peak:i};out.push(x)}
      x.b=i;
      if(rows[i][key]>rows[x.peak][key])x.peak=i;
    } else x=null;
  }return out;
}
const stations=[
  {name:'Ankara',lon:32.86,lat:39.93},
  {name:'Alexandria, VA',lon:-77.05,lat:38.81},
  {name:'Würzburg',lon:9.95,lat:49.79},
  {name:'Quito',lon:-78.47,lat:-.18},
  {name:'Tokyo',lon:139.69,lat:35.69}
];
