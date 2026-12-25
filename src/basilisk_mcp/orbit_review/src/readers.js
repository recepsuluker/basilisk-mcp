// Bounded, declarative file readers. Neither Python source nor pickle is accepted.
const MAX=134217728,readJson=b=>JSON.parse(decoder.decode(b)),f64=v=>new DataView(v.buffer,v.byteOffset,8).getFloat64(0,true);
const cleanName=b=>decoder.decode(b.subarray(0,80)).replace(/[\x00-\x1f<>]/g,'').trim();
function vizObject(b,sc){
 let o={name:'',p:[],v:[],s:[],wheels:[],torque:[],limits:[]};
 fields(b,(f,w,val)=>{
   if(w===2&&f===1)o.name=cleanName(val);
   if(f>=2&&f<=4&&(w===1||w===2))doubles(val,[null,null,o.p,o.v,o.s][f]);
   if(!sc&&f===6&&w===1)o.radius=f64(val);
   if(!sc&&f===5&&w===1)o.mu=f64(val);
   if(sc&&f===5&&w===2){
     let wheel=[0,0,0,0];fields(val,(k,t,n)=>{if(t===1&&k>=5&&k<=8)wheel[k-5]=f64(n)});
     ensure(wheel.every(ok)&&o.wheels.length<64);o.wheels.push(wheel[0]*60/TAU);o.torque.push(wheel[1]);o.limits.push(wheel[2]*60/TAU)
   }
 });
 return o
}
function readViz(bytes){
 const pos={i:0},map=new Map();let R=RE,mu=MU,bodySeen=false,count=0,earth=false;
 while(pos.i<bytes.length){
   const size=varint(bytes,pos),stop=pos.i+size;ensure(size>0&&stop<=bytes.length,'Truncated Vizard record.');
   let t=null,id=0,sc=[],ep=null,sun=null;
   fields(bytes.subarray(pos.i,stop),(f,w,b)=>{
     if(w!==2)return;
     if(f===1){
       t=0;fields(b,(k,wire,a)=>{if(k===1&&!wire)id=a;if(k===2&&wire===1)t=f64(a)/1e9})
     }
     if(f===2){
       const ob=vizObject(b,false),name=ob.name.toLowerCase();
       bodySeen=true;
       if(name==='earth'){ep=ob;earth=true;if(ob.radius>6300&&ob.radius<6500)R=ob.radius;if(ob.mu>390000&&ob.mu<410000)mu=ob.mu}
       if(name==='sun')sun=mul(ob.p,.001)
     }
     if(f===3){ensure(sc.length<64,'Maximum 64 satellites.');sc.push(vizObject(b,true))}
   });
   pos.i=stop;
   if(!sc.length)continue;
   ensure(t!==null&&ok(t)&&Number.isSafeInteger(id),'Invalid timestamp.');
   ensure(!ep||!ep.p.length||len(ep.p)<1,'An Earth-centered recording is required.');
   let rot=null;
   if(ep?.s.length===9){
     const m=[ep.s.slice(0,3),ep.s.slice(3,6),ep.s.slice(6)];
     if(m.every(x=>Math.abs(len(x)-1)<1e-5)&&Math.abs(dot(m[0],m[1]))<1e-5&&len(sub(cross(m[0],m[1]),m[2]))<1e-5)rot=m;
   }
   sc.forEach((obj,j)=>{
     ensure(++count<=240000,'240,000-frame limit exceeded.');
     const name=obj.name||'SC '+(j+1),k=name+'#'+j;
     if(!map.has(k))map.set(k,{name,rows:[],limits:obj.limits});
     const vehicle=map.get(k);
     ensure(obj.p.length===3,'Missing spacecraft position.');
     const rec={t,id,r:mul(obj.p,.001),v:obj.v.length===3?mul(obj.v,.001):null,s:obj.s.length===3?obj.s:null,rot,sun};
     if(obj.wheels.length){rec.wheels=obj.wheels;rec.torque=obj.torque}
     if(vehicle.rows.at(-1)?.t===t)vehicle.rows.pop();
     vehicle.rows.push(rec);
   })
 }
 ensure(!bodySeen||earth,'Central bodies other than Earth are not supported.');
 ensure(map.size>0&&map.size<=64,'No valid Vizard spacecraft record found.');
 return {name:'Vizard',vehicles:[...map.values()],R,mu,kind:'Vizard BIN',params:{},marks:[]}
}
function npy(data){
 ensure(data.length>12&&data[0]===147&&decoder.decode(data.subarray(1,6))==='NUMPY','Unrecognized NPY header.');
 const view=new DataView(data.buffer,data.byteOffset,data.byteLength),pos=data[6]===1?10:12,
 offset=pos+(pos===10?view.getUint16(8,true):view.getUint32(8,true));
 ensure(offset<=data.length&&offset<8192,'Invalid NPY header size.');
 const head=decoder.decode(data.subarray(pos,offset));
 const dtype=head.match(/'descr':\s*'([<|=])([fiu])([48])'/),shape=head.match(/'shape':\s*\(([\d,\s]+)\)/);
 ensure(dtype&&shape&&head.includes("'fortran_order': False"),'Only C-order numeric NPY arrays are supported.');
 const dims=shape[1].split(',').map(Number).filter(Boolean);
 const [n,k=1]=dims,width=+dtype[3];
 ensure(n&&n<=240000&&dims.length<=2&&k<=128&&n*k*width===data.length-offset,'Unsupported NPY shape.');
 let f=dtype[2]==='f'?(width===8?'getFloat64':'getFloat32'):(dtype[2]==='i'?(width===8?'getBigInt64':'getInt32'):(width===8?'getBigUint64':'getUint32'));
 const values=new Float64Array(n*k);
 for(let i=0;i<values.length;i++){
   const val=Number(view[f](offset+i*width,true));ensure(ok(val),'NaN / Inf value.');values[i]=val
 }
 return {n,k,values,at(i){return Array.from(values.subarray(i*k,(i+1)*k))}}
}
async function readNPZ(b){
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),u=i=>d.getUint32(i,true),s=i=>d.getUint16(i,true);
 let end=b.length-22;while(end>=Math.max(0,b.length-65557)&&u(end)!==0x06054b50)end--;
 ensure(end>=0&&u(end)===0x06054b50&&s(end+10)<=256,'NPZ directory not found.');
 let off=u(end+16),total=0;const entries=new Map();
 for(let i=0;i<s(end+10);i++){
   ensure(u(off)===0x02014b50,'Corrupt ZIP directory.');
   const codec=s(off+10),size=u(off+20),sizeOut=u(off+24),n=s(off+28),name=decoder.decode(b.subarray(off+46,off+46+n)),ptr=u(off+42);
   off+=46+n+s(off+30)+s(off+32);total+=sizeOut;
   ensure(total<=MAX&&u(ptr)===0x04034b50&&/^[A-Za-z0-9_]+\.npy$/.test(name),'NPZ limit or filename error.');
   const start=ptr+30+s(ptr+26)+s(ptr+28);ensure(start+size<=b.length);
   let payload=b.subarray(start,start+size);
   if(codec===8){
     let source=new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),pos=0;
     payload=new Uint8Array(sizeOut);
     while(true){const chunk=await source.read();if(chunk.done)break;ensure(pos+chunk.value.length<=sizeOut);payload.set(chunk.value,pos);pos+=chunk.value.length}
     ensure(pos===sizeOut)
   }else ensure(codec===0&&size===sizeOut,'Unsupported NPZ compression method.');
   entries.set(name.slice(0,-4),npy(payload))
 }
 return entries
}
function seriesFromNPZ(npz){
 const recs=new Map();
 for(const [label,arr] of npz){
   let p=label.lastIndexOf('__');if(p<1)continue;
   let name=label.slice(0,p),key=label.slice(p+2);if(!recs.has(name))recs.set(name,Object.create(null));recs.get(name)[key]=arr
 }
 const list=[];
 for(let [name,data] of recs){
   let tm=data.time_s;
   ensure(tm?.k===1&&Object.values(data).every(a=>a.n===tm.n),'Recording time axis is missing or inconsistent.');
   let rows=Array.from(tm.values,(t,i)=>({t,i}));
   ensure(rows.every((r,i)=>!i||r.t>rows[i-1].t),'NPZ timestamps must increase.');
   list.push({name,data,rows});
 }
 return list
}
function mergeSeries(m,list,summary){
 let states=list.filter(d=>d.data.r_BN_N),paired=new Set();
 for(const {data} of list){
   for(const k of ['r_BN_N','v_BN_N','sigma_BN','sigma_BR','omega_BN_B','omega_BR_B'])if(data[k])ensure(data[k].k===3,'Invalid NPZ vector dimension.');
 }
 for(let d of states){
   let scName=summary?.recorders?.[d.name]?.source?.split('.')[0]||d.name;
   const candidate=m.vehicles.find(v=>v.name===scName)||(m.vehicles.length===1&&states.length===1&&m.kind==='Vizard BIN'?m.vehicles[0]:null);
   if(candidate){candidate.recorder=d.name;paired.add(d.name);continue}
   const {r_BN_N:r,v_BN_N:v,sigma_BN:s}=d.data;
   const rows=d.rows.map(({t,i})=>({t,id:i,r:mul(r.at(i),.001),v:v?mul(v.at(i),.001):null,s:s?.at(i)}));
   m.vehicles.push({name:scName,rows,recorder:d.name})
 }
 if(!m.vehicles.length){
   const rec=list.find(d=>d.data.sigma_BR)||list.find(d=>d.data.wheelSpeeds);
   if(rec)m.vehicles.push({name:rec.name,rows:rec.rows.map(({t,i})=>({t,id:i}))});
 }
 for(const vehicle of m.vehicles){
   for(let d of list){
     const a=d.data,fields=['sigma_BR','wheelSpeeds','motorTorque','omega_BN_B','omega_BR_B'];
     if(!fields.some(x=>a[x]))continue;
     if(m.vehicles.length>1&&vehicle.recorder!==d.name)continue;
     for(const s of vehicle.rows){
       if(s.t<d.rows[0].t-1e-8||s.t>d.rows.at(-1).t+1e-8)continue;
       const j=nearest(d.rows,s.t);
       if(a.sigma_BR){s.track=normAngle(a.sigma_BR.at(j));s.trackTime=d.rows[j].t}
       if(a.omega_BR_B)s.rateErr=mul(a.omega_BR_B.at(j),1/D);
       if(a.omega_BN_B)s.rate=mul(a.omega_BN_B.at(j),1/D);
       if(a.wheelSpeeds){s.wheels=mul(a.wheelSpeeds.at(j),60/TAU);s.wheelTime=d.rows[j].t}
       if(a.motorTorque)s.torque=a.motorTorque.at(j);
     }
     if(a.sigma_BR)vehicle.tracking=d.rows.map(({t,i})=>({t,err:normAngle(a.sigma_BR.at(i))}))
   }
 }
 m.channels=list;m.kind=m.kind==='Vizard BIN'?'BIN + NPZ':'MCP · NPZ'
}
function readEvents(text){
 const records=new Map(),marks=[];let env=null;
 for(const l of text.split('\n')){
   if(!l.trim())continue;
   const e=JSON.parse(l);
   if(e.t==='event'&&ok(e.time))marks.push({t:e.time,label:String(e.name).slice(0,80)});
   if(e.t==='burn'&&typeof e.name==='string'&&ok(e.time)&&ok(e.dv_mps))marks.push({t:e.time,label:e.name.slice(0,80)+' · '+e.dv_mps.toFixed(2)+' m/s'});
   if(e.t==='env'){
     ensure(e.central_body==='earth','Central bodies other than Earth are not supported.');
     const epoch=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(e.epoch_utc)?Date.parse(e.epoch_utc):NaN;
     ensure(ok(epoch),'Invalid environment epoch. ISO 8601 UTC is required.');env={epoch,epoch_utc:e.epoch_utc}
   }
   if(e.t!=='data'||!e.fields?.r_BN_N||!Array.isArray(e.time))continue;
   const vec3=v=>Array.isArray(v)&&v.length===3&&v.every(ok);
   ensure(e.time.length<=240000&&e.time.every(ok)&&e.time.every((_,i)=>vec3(e.fields.r_BN_N[i])&&['v_BN_N','sigma_BN'].every(k=>!e.fields[k]||vec3(e.fields[k][i]))),'Dashboard samples are missing or corrupt.');
   if(!records.has(e.label))records.set(e.label,new Map());
   let rows=records.get(e.label);
   e.time.forEach((t,i)=>{let f=e.fields;rows.set(t,{t,r:mul(f.r_BN_N[i],.001),v:f.v_BN_N?mul(f.v_BN_N[i],.001):null,s:f.sigma_BN?.[i]})})
 }
 return {marks,env,vehicles:Array.from(records,([label,dat])=>({name:String(label),rows:[...dat.values()].sort((x,y)=>x.t-y.t)}))}
}
async function missionFrom(files,label){
 let m={R:RE,mu:MU,vehicles:[],kind:'Dashboard',marks:[]},npz,meta,spec,events,params;
 ensure(files.length<=12&&files.reduce((n,f)=>n+f.size,0)<=MAX,'Maximum 128 MiB and 12 files per import.');
 const used=new Set();
 for(let file of files){
   const n=file.name.toLowerCase(),b=new Uint8Array(await file.arrayBuffer());
   let id=n.endsWith('.bin')?'bin':n.endsWith('.npz')?'npz':n;
   ensure(!used.has(id),'Select files from one run at a time.');used.add(id);
   if(id==='bin')m=readViz(b);
   if(id==='npz')npz=seriesFromNPZ(await readNPZ(b));
   if(n==='events.jsonl')events=readEvents(decoder.decode(b));
   if(n==='summary.json')meta=readJson(b);
   if(n==='spec.json')spec=readJson(b);
   if(n==='params.json')params=readJson(b)
 }
 if(events){m.marks=events.marks;if(!m.vehicles.length&&!npz)m.vehicles=events.vehicles}
 if(npz)mergeSeries(m,npz,meta);
 const bodies=Object.values(meta?.gravity||{});
 if(bodies.length){
   let b=bodies.find(o=>o.central_body==='earth');ensure(b&&bodies.length===1,'Select a single-central-body Earth scenario.');
   m.R=b.radius_m/1000;m.mu=b.mu_m3ps2/1e9;ensure(m.mu>390000&&m.mu<410000,'Earth gravitational parameter is inconsistent.')
 }
 if(meta?.maneuvers)for(let a of meta.maneuvers)if(ok(a.time_s))m.marks.push({t:a.time_s,label:'Maneuver · '+Number(a.dv_mps).toFixed(2)+' m/s'});
 m.name=label||files.find(f=>/\.(bin|npz|jsonl)$/.test(f.name))?.name||'Local recording';
 m.params={summary:meta,spec,params};
 if(events?.env){
   modelEnvironment(m,events.env);
   m.params.environment={epoch_utc:events.env.epoch_utc,vehicles:m.vehicles.map(v=>({name:v.name,rotation:v.modelRot?'computed GMST':v.modelRot===false?'recorded':'none',sun:v.modelSun?'computed analytic model':v.modelSun===false?'recorded':'none'}))}
 }
 return setupMission(m)
}
