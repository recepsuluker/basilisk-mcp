const metricsList={h:['Altitude','km'],err:['Attitude angle','°'],speed:['Speed','km/s'],rpm:['Maximum absolute wheel speed','rpm'],inc:['Inclination','°']};
function trio(items){
 return '<div class="labmetrics">'+items.map(([l,n,u])=>'<div><div class="muted">'+l+'</div><strong class="num">'+n+' <small>'+u+'</small></strong></div>').join('')+'</div>'
}
let bIndex=0;
function lab(){
 const b=compareSet?.vehicles[bIndex]||compareSet?.vehicles[0];
 const header='<div class="level"><h2>Simulation laboratory</h2><div class="tabs">'+btn('lab:0','A / B',labMode===0?'on':'')+btn('lab:1','Monte Carlo',labMode===1?'on':'')+'</div></div><hr>';
 if(labMode===0){
    let common=Object.keys(metricsList).filter(k=>b&&veh.rows.some(r=>ok(r[k]))&&b.rows.some(r=>ok(r[k]))&&(k!=='err'||b.hasTrack===veh.hasTrack));
    if(!common.includes(metric))metric=common[0];
    comparison=common.length?compare(veh,b,metric):null;
    let choices='<div class="split"><label class="field">A · '+esc(mission.name)+'<select id="labA">'+opts(mission.vehicles.map((v,i)=>[i,v.name]),vi)+'</select></label><label class="field">B · '+esc(compareSet?.name||'Select recording')+'<select id="labB" '+(!b?'disabled':'')+'>'+opts(compareSet?.vehicles.map((v,i)=>[i,v.name])||[],compareSet?.vehicles.indexOf(b))+'</select></label></div><div class="spacer"></div><div class="toolrow">'+btn('other',icon('folder')+'Select recording B')+(common.length?'<select id="compareMetric" aria-label="Metric">'+opts(common.map(k=>[k,metricsList[k].join(' · ')]),metric)+'</select>':'')+'</div>';
    let content='<p>'+(b?'No matching time interval or common metric.':'Select a second run to compare. A and B are aligned by relative start time.')+'</p>';
    if(comparison?.rows.length>1){
      const u=metricsList[metric][1];
      content=trio([['RMS difference',fmt(comparison.rms,3),u],['Maximum |B−A|',fmt(comparison.max,3),u],['Peak time',tm(comparison.peak),'']])+
      '<div class="row">'+badge(ac,'A · '+veh.name)+badge(colorOf(1),'B · '+b.name)+'</div><canvas class="labplot" id="labplot" aria-label="A and B time series"></canvas><div class="toolrow">'+btn('go:'+comparison.peak,'Go to largest difference')+btn('diffCSV','Difference CSV')+'</div><p class="note">B is linearly interpolated at A timestamps in the shared interval. Difference is B − A. Verify equivalent start times and references.</p>'
    }
    $('lab').innerHTML=header+choices+content
 }else{
    if(!now().r||!now().v){$('lab').innerHTML=header+'<p>Select a recording containing both position and velocity vectors.</p>';return}
    if(!mc)mc={...monte(now(),mission.mu,R,mcN,sigR,sigV),t:now().t};
    $('lab').innerHTML=header+'<h3>Perigee altitude distribution</h3><p>Add independent Gaussian errors to each Cartesian state component. Compute each sample’s two-body perigee altitude.</p><div class="inputs">'+numField('sigmaR','Position σ · m',sigR,0,100000)+numField('sigmaV','Velocity σ · m/s',sigV,0,100)+'</div><div class="spacer"></div><div class="toolrow"><select id="nsamples" aria-label="Sample count">'+opts([100,500,1000,5000,10000].map(n=>[n,n+' samples']),mcN)+'</select>'+btn('simulate','Compute at selected time','primary')+'</div>'+
    trio([['P05',fmt(mc.p05,2),'km'],['Median',fmt(mc.median,2),'km'],['P95',fmt(mc.p95,2),'km']])+
    '<canvas class="labplot" id="labplot" aria-label="Perigee altitude histogram"></canvas><p class="note">Fixed seed 2416 · T+ '+timeText(mc.t)+'. This plot stays fixed until recalculated. It does not rerun the full dynamics simulation.</p>'
 }
}
function labDraw(){
 if(!$('labplot'))return;
 if(labMode===0){tsChart('labplot',comparison.rows,['A','B'],null,'',true);return}
 let [g,w,h]=fit($('labplot')),max=Math.max(...mc.bins),dx=(w-45)/mc.bins.length;
 g.fillStyle=dim;g.font='12px Consolas,monospace';g.textAlign='left';g.fillText('Sample count',0,12);
 for(let i=0;i<=3;i++){
   let y=h-32-i/3*(h-60);g.fillStyle=dim;g.fillText(String(Math.round(max*i/3)),0,y+3);g.fillStyle='#283950';g.fillRect(40,y,w-45,1)
 }
 mc.bins.forEach((v,i)=>{let y=v/max*(h-60);g.fillStyle=i===mc.bins.indexOf(max)?ac:'#5798bd';g.fillRect(41+dx*i,h-32-y,Math.max(.8,dx-2),y)});
 g.fillStyle=dim;g.fillText(fmt(mc.lo,2)+' km',40,h-10);g.textAlign='right';g.fillText(fmt(mc.hi,2)+' km',w-4,h-10)
}
function labSide(){
 let content=block('A · Active recording',pair('Selection',timeText(now().t))+pair('Samples',veh.rows.length)+pair('Source',esc(mission.kind))+pair('Earth radius',fmt(R,4)+' km'));
 if(!labMode&&comparison?.rows.length){
   const ts=comparison.rows,x=ts[nearest(ts,now().t)],u=metricsList[metric][1];
   content+=block(now().t<ts[0].t||now().t>ts.at(-1).t?'Nearest common sample':'Time-aligned values',pair('A',fmt(x.A,4)+' '+u)+pair('B',fmt(x.B,4)+' '+u)+pair('Difference',fmt(x.delta,4)+' '+u)+'<canvas class="subchart" id="resid" aria-label="Difference B minus A"></canvas><div class="chartfoot"><span>'+tm(ts[0].t)+'</span><span>'+tm(ts.at(-1).t)+'</span></div>',tm(x.t))
 }else if(labMode&&mc)content+=block('Experiment record',pair('Trials',mc.N)+pair('Bound samples',mc.N-mc.invalid)+pair('Perigee < 0 km',mc.below)+pair('Position σ',mc.sigR+' m')+pair('Velocity σ',mc.sigV+' m/s')+pair('Seed',mc.seed)+btn('mcExport','Download result','full'));
 content+=block('Method','<p class="note">'+(labMode?'The calculation derives an osculating ellipse from position and velocity at the selected instant. P05 to P95 spans the central 90% of samples.':'Compare only equivalent physical quantities. Attitude tracking error and nadir angle are treated separately.')+'</p>');
 $('metrics').innerHTML=content;if($('resid'))tsChart('resid',comparison.rows,['delta'],0)
}
function findPeak(rows,k){
 let best=null;for(let s of rows)if(ok(s[k])&&(!best||s[k]>best[k]))best=s;return best
}
function summary(){
 const s=now(),peak=findPeak(veh.tracking||veh.rows,'err'),wheel=findPeak(veh.rows,'rpm');
 const ranges=arr=>arr.slice(0,20).map(a=>[a.from,a.to,a.time,a.val]);
 return {source:mission.demo?'synthetic':'import',clock_s:s.t,frame:s.id,earth_radius_km:R,
  altitude_km:s.h,speed_km_s:s.speed,inc_deg:s.inc,angle_definition:veh.hasTrack?'attitude tracking error':veh.hasAtt&&veh.hasPos?'body Z to nadir':undefined,angle_deg:s.err,
  angle_sample_s:s.trackTime??s.t,threshold_deg:threshold,peak_deg:peak?.err,peak_s:peak?.t,peak_rpm:wheel?.rpm,
  elevation_deg:s.el,mask_deg:mask,shadow:s.shade,approx_rotation:!!(veh.modelRot||assume&&!veh.hasGeo),approx_sun:!!(veh.modelSun||assume&&!veh.hasSun),
  first20_angle_windows:ranges(alarms),first20_station_windows:veh.geo?ranges(passes):null,first20_umbra_windows:veh.sun?ranges(umbra):null,
  coverage_pct:covCache?.area,comparison:comparison?.rows?.length?{field:metric,rms:comparison.rms,max:comparison.max,peak_s:comparison.peak}:undefined,
  mc:mc?{time:mc.t,n:mc.N,sigma_r_m:mc.sigR,sigma_v_mps:mc.sigV,p05_km:mc.p05,median_km:mc.median,p95_km:mc.p95}:undefined}
}
function fullData(){
 const s=now();
 return {name:mission.name,vehicle:veh.name,station:station,model:{mask,threshold,assume,angle},evidence:summary(),
 state:{t_s:s.t,position_km:s.r,velocity_km_s:s.v,mrp_BN:s.s,tracking_error_deg:s.track,omega_deg_s:s.rate,omega_error_deg_s:s.rateErr,quaternion_wxyz:s.axes?qAxes(s.axes):null,rotation:s.rot,wheels_rpm:s.wheels,torque_Nm:s.torque,geocentric_lonlat_deg:s.loc,station_range_km:s.range},
 mission_parameters:mission.params,events,pins,recorders:mission.channels?.map(d=>({name:d.name,nearby_s:d.rows[nearest(d.rows,s.t)].t,fields:Object.fromEntries(Object.entries(d.data).map(([k,a])=>[k,a.at(nearest(d.rows,s.t))]))}))}
}
function download(name,value,mime='application/json'){
 const blob=value instanceof Blob?value:new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)],{type:mime});
 const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000)
}
const toCsv=rows=>rows.map(r=>r.map(v=>ok(v)?v:'').join(',')).join('\r\n');
function csv(){
 const n=veh.rows.reduce((k,s)=>Math.max(k,s.wheels?.length||0,s.torque?.length||0),0);
 const columns=['t_s','frame','x_km','y_km','z_km','vx_kms','vy_kms','vz_kms','mrp1','mrp2','mrp3','altitude_km','inc_deg','speed_km_s','tracking_deg','z_nadir_deg','elevation_deg','range_km','shadow_0_sun_1_pen_2_umbra','lon_deg','lat_deg','tracking_sample_s','wheel_sample_s'];
 for(let i=0;i<n;i++)columns.push('rw'+(i+1)+'_rpm','rw'+(i+1)+'_Nm');
 const arr=veh.rows.map(s=>{let v=[s.t,s.id,...(s.r||Array(3)),...(s.v||Array(3)),...(s.s||Array(3)),s.h,s.inc,s.speed,s.track,s.bore,s.el,s.range,s.shade,...(s.loc||Array(2)),s.trackTime,s.wheelTime];for(let i=0;i<n;i++)v.push(s.wheels?.[i],s.torque?.[i]);return v});
 download('orbit-telemetry.csv',columns.join(',')+'\r\n'+toCsv(arr),'text/csv')
}
function rawCsv(n){
 const rec=mission.channels[n],entries=Object.entries(rec.data);
 const keys=entries.flatMap(([k,a])=>Array.from({length:a.k},(_,j)=>k+(a.k>1?'_'+j:'')));
 download('recorder-'+n+'.csv',keys.join(',')+'\r\n'+toCsv(rec.rows.map(r=>entries.flatMap(([k,a])=>a.at(r.i)))),'text/csv')
}
function parameters(){
 modal('Recording and parameters','<p>Selected state, attitude, recording configuration and available recorder fields. Live system credentials are not part of this package. Review content before sharing.</p><div class="toolrow">'+btn('json','Parameter JSON','primary')+btn('csv','State CSV')+'</div>'+
 (mission.channels?'<h3 style="margin-top:16px">CSV at native sample rate</h3><div class="toolrow">'+mission.channels.map((v,i)=>btn('raw:'+i,esc(v.name))).join('')+'</div>':'')+'<pre>'+esc(JSON.stringify(fullData(),null,2))+'</pre>',true)
}
function rowsTable(rows){return '<div style="overflow:auto"><table>'+rows.map(r=>'<tr>'+r.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join('')+'</table></div>'}
function reportBody(){
 const a=summary(),s=now();
 return '<h3>'+esc(veh.name)+' · '+esc(mission.kind)+' · T+ '+timeText(s.t)+'</h3>'+
 rowsTable([['Altitude',fmt(s.h,3)+' km'],['Speed',fmt(s.speed,4)+' km/s'],[errName(),fmt(s.err,3)+'°'],['Maximum angle',ok(a.peak_deg)?fmt(a.peak_deg)+'° · '+tm(a.peak_s):'—'],['Above-threshold intervals',ok(a.peak_deg)?threshold+'° · '+alarms.length:'—'],['Peak wheel speed',fmt(a.peak_rpm,1)+' rpm'],['Station',esc(station.name)+' · '+mask+'°'],['Geometric pass count',veh.geo?passes.length:'—'],['Umbra intervals',veh.sun?umbra.length:'—'],['Observed global area',covCache?fmt(covCache.area,2)+' %':'—'],...(mc?[['Perigee P05 / P95',fmt(mc.p05)+' / '+fmt(mc.p95)+' km · '+tm(mc.t)]]:[]),...(a.comparison?[['A/B RMS · '+esc(metric),fmt(a.comparison.rms,4)+' '+metricsList[metric][1]]]:[])])+
 '<p>'+esc(assume?'Approximate environment model enabled. If Earth rotation is missing, initial angle is '+angle+'°; if Sun data is missing, a fixed direction is used. ':'')+esc(envNote(veh)?'T+0 = '+mission.env.epoch_utc+'. '+envNote(veh)+' ':'')+'Sphere radius '+fmt(R,4)+' km. Passes are calculated from recorded samples. No RF link or fault diagnosis can be inferred.</p>'+
 '<h3>Mission sequence · first 60 events</h3>'+rowsTable(events.slice(0,60).map(e=>[esc(e.label),timeText(e.t)]))+
 '<p>Orbit Review · Engineering preview. Attitude and wheel channels in demo flights are synthetic.</p>'
}
function briefing(){
 modal('Mission review report','<div class="toolrow">'+btn('saveReport','HTML report','primary')+btn('json','JSON')+btn('csv','CSV')+btn('snapshot','Image')+'</div><hr>'+reportBody(),true)
}
function saveReport(){download('OrbitReview-Report.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>Orbit Review</title><style>body{max-width:840px;margin:35px auto;font:16px system-ui;color:#162b40;padding:15px}h1{border-bottom:4px solid #10bda4;padding-bottom:14px}table{border-collapse:collapse;width:100%}td{padding:8px;border-bottom:1px solid #d5e1e9}td:last-child{text-align:right;font-family:monospace}p{line-height:1.5}</style><h1>Orbit Review · Mission report</h1>'+reportBody()+'</html>','text/html')}
