const icons={
 orbit:'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M4 13C-4 23 10 20 19 11S20 2 15 5',
 cube:'M12 2 21 7V17L12 22 3 17V7Z M3 7 12 12 21 7 M12 12V22',
 map:'M3 5 9 2 15 5 21 2V19L15 22 9 19 3 22Z M9 2V19 M15 5V22',
 lab:'M9 3H15 M10 3V10L3 20Q3 21 5 21H19Q21 21 20 19L14 10V3 M7 15H17',
 folder:'M2 8V4H10L12 7H21V10 M2 9H22L19 20H5Z',
 ai:'M7 5H17Q21 5 21 9V14Q21 18 17 18H11L6 21V18H5Q3 18 3 15V9Q3 5 7 5Z M7 11H7.4 M12 11H12.4 M17 11H17.4',
 help:'M22 12A10 10 0 1 1 2 12 10 10 0 0 1 22 12 M9 9A3 3 0 1 1 14 11L12 13V14 M12 17V17.2',
 tune:'M3 6H8 M12 6H21 M3 12H14 M18 12H21 M3 18H6 M10 18H21 M8 4H12V8H8Z M14 10H18V14H14Z M6 16H10V20H6Z',
 export:'M4 16V20H20V16 M12 3V15 M7 10 12 15 17 10',
 restart:'M5 5V19 M18 5 8 12 18 19Z',prev:'M14 6 8 12 14 18',next:'M10 6 16 12 10 18',
 play:'M6 4 20 12 6 20Z',pause:'M6 4H10V20H6Z M14 4H18V20H14Z',
 pin:'M6 3H18V21L12 17 6 21Z',close:'M6 6 18 18M6 18 18 6',
 sat:'M12 3 21 12 12 21 3 12Z M6 9 3 6 6 3 9 6 M15 18 18 21 21 18 18 15 M7.5 7.5 16.5 16.5 M9 15 15 9',
 station:'M3 5Q1 19 16 18Z M10 18 7 22 M10 11 16 5 M17 9Q19 4 14 3 M21 10Q24 1 13 1',
 layers:'M2 7 12 2 22 7 12 12Z M2 12 12 17 22 12 M2 17 12 22 22 17',
 target:'M20 12A8 8 0 1 1 4 12 8 8 0 1 1 20 12 M12 1V6 M12 18V23 M1 12H6 M18 12H23 M12 11V13',
 camera:'M3 7H7L9 4H15L17 7H21V20H3Z M16 13A4 4 0 1 1 8 13 4 4 0 1 1 16 13',
 plus:'M5 12H19 M12 5V19',eye:'M2 12Q12 -2 22 12Q12 26 2 12 M15 12A3 3 0 1 1 9 12 3 3 0 1 1 15 12',
 sun:'M17 12A5 5 0 1 1 7 12 5 5 0 0 1 17 12 M12 1V4M12 20V23M1 12H4M20 12H23M4 4 6 6M18 18 20 20M4 20 6 18M18 6 20 4',
 file:'M5 2H14L20 8V22H5Z M14 2V8H20 M9 13H16 M9 17H15',refresh:'M4 11 A8 8 0 1 1 6 18 M4 4V11H11',
 info:'M22 12A10 10 0 1 1 2 12 10 10 0 0 1 22 12 M12 10V17 M12 6V7'
};
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true" class="ico"><path d="'+icons[k]+'"/></svg>';
const esc=t=>String(t??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';');
const fmt=(n,d=2)=>ok(n)?n.toFixed(d):'—';
const tm=t=>{const a=Math.floor(t+1e-7);return [Math.floor(a/3600),Math.floor(a/60)%60,a%60].map(v=>String(v).padStart(2,'0')).join(':')};
const timeText=t=>tm(Math.round(t*1000)/1000)+(Math.round(t*1000)%1000?'.'+String(Math.round(t*1000)%1000).padStart(3,'0'):'');
const btn=(a,content,cls='',attrs='')=>'<button class="'+cls+'" data-act="'+a+'" '+attrs+'>'+content+'</button>';
const square=(a,ic,title)=>btn(a,icon(ic),'square','title="'+title+'" aria-label="'+title+'"');
const badge=(n,s)=>'<span class="legend"><i style="background:'+n+'"></i>'+esc(s)+'</span>';
const cap=(s,tail='')=>'<div class="cap"><span>'+s+'</span><em>'+tail+'</em></div>';
const block=(s,inner,tail='')=>'<section class="block">'+cap(s,tail)+inner+'</section>';
const pair=(k,v)=>'<div class="pair"><span>'+k+'</span><b>'+v+'</b></div>';
const boxes=arr=>'<div class="numbers">'+arr.map(([k,v,u])=>'<div>'+k+'<strong>'+v+' <small>'+(u||'')+'</small></strong></div>').join('')+'</div>';
const item=(act,txt,on,ic,tail='')=>btn(act,(ic?icon(ic):'')+'<span class="clip">'+esc(txt)+'</span><em>'+tail+'</em>','item'+(on?' on':''));
const check=(id,text,state)=>'<label class="check"><input type="checkbox" id="'+id+'" '+(state?'checked':'')+'>'+text+'</label>';
const opts=(choices,sel)=>choices.map(([k,n])=>'<option value="'+esc(k)+'" '+(String(k)===String(sel)?'selected':'')+'>'+esc(n)+'</option>').join('');
const numField=(id,t,n,l,h)=>'<label>'+t+'<input type="number" id="'+id+'" min="'+l+'" max="'+h+'" step="any" value="'+n+'"></label>';
const getNum=id=>{const el=$(id),n=el.valueAsNumber;ensure(ok(n)&&el.checkValidity(),'Value out of range. '+el.min+' – '+el.max+' is the permitted range.');return n};
const now=()=>veh.rows[idx],titles=['Overview','Attitude','Ground','Analysis'];
let mission,veh,vi=0,idx=0,mode=0,station=stations[0],passes=[],alarms=[],shadows=[],umbra=[],mask=10,threshold=2,pins=[],events=[],assume=false,angle=0,
cam3,camG,drag=null,playing=false,raf=0,pTime=0,pLast=0,toastTimer,compareSet=null,metric='h',labMode=0,comparison=null,mc=null,mcN=500,sigR=100,sigV=.1,localRuns=[],bridge=null;
const layers={path:true,model:true,labels:true,fleet:true,station:true,footprint:true,heat:true};
function notify(s){
 const old=$('modalError');if(old)old.remove();
 if($('modal').open){let el=document.createElement('p');el.id='modalError';el.className='warnline';el.textContent=s;$('modalContent').prepend(el);$('modal').scrollTop=0;return}
 $('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5200)
}
function modal(title,body,wide=false){
 stop();$('modalTitle').textContent=title;$('modal').className=wide?'wide':'';
 $('modalContent').innerHTML=body;$('modal').scrollTop=0;if(!$('modal').open)$('modal').showModal()
}
function close(){if($('modal').open)$('modal').close()}
function homeG(){
 const v=now().axes?unit(unproject([-.36,-.64,.79],now().axes)):unit([1,1,1]),a=ll(v);
 camG={lon:a[0]*D,lat:a[1]*D,z:1,detail:true}
}
function home3(){
 let step=Math.max(1,Math.floor(veh.rows.length/100)),a=R;
 for(let i=0;i<veh.rows.length;i+=step)if(veh.rows[i].r)a=Math.max(a,len(veh.rows[i].r));
 cam3={lon:-12*D,lat:17*D,z:Math.min(1,R*1.1/a),follow:false}
}
function setMission(m){
 stop();mission=m;R=m.R;assume=false;angle=0;pins=[];customShape=null;
 bIndex=0;compareSet=mission.demo?setupMission(demoFleet(true)):null;labMode=0;
 selectVehicle(0,mission.demo?860:mission.vehicles[0].start);setMode(0)
}
function selectVehicle(n,t){
 vi=n;veh=mission.vehicles[n];idx=nearest(veh.rows,t);metric=veh.hasPos?'h':veh.hasTrack?'err':'rpm';
 $('scrub').min=veh.start;$('scrub').max=veh.end;home3();homeG();recalculate()
}
// A window cut by the recording has no entry or exit there.
function edges(list,on,off,inside){
 return list.flatMap(q=>[{t:q.from,label:q.from<=veh.start?inside+' at start of recording':on},{t:q.to,label:q.to>=veh.end?inside+' at end of recording':off}])
}
function recalculate(){
 environment(veh,R,station,mask,assume,angle);
 passes=veh.geo?intervals(veh.rows,'el',mask):[];
 shadows=veh.sun?intervals(veh.rows,'shade',1):[];umbra=veh.sun?intervals(veh.rows,'shade',2):[];
 // Without attitude tracking data there is no pointing target to deviate from.
 alarms=veh.hasTrack?intervals(veh.tracking||veh.rows,'err',threshold):[];
 covCache=veh.geo?coverage(veh,R,mask):null;
 events=[...mission.marks,...pins,...alarms.map((q,i)=>({t:q.time,label:'Deviation '+(i+1)+' · '+fmt(q.val,1)+'°'})),
 ...edges(passes,station.name+' · AOS',station.name+' · LOS',station.name+' · in view'),
 ...edges(umbra,'Umbra entry','Umbra exit','In umbra')];
 if(!events.length)events=[{t:veh.start,label:'Start'},{t:veh.end,label:'End of recording'}];
 // A mark up to one sample after the last record still belongs to the run.
 const late=veh.rows.length>1?veh.end-veh.rows.at(-2).t:0;
 events=events.filter(a=>a.t>=veh.start&&a.t<=veh.end+late).sort((a,b)=>a.t-b.t);
 mc=null;comparison=null;
}
function tree(){
 $('tree').innerHTML='<section class="block"><div class="identity">'+icon('layers')+'<div class="clip">'+esc(mission.name)+'<span>'+esc(mission.kind)+'</span></div></div></section>'+
 block('Mission tree','<div class="group">'+icon('sat')+' Spacecraft</div><div class="scroll">'+mission.vehicles.map((v,i)=>item('sc:'+i,v.name,i===vi,null,'<i class="dot" style="color:'+colorOf(i)+'"></i>')).join('')+'</div>'+
 '<div class="group">'+icon('station')+' Ground stations</div><div class="scroll">'+stations.map((s,i)=>item('st:'+i,s.name,s===station,null,s===station?'●':'')).join('')+'</div>'+
 item('addStation','Add station',false,'plus'),mission.vehicles.length+' spacecraft')+
 block('Mission timeline','<div class="scroll" id="phases">'+events.slice(0,400).map((e,i)=>btn('go:'+e.t,'<i></i><span>'+esc(e.label)+'<small>'+timeText(e.t)+'</small></span>','phase','data-ev="'+i+'"')).join('')+'</div>'+btn('events','All events','flat'),events.length)
}
function cameraTools(){
 const select=(id,items,v)=>'<select id="'+id+'" aria-label="View">'+opts(items,v)+'</select>';
 $('camTools').innerHTML=(mode===0?select('camPick',[[0,'Earth'],[1,'Follow satellite'],[2,'Polar'],[3,'Equatorial']],cam3.follow?1:0):
 mode===1?select('camBody',[[0,'Free view'],[1,'+X axis'],[2,'+Y axis'],[3,'+Z axis']],0):'')+
 square('layers','layers','Layers')+square('snapshot','camera','Download image');
 $('camZoom').innerHTML=mode<2?btn('in','+','square','aria-label="Zoom in"')+btn('out','−','square','aria-label="Zoom out"')+square('home','target','Reset camera'):'';
 $('camMenu').hidden=true;
 $('origin').textContent=mission.demo?'Simulation · Demo':mission.kind;
 $('activeName').textContent=mode===2?station.name:veh.name;
 $('modeText').textContent=[veh.geo?'Earth-centered · ECI trajectory':'ECI · No Earth rotation','Body axes · MRP',veh.geo?'Ground track · ECEF':'Ground track unavailable'][mode]||'';
 $('sceneScale').textContent=['Spacecraft not to scale',customShape?'Custom OBJ':'Representative body','3° grid'][mode]||'';
 $('sceneKey').innerHTML=mode===0?mission.vehicles.slice(0,3).map((v,i)=>badge(colorOf(i),v.name.slice(0,15))).join(''):
 mode===1?badge('#ff8f94','X')+badge('#86dfa7','Y')+badge('#67c4ff','Z')+badge(amber,'Nadir'):
 badge(ac,'Past track')+badge('#88c3ff','Future track')+badge(amber,'Mask');
 $('sceneFlag').hidden=!assume||(veh.hasGeo&&veh.hasSun);$('sceneFlag').textContent='Approximate model';
 const modelled=[veh.modelRot&&'GMST rotation',veh.modelSun&&'analytic Sun'].filter(Boolean);
 if(modelled.length){$('sceneFlag').hidden=false;$('sceneFlag').textContent='Computed · '+modelled.join(' + ');$('sceneFlag').title=envNote(veh)}else $('sceneFlag').removeAttribute('title');
 space.style.touchAction=mode===2?'auto':'none';space.style.cursor=mode===2?'crosshair':'grab'
}
function setMode(m){
 stop();$('metrics').scrollTop=0;$('middle').scrollTop=0;
 mode=m;$('scene').hidden=mode===3;$('lab').hidden=mode!==3;
 $('nav').innerHTML=titles.map((t,i)=>btn('tab:'+i,icon(['orbit','cube','map','lab'][i])+t,i===m?'on':'','aria-pressed="'+(i===m)+'"')).join('');
 tree();cameraTools();if(mode===3)lab();update()
}
const errName=()=>veh.hasTrack?'Tracking error':veh.hasAtt&&veh.hasPos?'+Z to nadir angle':'Attitude angle';
const envButton=()=>btn('settings',icon('tune')+'Environment and thresholds','full');
function eventButtons(arr,prefix){
 if(!arr.length)return '<p class="note">No events in this interval.</p>';
 return '<div class="scroll">'+arr.slice(0,100).map((a,i)=>btn('go:'+a.time,'<span>'+prefix+' '+(i+1)+'<small class="eventtime">'+tm(a.from)+' – '+tm(a.to)+'</small></span><em>'+fmt(a.val,1)+'°</em>','item'+(a.from<=now().t&&now().t<=a.to?' on':''))).join('')+'</div>'
}
const lightName=s=>s.shade==null?'No data':['Sunlight','Penumbra','Umbra'][s.shade];
function plotBlock(k,title,limit,u,precision=2){
 let s=now();if(!ok(s[k]))return '';
 const warn=k==='err'&&s[k]>=threshold;
 return block(title,'<div class="level"><span class="num '+(warn?'warm':'aqua')+'">'+fmt(s[k],precision)+'<small> '+u+'</small></span><span class="small">'+(ok(limit)?(k==='el'?'Mask ':'Threshold ')+fmt(limit,1)+'°':'')+'</span></div><canvas class="subchart" aria-label="'+title+'" id="profile" data-field="'+k+'"></canvas><div class="chartfoot"><span>'+tm(veh.start)+'</span><span>'+tm(veh.end)+'</span></div>')
}
function metrics(){
 const s=now(),has=veh.hasPos,orient=ok(s.err);
 const profile=orient&&(veh.hasTrack||!has)?plotBlock('err',errName(),threshold,'°'):has?plotBlock('h','Altitude history',null,'km'):plotBlock('rpm','Peak wheel speed',null,'rpm',0);
 if(mode===0){
   $('metrics').innerHTML=(has?block('Orbital state',boxes([['Altitude',fmt(s.h,1),'km'],['Speed',fmt(s.speed,3),'km/s'],['Inclination',fmt(s.inc,2),'°'],['Eccentricity',fmt(s.e,5),'']]),'№ '+s.id):block('Telemetry','<p class="note">Orbital data missing.</p>'))+
   profile+(veh.geo?block('Ground track','<canvas id="tinyMap" aria-label="Ground track preview"></canvas><div class="lineinfo"><span>'+esc(station.name)+'</span><b>'+fmt(s.el,1)+'° · '+(s.el>=mask?'In view':'Below elevation mask')+'</b></div>',btn('tab:2',icon('map'),'square','aria-label="Open ground network"')):
   block('Ground model','<p class="note">'+(has?'No rotation matrix for ground track. For dashboard runs, call environment(epoch_utc) in the script and run again, or enable the approximate model.':'Position records required for ground track.')+'</p>'))+
   block('Environment',pair('Illumination',lightName(s))+envButton(),assume?'Approximate':'')
 }else if(mode===1){
   const wheels=s.wheels?.map((n,i)=>{let max=veh.limits?.[i];return pair('RW '+(i+1),fmt(n,0)+' rpm'+(ok(s.torque?.[i])?' · '+fmt(s.torque[i],3)+' Nm':''))+(max>0?'<div class="meter"><i style="width:'+Math.min(100,Math.abs(n)*100/max)+'%;background:'+(Math.abs(n)>=max?amber:ac)+'"></i></div>':'')}).join('');
   const q=s.axes?qAxes(s.axes):null;
   $('metrics').innerHTML=profile+block('Body state',
   (q?'<div class="muted">Quaternion · w, x, y, z</div><div class="metricrow">'+q.map(x=>'<span class="bound">'+fmt(x,3)+'</span>').join('')+'</div>':'')+
   pair('+Z / nadir',fmt(s.bore,2)+'°')+pair('MRP norm',s.s?fmt(len(s.s),4):'—')+
   (s.rate?pair('Angular rate',fmt(len(s.rate),4)+' °/s'):'')+(s.rateErr?pair('Rate error',fmt(len(s.rateErr),4)+' °/s'):'')+
   btn('shape',icon('cube')+(customShape?'Change model':'Load OBJ model'),'full'))+
   block('Reaction wheels',wheels||'<p class="note">No reaction-wheel data in this record.</p>',s.wheels?.length||'')+
   block('Threshold events',eventButtons(alarms,'Deviation')+'<div style="height:6px"></div>'+envButton(),alarms.length)
 }else if(mode===2){
   const stPick='<label class="field">Ground station<select id="stPick">'+opts(stations.map((a,i)=>[i,a.name]),stations.indexOf(station))+'</select></label>';
   $('metrics').innerHTML=block('Ground network',stPick+'<div class="spacer"></div>'+envButton())+
   (veh.geo?plotBlock('el','Elevation angle',mask,'°')+
   block('Access',eventButtons(passes,'Pass'),passes.length+' passes')+
   block('Satellite coverage',pair('Global area',fmt(covCache.area,1)+' %')+pair('Revisited area',fmt(covCache.repeat,1)+' %')+
   pair('Longest internal gap',covCache.maxGap?fmt(covCache.maxGap/60,1)+' min':'—')+
   pair('Slant range',fmt(s.range,1)+' km')+
   '<p class="note">3° cells · '+mask+'° mask. Select a map cell.</p>'):
   block('Data requirements','<p>'+(has?'Earth rotation is not recorded. For dashboard runs, call environment(epoch_utc) in the script and run again, or set the initial angle in the environment model.':'Position records required for ground track.')+'</p>'))
 }else{labSide();return}
 if($('profile')){
   let k=$('profile').dataset.field,selected=k==='err'&&veh.tracking?veh.tracking:veh.rows;
   tsChart('profile',selected,[k],k==='err'?threshold:k==='el'?mask:null)
 }
}
function update(){
 if(!veh)return;
 $('scrub').value=now().t;$('current').textContent='T+ '+timeText(now().t);$('end').textContent='/ '+timeText(veh.end);
 let n=events.findLastIndex(e=>e.t<=now().t);
 document.querySelectorAll('.phase').forEach(e=>e.classList.toggle('on',+e.dataset.ev===n));
 metrics();scene();timeline();if(mode===3)labDraw()
}
function stop(){playing=false;cancelAnimationFrame(raf);$('play').innerHTML=icon('play');$('play').setAttribute('aria-label','Play')}
function seek(n){stop();idx=clamp(n,0,veh.rows.length-1);update()}
function seekTime(t){seek(nearest(veh.rows,t))}
function play(){
 if(playing){stop();scene();return}
 if(idx===veh.rows.length-1)idx=0;
 playing=true;pTime=now().t;pLast=performance.now();$('play').innerHTML=icon('pause');$('play').setAttribute('aria-label','Pause');
 function step(t){
   if(!playing)return;
   pTime+=clamp((t-pLast)/1000,0,.45)*parseInt($('speed').value);pLast=t;
   if(pTime>=veh.end){seek(veh.rows.length-1);return}
   let n=nearest(veh.rows,pTime);
   if(n!==idx){idx=n;update()}
   raf=requestAnimationFrame(step)
 }
 raf=requestAnimationFrame(step)
}
