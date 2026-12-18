// Satellite.js v6.0.1 is vendored with its MIT license.
function csvTable(s){
 let rows=[],row=[],cell='',quoted=false;
 for(let i=0;i<s.length;i++){
 const ch=s[i];if(ch==='"'){if(quoted&&s[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
 else if(!quoted&&(ch===','||ch==='\n')){row.push(cell.trim());cell='';if(ch==='\n'){if(row.some(Boolean))rows.push(row);row=[]}}
 else if(ch!=='\r')cell+=ch
 }ensure(!quoted,'Unclosed CSV quotes.');if(cell||row.length){row.push(cell.trim());rows.push(row)}return rows
}
function loadGP(text,name,epoch=Date.now()-7200000){
 const vehicles=[];let records,kind;
 if(text.trim().startsWith('[')||text.trim().startsWith('{')){
 records=JSON.parse(text);if(!Array.isArray(records))records=[records];kind='OMM JSON'
 }else if(text.includes('MEAN_MOTION')){
 const table=csvTable(text),keys=table.shift();records=table.map(r=>Object.fromEntries(keys.map((k,i)=>[k,r[i]])));kind='GP CSV'
 }else{
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);records=[];
 for(let i=0;i<lines.length;i++){
  let label=lines[i].startsWith('1 ')?'':lines[i++].replace(/^0 /,'');
  ensure(lines[i]?.startsWith('1 ')&&lines[i+1]?.startsWith('2 '),'Missing TLE line pairs.');
  records.push({label,l1:lines[i],l2:lines[++i]})
 }kind='TLE'
 }
 ensure(records.length>0&&records.length<=25000,'Select 1–25,000 catalog records. The first 1,800 are propagated.');const available=records.length;records=records.slice(0,1800);
 const seen=new Set();
 for(const d of records){
 try{
  if(!d.l1)ensure(['NORAD_CAT_ID','EPOCH','MEAN_MOTION','ECCENTRICITY','INCLINATION','RA_OF_ASC_NODE','ARG_OF_PERICENTER','MEAN_ANOMALY'].every(k=>d[k]!==undefined),'Missing GP field.');
  const rec=d.l1?satellite.twoline2satrec(d.l1,d.l2):satellite.json2satrec(d);
  const norad=String(d.NORAD_CAT_ID||rec.satnum);
  if(seen.has(norad))continue;
  const position=t=>{const a=satellite.propagate(rec,new Date(epoch+t*1000));return a?.position&&[a.position.x,a.position.y,a.position.z]};
  const r=position(7200);if(!r||rec.error||len(r)<RE*.995||len(r)>2e6)continue;
  const h=len(r)-RE,v={name:String(d.OBJECT_NAME||d.label||'NORAD '+norad).slice(0,45),norad,satrec:rec,hasPos:true,position,start:0,end:86400,group:(rec.a*RE*(1+rec.ecco)-RE)<2000?'LEO':Math.abs(TAU/rec.no-1436)<25&&rec.ecco<.02&&rec.inclo/D<5?'GEO':rec.a*RE-RE<30000?'MEO':'OTHER',elementEpoch:((rec.jdsatepoch-2440587.5)*86400000)};
  vehicles.push(v);seen.add(norad)
 }catch(e){continue}
 }
 ensure(vehicles.length,'No propagatable Earth-centered GP / TLE records found.');
 return {name:name||'Satellite catalog',kind:kind+' · SGP4',catalog:true,epoch,vehicles,R:RE,mu:MU,marks:[],
 params:{source:name,method:'SGP4 / TEME',reference_utc:new Date(epoch).toISOString(),input_count:available,displayed_input:records.length,accepted:vehicles.length,rejected:records.length-vehicles.length,span_s:86400,dt_s:20}}
}
function catalogForm(){
 modal('Orbital catalog','<h3>Import GP CSV, OMM JSON or TLE</h3><p>Select a file for ISS, Starlink or other satellites. Catalog orbits are propagated with SGP4 in the TEME frame. Positions are computed predictions.</p><div class="toolrow">'+btn('catalog:file','Select catalog file','primary')+btn('catalog:sample','Archived station sample')+'</div><hr><h3>Fetch CelesTrak data</h3><p>The local launcher downloads the selected public catalog on request. Save it as a backup if needed.</p><div class="toolrow"><select id="gpGroup" aria-label="Catalog group">'+opts([['stations','Space stations'],['starlink','Starlink'],['gps-ops','GPS'],['science','Science']], 'stations')+'</select>'+btn('catalog:sync','Fetch data')+'</div><div id="catalogStatus"></div><p class="note">Displays up to 1,800 records. Element epoch appears in spacecraft details. Older elements reduce pass accuracy. These catalogs contain no attitude, battery or temperature data.</p>',true)
}
const gpFixture=[{"OBJECT_NAME":"ISS (ZARYA)","OBJECT_ID":"1998-067A","EPOCH":"2026-12-16T13:07:41.783232","MEAN_MOTION":15.49898308,"ECCENTRICITY":0.0006924,"INCLINATION":51.6312,"RA_OF_ASC_NODE":117.5429,"ARG_OF_PERICENTER":134.871,"MEAN_ANOMALY":225.2842,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":25544,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":60002,"BSTAR":0.00011063,"MEAN_MOTION_DOT":5.842e-05,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"POISK","OBJECT_ID":"2009-060A","EPOCH":"2026-12-16T05:23:27.484224","MEAN_MOTION":15.49891222,"ECCENTRICITY":0.0007036,"INCLINATION":51.6313,"RA_OF_ASC_NODE":119.1403,"ARG_OF_PERICENTER":134.057,"MEAN_ANOMALY":226.0999,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":36086,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":58716,"BSTAR":9.6173365e-05,"MEAN_MOTION_DOT":5.017e-05,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"CSS (TIANHE)","OBJECT_ID":"2021-035A","EPOCH":"2026-12-16T19:52:17.892768","MEAN_MOTION":15.59278211,"ECCENTRICITY":0.0005667,"INCLINATION":41.4698,"RA_OF_ASC_NODE":292.0139,"ARG_OF_PERICENTER":51.2597,"MEAN_ANOMALY":308.8747,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":48274,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":32169,"BSTAR":0.00016557,"MEAN_MOTION_DOT":0.00013091,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"ISS (NAUKA)","OBJECT_ID":"2021-066A","EPOCH":"2026-12-16T13:07:41.783232","MEAN_MOTION":15.49898308,"ECCENTRICITY":0.0006924,"INCLINATION":51.6312,"RA_OF_ASC_NODE":117.5429,"ARG_OF_PERICENTER":134.871,"MEAN_ANOMALY":225.2842,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":49044,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":58736,"BSTAR":0.00011063,"MEAN_MOTION_DOT":5.842e-05,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"CSS (WENTIAN)","OBJECT_ID":"2022-085A","EPOCH":"2026-12-16T19:52:17.892768","MEAN_MOTION":15.59278211,"ECCENTRICITY":0.0005667,"INCLINATION":41.4698,"RA_OF_ASC_NODE":292.0139,"ARG_OF_PERICENTER":51.2597,"MEAN_ANOMALY":308.8747,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":53239,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":28823,"BSTAR":0.00016557,"MEAN_MOTION_DOT":0.00013091,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"CSS (MENGTIAN)","OBJECT_ID":"2022-143A","EPOCH":"2026-12-16T19:52:17.892768","MEAN_MOTION":15.59278211,"ECCENTRICITY":0.0005667,"INCLINATION":41.4698,"RA_OF_ASC_NODE":292.0139,"ARG_OF_PERICENTER":51.2597,"MEAN_ANOMALY":308.8747,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":54216,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":30913,"BSTAR":0.00016557,"MEAN_MOTION_DOT":0.00013091,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"SZ-21 MODULE","OBJECT_ID":"2025-246C","EPOCH":"2026-12-16T01:18:36.274464","MEAN_MOTION":16.11166926,"ECCENTRICITY":0.00137122,"INCLINATION":41.4601,"RA_OF_ASC_NODE":235.3848,"ARG_OF_PERICENTER":264.7694,"MEAN_ANOMALY":95.1598,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":66515,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":6265,"BSTAR":0.00029310571,"MEAN_MOTION_DOT":0.00316184,"MEAN_MOTION_DDOT":5.632567e-05},{"OBJECT_NAME":"DUPLEX","OBJECT_ID":"1998-067XT","EPOCH":"2026-12-16T12:06:08.427744","MEAN_MOTION":15.83586638,"ECCENTRICITY":0.0001776,"INCLINATION":51.6212,"RA_OF_ASC_NODE":77.2906,"ARG_OF_PERICENTER":306.4974,"MEAN_ANOMALY":53.5865,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":66906,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":5931,"BSTAR":0.00034205,"MEAN_MOTION_DOT":0.00076737,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"KNACKSAT-2","OBJECT_ID":"1998-067YA","EPOCH":"2026-12-16T06:52:28.161120","MEAN_MOTION":15.91015384,"ECCENTRICITY":0.0003034,"INCLINATION":51.6182,"RA_OF_ASC_NODE":83.3408,"ARG_OF_PERICENTER":298.7335,"MEAN_ANOMALY":61.3365,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":67683,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":4890,"BSTAR":0.00064750844,"MEAN_MOTION_DOT":0.00206287,"MEAN_MOTION_DDOT":2.6806764e-05},{"OBJECT_NAME":"PROGRESS-MS 34","OBJECT_ID":"2026-093A","EPOCH":"2026-12-16T05:23:27.484224","MEAN_MOTION":15.49891222,"ECCENTRICITY":0.0007036,"INCLINATION":51.6313,"RA_OF_ASC_NODE":119.1403,"ARG_OF_PERICENTER":134.057,"MEAN_ANOMALY":226.0999,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":68837,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":58829,"BSTAR":9.6173365e-05,"MEAN_MOTION_DOT":5.017e-05,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"TIANZHOU-10","OBJECT_ID":"2026-102A","EPOCH":"2026-12-16T06:02:13.299648","MEAN_MOTION":15.59261725,"ECCENTRICITY":0.00057488,"INCLINATION":41.4701,"RA_OF_ASC_NODE":295.5139,"ARG_OF_PERICENTER":46.0115,"MEAN_ANOMALY":314.1197,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":69049,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":31219,"BSTAR":0.00018063198,"MEAN_MOTION_DOT":0.00014306,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"SOYUZ-MS 29","OBJECT_ID":"2026-162A","EPOCH":"2026-12-16T05:23:27.484224","MEAN_MOTION":15.49891222,"ECCENTRICITY":0.0007036,"INCLINATION":51.6313,"RA_OF_ASC_NODE":119.1403,"ARG_OF_PERICENTER":134.057,"MEAN_ANOMALY":226.0999,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":100057,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":60083,"BSTAR":9.6173365e-05,"MEAN_MOTION_DOT":5.017e-05,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"PROGRESS-MS 35","OBJECT_ID":"2026-212A","EPOCH":"2026-12-16T05:23:27.484224","MEAN_MOTION":15.49891222,"ECCENTRICITY":0.0007036,"INCLINATION":51.6313,"RA_OF_ASC_NODE":119.1403,"ARG_OF_PERICENTER":134.057,"MEAN_ANOMALY":226.0999,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":100712,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":1492,"BSTAR":9.6173365e-05,"MEAN_MOTION_DOT":5.017e-05,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"CREW DRAGON 13","OBJECT_ID":"2026-226A","EPOCH":"2026-12-16T05:23:27.484224","MEAN_MOTION":15.49891222,"ECCENTRICITY":0.0007036,"INCLINATION":51.6313,"RA_OF_ASC_NODE":119.1403,"ARG_OF_PERICENTER":134.057,"MEAN_ANOMALY":226.0999,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":100882,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":1264,"BSTAR":9.6173365e-05,"MEAN_MOTION_DOT":5.017e-05,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"PROGRESS-MS 36","OBJECT_ID":"2026-263A","EPOCH":"2026-12-16T05:23:27.484224","MEAN_MOTION":15.49891222,"ECCENTRICITY":0.0007036,"INCLINATION":51.6313,"RA_OF_ASC_NODE":119.1403,"ARG_OF_PERICENTER":134.057,"MEAN_ANOMALY":226.0999,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":101457,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":340,"BSTAR":9.6173365e-05,"MEAN_MOTION_DOT":5.017e-05,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"SHENZHOU-24 (SZ-24)","OBJECT_ID":"2026-266A","EPOCH":"2026-12-16T06:02:13.299648","MEAN_MOTION":15.59261725,"ECCENTRICITY":0.00057488,"INCLINATION":41.4701,"RA_OF_ASC_NODE":295.5139,"ARG_OF_PERICENTER":46.0115,"MEAN_ANOMALY":314.1197,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":101512,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":32231,"BSTAR":0.00018063198,"MEAN_MOTION_DOT":0.00014306,"MEAN_MOTION_DDOT":0},{"OBJECT_NAME":"CYGNUS NG-25","OBJECT_ID":"2026-271A","EPOCH":"2026-12-16T05:23:27.484224","MEAN_MOTION":15.49891222,"ECCENTRICITY":0.0007036,"INCLINATION":51.6313,"RA_OF_ASC_NODE":119.1403,"ARG_OF_PERICENTER":134.057,"MEAN_ANOMALY":226.0999,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":101527,"ELEMENT_SET_NO":999,"REV_AT_EPOCH":224,"BSTAR":9.6173365e-05,"MEAN_MOTION_DOT":5.017e-05,"MEAN_MOTION_DDOT":0}];
const gpFixtureTime="2026-12-17T04:13:48.266128+00:00";
async function catalogAction(k){
 if(k==='file')$('gpFile').click();
 if(k==='sample'){
  const fixed=Date.parse(gpFixture[0].EPOCH+'Z')-7200000;
  const m=loadGP(JSON.stringify(gpFixture),'CelesTrak · archived stations',fixed);
  m.params.fetched_utc=gpFixtureTime;m.original=gpFixture;m.historical=true;
  close();setMission(m)
 }
 if(k==='sync'){
  ensure(bridge,'Use the local launcher to fetch data, or import a catalog file.');
  const el=$('catalogStatus');el.textContent='Waiting for CelesTrak data…';
  try{const r=await(await api('catalog',{group:$('gpGroup').value})).json();const m=loadGP(JSON.stringify(r.data),'CelesTrak · '+r.group);m.params.fetched_utc=r.fetched_utc;m.params.available=r.total;m.original=r.data;close();setMission(m);notify(r.total+' input records; '+m.vehicles.length+' spacecraft loaded.')}
  catch(e){el.textContent=e.message}
 }
 if(k==='export')download('Orbit-Catalog.json',mission.original||mission.params);
 if(k==='live'){
  ensure(mission.catalog&&!mission.historical,'Import a current catalog to use live time.');seekTime(clamp((Date.now()-mission.epoch)/1000,0,veh.end));$('speed').value='1×';play()
 }
}
function viewForm(){
 modal('View and quick targets','<div class="inputs"><label>Reference frame<select id="reference">'+opts([['fixed','Earth-fixed'],['inertial',mission.catalog?'TEME':'ECI']],geoFrame)+'</select></label>'+numField('maxAlt','Maximum altitude · km',altFilter,200,100000)+'</div><hr><div class="toolrow">'+btn('view:apply','Apply','primary')+btn('view:follow','Follow satellite')+btn('view:inspect','Inspect body')+'</div><hr><h3>Quick targets</h3><div class="toolrow">'+mission.vehicles.map((v,i)=>({v,i})).filter(({v,i})=>watch.has(i)||/ISS|ZARYA|TIANGONG|HUBBLE|NOAA|GOES/i.test(v.name)).slice(0,8).map(({v,i})=>btn('follow:'+i,esc(v.name))).join('')+btn('fleet:manage','All spacecraft')+'</div><p class="note">Altitude filter affects other satellites. The selected spacecraft remains visible.</p>')
}
function stationFromMap(x,y){
 if(!mapRect)return;const [x0,y0,w,h]=mapRect;
 if(x<x0||x>x0+w||y<y0||y>y0+h)return;
 const st={name:'Map station '+(stations.length+1),lat:90-180*(y-y0)/h,lon:360*(x-x0)/w-180};
 stations.push(st);station=st;recalculate();setMode(2);notify('Ground station added from map.')
}
