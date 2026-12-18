const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=path.join(__dirname,'../src');
const core=['math','mission','readers'].map(f=>fs.readFileSync(path.join(src,f+'.js'),'utf8')).join('\n');
const {missionFrom,setupMission,demoFleet,environment,coverage,intervals,monte,compare,readViz,shadow,RE,mrp}=Function('rng',core+'\nreturn {missionFrom,setupMission,demoFleet,environment,coverage,intervals,monte,compare,readViz,shadow,RE,mrp}')((s)=>()=>{s=(1664525*s+1013904223)>>>0;return s/4294967296});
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
(async()=>{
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
