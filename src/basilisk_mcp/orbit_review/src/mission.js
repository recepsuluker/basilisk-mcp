// Units in this module: km, s, radians. All display angles are degrees.
const MU=398600.436,RE=6378.1366,OMEGA=7.292115e-5,AU=149597870.7;
const sub=(a,b)=>add(a,mul(b,-1)), ok=Number.isFinite;
const dotAngle=(a,b)=>Math.atan2(len(cross(a,b)),dot(a,b))/D;
const normAngle=s=>4*Math.atan(len(s))/D;
const zrot=a=>[[Math.cos(a),Math.sin(a),0],[-Math.sin(a),Math.cos(a),0],[0,0,1]];
function qAxes([a,b,c]){
 const h=[1+a[0]+b[1]+c[2],1+a[0]-b[1]-c[2],1-a[0]+b[1]-c[2],1-a[0]-b[1]+c[2]];
 const i=h.indexOf(Math.max(...h)),x=b[2]-c[1],y=c[0]-a[2],z=a[1]-b[0],l=b[0]+a[1],m=c[0]+a[2],n=b[2]+c[1];
 const q=[[h[0],x,y,z],[x,h[1],l,m],[y,l,h[2],n],[z,m,n,h[3]]][i];
 return mul(q,(q[0]<0?-1:1)/2/Math.sqrt(h[i]))
}
function demoFleet(variant=false){
 const vehicles=[],R=RE,solar=mul(xyz(-56*D,11*D),AU);
 const inclination=51.6*D,ref=Math.asin(Math.sin(39.3*D)/Math.sin(inclination));
 const node=35.8*D+OMEGA*860-Math.atan2(Math.sin(ref)*Math.cos(inclination),Math.cos(ref));
 const a=R+550+(variant?12:0),e=.00115,n=Math.sqrt(MU/a**3);
 for(let sc=0;sc<2;sc++){
   const rows=[],O=node+sc*-.65,inc=inclination+sc*.14;
   const X=xyz(O,0),Y=xyz(O+PI/2,inc);
   for(let t=0;t<=11520;t+=4){
     let m=ref+n*(t-860)+sc*1.35,E=m;
     for(let k=0;k<5;k++)E=m+e*Math.sin(E);
     const r=add(mul(X,a*(Math.cos(E)-e)),mul(Y,a*Math.sqrt(1-e*e)*Math.sin(E)));
     const v=mul(add(mul(X,-Math.sin(E)),mul(Y,Math.sqrt(1-e*e)*Math.cos(E))),a*n/(1-e*Math.cos(E)));
     const Z=mul(unit(r),-1),y=unit(cross(Z,v)),x=cross(y,Z);
     const bump=(p,d)=>Math.exp(-(((t-p)/d)**2));
     const roll=(.21+.12*Math.sin(t/65)+(7.79*bump(860+sc*520,65)+2.43*bump(3370,98)+4.3*bump(7250,125))*(variant?.49:1))*D;
     const yy=add(mul(y,Math.cos(roll)),mul(Z,Math.sin(roll))),q=qAxes([x,yy,cross(x,yy)]);
     const wheels=[0,1,2].map((j)=>900*(j+1)+670*Math.sin(t/870+j*2.7)+roll*(1-j)*12700);
     const torque=wheels.map((u,i)=>(u-(rows.at(-1)?.wheels[i]??u))*TAU/60*.018/4);
     rows.push({t,id:t/4,r,v,s:mul(q.slice(1),1/(1+q[0])),track:roll/D,wheels,torque,rot:zrot(t*OMEGA),sun:solar});
   }
   vehicles.push({name:'POYRAZ-0'+(sc+1),rows})
 }
 return {name:variant?'POYRAZ · B':'POYRAZ · A',kind:'Demo flight',demo:true,vehicles,R,mu:MU,
 params:{model:'Kepler, two-body',a_km:a,e,inc_deg:[51.6,51.6+.14/D],node_rad:[node,node-.65],duration_s:11520,dt_s:4,earth_spin_rad_s:OMEGA,sun_ECI_km:solar,reference:'+Z nadir',wheel_series:'synthetic, I=0.018 kg m²',variant:variant?'B':'A'},
 marks:[{t:0,label:'Start of recording'},{t:600,label:'Station tracking'},{t:2860,label:'Attitude review'},{t:Math.round(TAU/n),label:'Second orbit'},{t:11520,label:'End of recording'}]};
}
function shadow(r,sun,R){
 if(!sun)return null;
 const rel=sub(sun,r),sep=dotAngle(mul(r,-1),rel)*D;
 const a=Math.asin(Math.min(1,R/len(r))),b=Math.asin(Math.min(1,695700/len(rel)));
 return sep<=a-b?2:sep<a+b?1:0;
}
const spins=a=>a.every(s=>s.rot)&&len(sub(a[0].rot[0],a[Math.floor(a.length/2)].rot[0]))>1e-11;
const lit=a=>a.every(s=>s.sun&&s.sun.length===3&&len(s.sun)>1e6);
// Geocentric Sun, km, mean equator and equinox of date; about 0.01 deg from 1950 to 2050 (Vallado, algorithm 29).
// The vendored satellite.sunPos is not used: it applies the degree conversion to only part of the mean anomaly.
function sunVector(jd){
 const T=(jd-2451545)/36525,g=(357.5277233+35999.05034*T)*D,ob=(23.439291-.0130042*T)*D;
 const lon=(280.46+36000.77*T+1.914666471*Math.sin(g)+.019994643*Math.sin(2*g))*D;
 const r=AU*(1.000140612-.016708617*Math.cos(g)-.000139589*Math.cos(2*g));
 return [r*Math.cos(lon),r*Math.cos(ob)*Math.sin(lon),r*Math.sin(ob)*Math.sin(lon)]
}
// Fill only what a vehicle did not record. UTC stands in for UT1; precession and nutation are neglected.
function modelEnvironment(m,env){
 const jd0=satellite.jday(new Date(env.epoch));
 for(const v of m.vehicles){
   const a=v.rows;if(!a.length||!a.every(s=>s.r))continue;
   v.modelRot=!spins(a);v.modelSun=!lit(a);
   for(const s of a){
     const jd=jd0+s.t/86400;
     if(v.modelRot)s.rot=zrot(satellite.gstime(jd));
     if(v.modelSun)s.sun=sunVector(jd)
   }
 }
 m.env=env
}
const envNote=v=>[v.modelRot?'Earth rotation is GMST computed from the run epoch.':'',v.modelSun?'Sun direction is a low-precision analytic model.':'',v.modelRot||v.modelSun?'Computed, not recorded telemetry; precession and nutation are neglected.':''].filter(Boolean).join(' ');
function setupMission(m){
 ensure(m.vehicles.length>0,'No sufficient position or telemetry records found.');
 ensure(ok(m.R)&&m.R>=6300&&m.R<6500,'This version supports Earth-centered recordings.');
 for(const v of m.vehicles){
   const a=v.rows;
   ensure(a.length>1&&a.length<=240000,'2–240,000 samples required per spacecraft.');
   v.hasPos=a.every(s=>s.r&&s.r.length===3&&s.r.every(ok));v.hasAtt=a.every(s=>s.s?.length===3&&s.s.every(ok));
   v.hasGeo=v.hasPos&&spins(a);
   v.hasSun=v.hasPos&&lit(a);
   v.hasTrack=a.some(s=>ok(s.track));
   ensure(v.hasPos||v.hasTrack||a.some(s=>s.wheels?.length),'No usable telemetry found.');
   for(let i=0;i<a.length;i++){
     const s=a[i];ensure(ok(s.t)&&s.t>=0&&(!i||s.t>a[i-1].t),'A strictly increasing time series is required.');
     s.id??=i;
     if(v.hasAtt)s.axes=mrp(s.s);
     if(v.hasPos){
       const n=len(s.r);ensure(n>=m.R*.995&&n<2e6,'An Earth-centered orbit is required. Check units.');
       s.h=n-m.R;s.nadir=mul(s.r,-1/n);
       if(s.v&&s.v.length===3&&s.v.every(ok)){
         const h=cross(s.r,s.v);s.speed=len(s.v);s.inc=len(h)>0?degcos(h[2]/len(h)):null;
         s.a=1/(2/n-s.speed*s.speed/m.mu);s.e=len(sub(mul(cross(s.v,h),1/m.mu),unit(s.r)));
       }
       if(v.hasAtt)s.bore=dotAngle(s.nadir,s.axes[2]);
     }
     s.err=v.hasTrack?s.track:s.bore;s.rpm=s.wheels?.length?Math.max(...s.wheels.map(Math.abs)):null;
   }
   v.start=a[0].t;v.end=a.at(-1).t;
 }
 return m
}
function environment(v,R,st,mask,assume,angle){
 const N=xyz(st.lon*D,st.lat*D),defaultSun=mul(xyz(-56*D,11*D),AU);
 v.geo=v.hasPos&&(v.hasGeo||assume);v.sun=v.hasPos&&(v.hasSun||assume);
 for(const s of v.rows){
   if(!v.hasPos)continue;
   s.sunPos=v.hasSun?s.sun:assume?defaultSun:null;
   s.shade=shadow(s.r,s.sunPos,R);s.el=null;s.range=null;s.loc=null;
   if(!v.geo)continue;
   s.ecef=v.hasGeo?s.rot:zrot(OMEGA*s.t+angle*D);
   s.fixed=project(s.r,s.ecef);s.loc=ll(s.fixed);
   const d=sub(s.fixed,mul(N,R));s.range=len(d);s.el=90-dotAngle(d,N);
   s.psi=Math.acos(clamp(R/len(s.r)*Math.cos(mask*D),-1,1))-mask*D;
 }
}
function intervals(rows,k,thr){
 return windows(rows,k,thr).map(x=>({...x,from:rows[x.a].t,to:rows[x.b].t,time:rows[x.peak].t,val:rows[x.peak][k]}))
}
function coverage(v,R,mask,all=false){
 // Equal-angle, area-weighted cells; sample coverage at recorded positions.
 const nx=120,ny=60,g=new Float32Array(nx*ny),visits=new Uint16Array(nx*ny),last=new Float64Array(nx*ny).fill(-1),gap=new Float32Array(nx*ny);
 const rows=v.rows,stride=Math.max(1,Math.ceil(rows.length/4800));let total=0;
 for(let i=0;i<rows.length-1;i+=stride){
   let s=rows[i],a=s.loc[1]*D,b=s.loc[0]*D,w=Math.acos(clamp(R/len(s.r)*Math.cos(mask*D),-1,1))-mask*D,dt=rows[Math.min(rows.length-1,i+stride)].t-s.t;
   total+=dt;let k0=Math.max(0,Math.floor((PI/2-a-w)/(3*D))),k1=Math.min(ny-1,Math.floor((PI/2-a+w)/(3*D)));
   for(let k=k0;k<=k1;k++){
     let lat=(88.5-k*3)*D,lim=(Math.cos(w)-Math.sin(lat)*Math.sin(a))/(Math.cos(lat)*Math.cos(a));
     if(lim>1)continue;
     let span=Math.acos(Math.max(-1,lim))/D;
     const first=Math.ceil((b/D-span+178.5)/3),until=Math.min(first+nx-1,Math.floor((b/D+span+178.5)/3));
     for(let j=first;j<=until;j++){
       const q=k*nx+((j+nx)%nx);
       if(last[q]<0||s.t-last[q]>1e-6){visits[q]++;if(last[q]>=0)gap[q]=Math.max(gap[q],s.t-last[q])}
       last[q]=s.t+dt;g[q]+=dt;
     }
   }
 }
 let weight=0,touched=0,repeated=0;
 for(let n=0;n<g.length;n++){
   const w=Math.cos((88.5-3*Math.floor(n/nx))*D);weight+=w;
   if(g[n])touched+=w;if(visits[n]>1)repeated+=w
 }
 return {nx,ny,g,visits,gap,stride,area:100*touched/weight,repeat:100*repeated/weight,peak:Math.max(...g),maxGap:Math.max(...gap),total}
}
function monte(row,mu,radius,N,sigR,sigV,seed=2416){
 ensure(row?.v&&row?.r,'Monte Carlo requires position and velocity.');
 const rnd=rng(seed),z=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(TAU*rnd());
 const samples=[];let invalid=0;
 for(let i=0;i<N;i++){
  let p=row.r.map(x=>x+sigR*z()*.001),v=row.v.map(x=>x+sigV*z()*.001);
  const en=dot(v,v)/2-mu/len(p);
  if(en>=0){invalid++;continue}
  let a=-mu/(2*en),e=len(sub(mul(cross(v,cross(p,v)),1/mu),unit(p)));
  samples.push(a*(1-e)-radius);
 }
 ensure(samples.length>0,'No bound samples found.');
 samples.sort((a,b)=>a-b);let quant=f=>samples[Math.round(f*(samples.length-1))],lo=samples[0],hi=samples.at(-1),bins=Array(26).fill(0);
 for(let a of samples)bins[clamp(Math.floor(26*(a-lo)/(hi-lo||1)),0,25)]++;
 return {N,seed,sigR,sigV,lo,hi,bins,p05:quant(.05),median:quant(.50),p95:quant(.95),invalid,below:samples.filter(x=>x<0).length}
}
function compare(a,b,key){
 const rows=[],ret={rows};let sum=0,max=-1;
 for(const s of a.rows){
   if(!ok(s[key])||s.t<b.start||s.t>b.end)continue;
   let j=nearest(b.rows,s.t),x=b.rows[j],y=b.rows[clamp(j+(x.t<s.t?1:-1),0,b.rows.length-1)];
   if(!ok(x[key])||!ok(y[key]))continue;
   let value=x[key]+(s.t-x.t)/(y.t-x.t||1)*(y[key]-x[key]),d=value-s[key];
   sum+=d*d;rows.push({t:s.t,A:s[key],B:value,delta:d});
   if(Math.abs(d)>max){max=Math.abs(d);ret.peak=s.t}
 }
 ret.rms=Math.sqrt(sum/rows.length);ret.max=max;return ret
}
