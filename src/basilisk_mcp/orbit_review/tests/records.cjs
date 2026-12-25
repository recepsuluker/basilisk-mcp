const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=path.join(__dirname,'../src');
const core=['math','mission','readers'].map(f=>fs.readFileSync(path.join(src,f+'.js'),'utf8')).join('\n');
const satellite=require('../vendor/satellite.min.js');
const {sunVector,modelEnvironment,readEvents,zrot,project,ll,len,sub,unit,dot,missionFrom,setupMission,demoFleet,environment,coverage,intervals,monte,compare,readViz,shadow,RE,mrp}=Function('satellite','rng',core+'\nreturn {sunVector,modelEnvironment,readEvents,zrot,project,ll,len,sub,unit,dot,missionFrom,setupMission,demoFleet,environment,coverage,intervals,monte,compare,readViz,shadow,RE,mrp}')(satellite,(s)=>()=>{s=(1664525*s+1013904223)>>>0;return s/4294967296});
const A=setupMission(demoFleet()),B=setupMission(demoFleet(true)),st={lon:32.86,lat:39.93};
let v=A.vehicles[0];environment(v,A.R,st,10,false,0);
let cov=coverage(v,A.R,10),cov2=coverage(v,A.R,30);
assert.ok(cov.area>cov2.area&&cov.area<100&&cov.repeat<=cov.area);
assert.ok(v.rows[215].el>60&&Math.abs(v.rows[215].bore-v.rows[215].track)<1e-6);
assert.ok(intervals(v.rows,'shade',2).length>=2);
assert.ok(intervals(v.rows,'err',2).length===3);
assert.equal(shadow([-7000,0,0],[1.5e8,0,0],RE),2);
assert.equal(shadow([7000,0,0],[1.5e8,0,0],RE),0);
assert.ok(compare(v,B.vehicles[0],'h').rms>11);
assert.equal(compare(v,v,'err').rms,0);
let mc=monte(v.rows[215],A.mu,A.R,500,0,0);
assert.equal(mc.lo,mc.hi);
assert.ok(Math.abs(mc.lo-(550-(RE+550)*.00115))<1e-6);
assert.throws(()=>readViz(new Uint8Array([128,128])));
console.log('PASS · demo dynamics, geometry, eclipse, A/B, Monte Carlo, invalid .bin');
const near=(a,b,tol,what)=>assert.ok(Math.abs(a-b)<=tol,what+': '+a+' vs '+b);
const deg=180/Math.PI,jd=s=>satellite.jday(new Date(s)),angleBetween=(a,b)=>Math.acos(Math.min(1,dot(unit(a),unit(b))))*deg;
// Vallado, Fundamentals of Astrodynamics: example 3-5 (GMST) and example 5-1 (Sun, mean of date).
near(satellite.gstime(jd('1992-08-20T12:14:00Z'))*deg,152.578787810,1e-6,'GMST');
const sunRef=sunVector(jd('2006-04-02T00:00:00Z'));
[146186212,28788976,12481064].forEach((x,i)=>near(sunRef[i],x,50,'Sun, example 5-1'));
// Reference values from astropy 7 (IAU 1982 GMST with UT1=UTC; get_sun in mean equator and equinox of date).
for(const [when,gmst,s] of [
 ['2026-12-25T12:00:00Z',274.0154413679,[9.48196136e6,-1.34714390e8,-5.83956068e7]],
 ['2026-06-21T06:00:00Z',359.4529709678,[2.59879106e5,1.39478687e8,6.04613023e7]],
 ['2045-09-01T03:00:00Z',25.6891511664,[-1.41047337e8,4.94229119e7,2.14217943e7]]]){
 near(satellite.gstime(jd(when))*deg,gmst,1e-6,'GMST '+when);
 assert.ok(angleBetween(sunVector(jd(when)),s)<.011,'Sun direction '+when);
 near(len(sunVector(jd(when)))/len(s),1,2e-4,'Sun distance '+when)
}
// Vallado TEME to PEF test case, 2004-04-06 07:51:28.386009 UTC with UT1-UTC = -0.4399619 s.
const fixed=project([5094.18016210,6127.64465950,6380.34453270],zrot(satellite.gstime(satellite.jday(2004,4,6,7,51,27.9460471))));
[-1033.47503130,7901.30558560,6380.34453270].forEach((x,i)=>near(fixed[i],x,1e-3,'Earth-fixed position'));

const EPOCH='2026-12-25T12:00:00Z',envLine={t:'env',central_body:'earth',epoch_utc:EPOCH};
const a0=RE+400,rate=Math.sqrt(398600.436/a0**3),sun0=unit(sunVector(jd(EPOCH)));
// Circular orbit whose plane contains the Sun direction, starting at the subsolar point.
const side=unit([-sun0[1],sun0[0],0]),period=2*Math.PI/rate,time=Array.from({length:601},(_,i)=>i*10);
const at=(t,k)=>[0,1,2].map(i=>1000*k*(sun0[i]*Math.cos(rate*t)+side[i]*Math.sin(rate*t)));
const dataLine={t:'data',label:'sat',time,fields:{r_BN_N:time.map(t=>at(t,a0))}};
const eventFile=(...lines)=>new File([lines.map(l=>JSON.stringify(l)).join('\n')],'events.jsonl');
const run=async(...lines)=>{const m=await missionFrom([eventFile(...lines)],'run');environment(m.vehicles[0],m.R,st,10,false,0);return m};
async function environmentChecks(){
 const plain=await run(dataLine),p=plain.vehicles[0];
 assert.ok(!p.hasGeo&&!p.hasSun&&!plain.env&&!('environment' in plain.params)&&p.modelRot===undefined);
 assert.ok(p.rows.every(s=>!('rot' in s)&&!('sun' in s)&&s.loc===null&&s.shade===null));
 const m=await run(envLine,dataLine),v=m.vehicles[0];
 assert.ok(v.hasGeo&&v.hasSun&&v.modelRot&&v.modelSun&&m.env.epoch_utc===EPOCH);
 // Subsolar longitude is 12 h UT plus the equation of time: about 0 deg on 25 December. Latitude is the declination.
 near(v.rows[0].loc[0],Math.atan2(-1.34714390e8,9.48196136e6)*deg-274.0154413679+360,.011,'sub-satellite longitude');
 near(v.rows[0].loc[1],-23.386,.011,'sub-satellite latitude');
 assert.equal(v.rows[0].shade,0);
 assert.equal(v.rows[Math.round(period/20)].shade,2);
 const umbra=intervals(v.rows,'shade',2);assert.equal(umbra.length,1);
 // Cylindrical shadow: 2 asin(R/a)/n = 2168 s; the conical umbra is slightly shorter.
 const cylinder=2*Math.asin(RE/a0)/rate;
 assert.ok(umbra[0].to-umbra[0].from<cylinder&&umbra[0].to-umbra[0].from>cylinder-40);
 // Recorded values win, separately for rotation and Sun. A constant rotation matrix is not Earth rotation.
 const rows=(rot,sun)=>time.map(t=>({t,r:at(t,a0/1000),rot:rot(t),sun}));
 const recorded=[1e8,1e8,0],spin=t=>zrot(1+t*7.292115e-5),I=zrot(0);
 for(const [rot,sun,modelRot,modelSun] of [[spin,recorded,false,false],[spin,null,false,true],[()=>null,recorded,true,false],[()=>I,recorded,true,false]]){
  const w={vehicles:[{name:'x',rows:rows(rot,sun)}],R:RE,mu:398600.436};
  modelEnvironment(w,m.env);setupMission(w);const x=w.vehicles[0];
  assert.deepEqual([x.modelRot,x.modelSun,x.hasGeo,x.hasSun],[modelRot,modelSun,true,true]);
  assert.deepEqual(x.rows[7].rot,modelRot?v.rows[7].rot:spin(70));
  assert.deepEqual(x.rows[7].sun,modelSun?v.rows[7].sun:recorded)
 }
 for(const bad of [{...envLine,central_body:'mars'},{...envLine,epoch_utc:'2026-12-25T12:00:00'},{...envLine,epoch_utc:'2026-13-45T12:00:00Z'},{...envLine,epoch_utc:5}])
  await assert.rejects(run(bad,dataLine));
 const burn={t:'burn',name:'<b>TLI</b>',time:60,dv_mps:12.341,dv_prn_mps:[12.341,0,0],isp_s:null,mass_kg:null};
 assert.deepEqual(readEvents([burn,{...burn,dv_mps:'9'},{...burn,time:null},{...burn,name:{}}].map(x=>JSON.stringify(x)).join('\n')).marks,[{t:60,label:'<b>TLI</b> · 12.34 m/s'}]);
 console.log('PASS · GMST, Sun, Earth-fixed position, eclipse, recorded-value precedence, burns, no-env runs')
}
(async()=>{
await environmentChecks();
for(const dir of process.argv.slice(2)){
try{
const files=fs.readdirSync(dir).filter(x=>/^(vizard.bin|results.npz|spec.json|params.json|summary.json|events.jsonl)$/.test(x)).map(n=>new File([fs.readFileSync(path.join(dir,n))],n));
const r=await missionFrom(files,'test');
console.log(dir.split(path.sep).slice(-3).join('/'),r.kind,r.R,r.vehicles.map(x=>[x.name,x.rows.length,x.hasGeo,x.hasSun,x.hasTrack,x.rows[0].h,x.rows[0].rpm]));
for(let veh of r.vehicles){
 environment(veh,r.R,st,10,true,0);
 if(veh.hasPos)assert.ok(Number.isFinite(veh.rows.at(-1).el))
}
}catch(e){console.error(dir,e);process.exitCode=1}
}
})();
