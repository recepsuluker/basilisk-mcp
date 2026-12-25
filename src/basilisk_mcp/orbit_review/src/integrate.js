// Extend the existing Basilisk viewer while preserving its file readers and analyses.
titles.push('Link','Telemetry');
icons.link='M3 8H21L17 4 M21 16H3L7 20';
icons.pulse='M2 12H7L10 4L14 20L17 12H22';
const originalStart=start,originalSetMission=setMission,originalSelect=selectVehicle,originalRecalc=recalculate,
 originalMetrics=metrics,originalUpdate=update,originalScene=scene,originalOrbit=screenOrbit,originalWorld=world,
 originalAction=action,originalSummary=summary,originalFullData=fullData,originalAI=aiModal,originalAnswer=chartAnswer;
setMission=function(m){
 watch=new Set();opBank=new Map();ops=null;fleetMemo=null;altFilter=50000;geoFrame='fixed';
 prepareTrack(m,0);originalSetMission(m);
 if(m.catalog){seekTime(7200);cam3.z=Math.max(.24,cam3.z);setMode(0)}
};
selectVehicle=function(n,t){
 ensure(Number.isInteger(n)&&mission.vehicles[n],'Spacecraft not found.');
 if((mission.shell||mission.catalog)&&veh&&veh!==mission.vehicles[n]){
 delete veh.rows;if(ops){delete ops.rows;delete ops.alerts;for(const j of ops.jobs)j.points=[]}
 }
 prepareTrack(mission,n);vi=n;getOps();fleetMemo=null;originalSelect(n,t)
};
recalculate=function(){fleetMemo=null;originalRecalc();runLink()};
tree=function(){
 const shortcuts=[...new Set([vi,...watch,...mission.vehicles.slice(0,3).map((v,i)=>i)])].slice(0,6);
 $('tree').innerHTML=block('Mission', '<div class="identity">'+icon('layers')+'<div class="clip">'+esc(mission.name)+'<span>'+esc(mission.kind)+'</span></div></div>')+
 block('Satellite fleet','<div class="fleetTools">'+btn('fleet:manage',icon('layers')+'Fleet management','full')+btn(mission.shell?'fleet:add':'fleet:config','+','square','title="New spacecraft"')+'</div><div class="level fleetBadges"><span>'+watch.size+' watched</span><span class="aqua" id="visibleCount"></span></div><div class="scroll shortcuts">'+shortcuts.map(i=>'<div class="row">'+item('sc:'+i,mission.vehicles[i].name,i===vi,'sat')+btn('watch:'+i,watch.has(i)?'★':'☆','star '+(watch.has(i)?'warm':''),'aria-label="Toggle watch"')+'</div>').join('')+'</div><div class="group">'+icon('station')+' Ground stations</div><div class="scroll stationsList">'+stations.map((s,i)=>item('st:'+i,s.name,s===station)).join('')+'</div>'+item('addStation','Add station',false,'plus'),mission.vehicles.length+' spacecraft')+
 block('Mission timeline','<div class="scroll" id="phases">'+events.slice(0,400).map((e,i)=>btn('go:'+e.t,'<i></i><span>'+esc(e.label)+'<small>'+timeText(e.t)+'</small></span>','phase','data-ev="'+i+'"')).join('')+'</div>'+btn('events','All events','flat'),events.length)
};
setMode=function(m){
 stop();mode=m;$('metrics').scrollTop=0;$('middle').scrollTop=0;
 $('scene').hidden=m>=3;$('lab').hidden=m!==3;$('operations').hidden=m<4;
 $('nav').innerHTML=titles.map((t,i)=>btn('tab:'+i,icon(['orbit','cube','map','lab','link','pulse'][i])+t,m===i?'on':'','aria-pressed="'+(m===i)+'"')).join('');
 tree();cameraTools();if(m===3)lab();update()
};
const utcText=epoch=>new Date(epoch+now().t*1000).toISOString().replace('T',' ').slice(0,19);
metrics=function(){
 if(mode===4)return operationsView();if(mode===5)return telemetryView();
 originalMetrics();
 if(mode===0){
 const a=opNow();$('metrics').lastElementChild.outerHTML=block('Link · Simulation','<div class="level"><b class="aqua">↓ '+fmt(a.down,1)+' Mb/s</b><b style="color:#a7bdff">↑ '+fmt(a.up,1)+' Mb/s</b></div><div class="spacer"></div>'+envButton(),veh.geo?fleetState().visible.length+' in view':'')
 }
 if(mission.catalog&&mode===0)$('metrics').insertAdjacentHTML('beforeend',block('Catalog record',pair('NORAD',esc(veh.norad))+pair('Element epoch',new Date(veh.elementEpoch).toISOString().slice(0,16).replace('T',' '))+
 '<p class="note">SGP4 · TEME · Predicted orbit. '+(mission.historical?'Archived example.':Math.abs(mission.epoch+now().t*1000-veh.elementEpoch)>7*864e5?'Elements are over 7 days old.':'')+'</p>'))
 if(mission.env&&mode===0)$('metrics').insertAdjacentHTML('beforeend',block('Environment',pair('Epoch · T+0',esc(mission.env.epoch_utc))+pair('UTC',utcText(mission.env.epoch))+pair('Illumination',lightName(now()))+(envNote(veh)?'<p class="note">'+envNote(veh)+'</p>':''),envNote(veh)?'Computed':''))
};
update=function(){
 originalUpdate();
 if($('visibleCount'))$('visibleCount').textContent=veh.geo?fleetState().visible.length+' in view':'No ground model';
 if(mode<3){
  if(!$('viewBtn'))$('camTools').insertAdjacentHTML('afterbegin',square('view:open','eye','View and quick targets').replace('<button ','<button id="viewBtn" '));
  if(mission.shell)$('sceneKey').innerHTML=badge(ac,mission.vehicles.length+' spacecraft')+badge('#9eb7ff',mission.shell.planes+' planes')+badge(amber,fleetState().visible.length+' in view');
  $('origin').textContent=mission.catalog?(mission.historical?'ARCHIVED CATALOG · SGP4':'CATALOG · SGP4'):mission.shell?'ATLAS · SIMULATION':mission.demo?'SIMULATION · DEMO':mission.kind;
  if(mission.catalog){$('modeText').textContent='TEME · '+utcText(mission.epoch)+' UTC';if(!mission.historical&&!$('liveBtn'))$('camTools').insertAdjacentHTML('afterbegin',btn('catalog:live','Now','liveBtn','id="liveBtn"'))}
  if(mission.env&&mode!==1&&veh.geo)$('modeText').textContent=(mode?'Ground track · ECEF · ':'Earth-centered · ECI · ')+utcText(mission.env.epoch)+' UTC';
  if(mode===2)$('sceneScale').textContent='Shift + click · Add station'
 }
};
scene=function(){
 if(mode>=3)return;
 const geo=veh.geo;
 if(mode===0&&geoFrame==='inertial')veh.geo=false;
 try{originalScene();if(mode===0)drawFleetOverlay(now())}finally{veh.geo=geo}
};
screenOrbit=function(s){
 if(!mission.shell&&!mission.catalog)return originalOrbit(s);
 const all=mission.vehicles,rows=veh.rows;mission.vehicles=[veh];
 if(mission.catalog){const half=Math.PI*Math.sqrt((s.a>0?s.a:len(s.r))**3/mission.mu);veh.rows=rows.filter(a=>Math.abs(a.t-s.t)<=half)}
 try{originalOrbit(s)}finally{mission.vehicles=all;veh.rows=rows}
};
world=function(g,w,h,s,mini){
 originalWorld(g,w,h,s,mini);if(!mini)fleetWorldOverlay(g,w,h)
};
summary=function(){return {...originalSummary(),...numericalLink()}};
fullData=function(){return {...originalFullData(),link_simulation:ops.config,sensor_source:ops.external?'CSV':mission.demo?'synthetic':'not recorded'}};
chartAnswer=function(t){
 if(t==='link'){$('aiOut').textContent='Transfer simulation. '+mission.vehicles.length+' spacecraft, '+(veh.geo?fleetState().visible.length+' spacecraft in station view. ':'ground model missing. ')+volume(opNow().downTotal)+' downloaded, '+volume(opNow().upTotal)+' uploaded. Buffer '+volume(opNow().buffer)+'.';return}
 if(t==='health'){const a=ops.alerts[0];$('aiOut').innerHTML=a?'Recording contains '+ops.alerts.length+' threshold or data events. First event: '+esc(a.label)+' · '+esc(a.value)+' '+btn('go:'+a.t,'T+ '+timeText(a.t)):'No events at these thresholds.';return}
 originalAnswer(t)
};
aiModal=function(){
 originalAI();$('aiOut').insertAdjacentHTML('beforebegin','<div class="toolrow">'+btn('query:link','Data transfer')+btn('query:health','Telemetry events')+'</div>');
 $('modalContent').insertAdjacentHTML('beforeend','<hr><h3>Connection test</h3><p>API testing sends synthetic numbers only. Model access is checked using a verification code.</p><div class="toolrow">'+btn('account:status','Check connection status')+btn('account:copy','Chat test')+'</div><div id="accountStatus"></div>')
};
let accountCheck=null;
async function accountAction(k){
 const el=$('accountStatus');if(!el)return;
 if(k==='copy'){
 const code='OR-'+Array.from(crypto.getRandomValues(new Uint8Array(4)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
 accountCheck=code+'|144|60';
 el.innerHTML='<p>Send this text to your own chat. Paste the reply below.</p><textarea id="challenge" readonly>Synthetic test. 12 planes with 12 satellites each. How many MB are downloaded in 60 seconds at 8 Mbit/s net? 1 MB = 8 Mbit. Reply only with '+code+'|satellite_count|MB, replacing the two placeholders with numbers. Omit units.</textarea><input id="challengeReply" placeholder="Chat reply"><div class="toolrow">'+btn('account:check','Verify reply')+'</div><p id="challengeResult"></p>';return
 }
 if(k==='check'){$('challengeResult').textContent=$('challengeReply').value.trim().replaceAll(' ','')===accountCheck?'Code and calculation matched. This is a text-exchange test.':'Code or calculation does not match.';return}
 ensure(bridge,'Use the local launcher for API tests. Model access requires an API key.');
 if(k==='status'){
 const z=await(await api('providers')).json();
 el.innerHTML=['openai','claude'].map(p=>pair(esc(z[p].model),z[p].ready?btn('account:prepare'+p,'Prepare test'):'Key or model not configured')).join('')+
 '<p class="note">Local MCP '+(z.mcp?'is active. You can share the numerical summary with this client.':'is not active in this session.')+'</p>'+
 (z.mcp?btn('account:publish','Share snapshot via MCP')+btn('account:forget','Clear shared snapshot'):'')+'<div id="accountProbe"></div>';return
 }
 if(k==='publish'||k==='forget'){await api(k,k==='publish'?{evidence:summary()}:{});$('accountProbe').textContent=k==='publish'?'Snapshot shared with this MCP session.':'Snapshot cleared.';return}
 const provider=k.endsWith('openai')?'openai':'claude',p=$('accountProbe');
 if(k.startsWith('prepare')){
 const z=await(await api('providers')).json();accountCheck=z[provider].model;
 p.innerHTML='<p>Only a synthetic 72-spacecraft test and random code will be sent to '+esc(accountCheck)+'. API charges may apply.</p>'+btn('account:probe'+provider,'Send test','primary');return
 }
 p.textContent='Waiting for service…';
 try{const z=await(await api('probe',{provider,confirm:accountCheck})).json();p.textContent=z.verified?'Model code verified · '+z.model:'Verification unsuccessful.'}catch(e){p.textContent=e.message}
}
action=async function(str){
 const [k,v]=str.split(':'),n=+v;
 if(k==='fleet')return fleetAction(v);
 if(k==='catalog')return catalogAction(v);
 if(k==='op')return operationAction(v);
 if(k==='account')return accountAction(v);
 if(k==='preset'){const a=[[6,8,1],[12,12,5],[36,20,5],[72,22,1]][n];['planes','slots','phase'].forEach((k,i)=>$(k).value=a[i]);$('planes').oninput();return}
 if(k==='watch'){if(watch.has(n))watch.delete(n);else watch.add(n);if($('rosterScroll'))rosterRows();tree();update();return}
 if(k==='pick'||k==='follow')return pickSat(n,k==='follow');
 if(['receive','return','removeJob'].includes(k))return jobAction(k,n);
 if(k==='view'){
 if(v==='open')viewForm();
 if(v==='apply'){geoFrame=$('reference').value;altFilter=getNum('maxAlt');close();setMode(0)}
 if(v==='follow'){close();cameraPick(1)}
 if(v==='inspect'){close();setMode(1)}return
 }
 if(k==='st'){station=stations[n];recalculate();setMode(mode===4?4:2);return}
 if(k==='snapshot'&&mode>3){const canvas=$(mode===4?'rates':'healthPlot');canvas.toBlob(b=>download('OrbitReview-Graph.png',b));return}
 return originalAction(str)
};
start=async function(){
 await originalStart();
 for(const id of ['gpFile','scenarioFile','uplinkFile','healthFile'])$(id).onchange=safe(async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 ensure(f.size<=(id==='scenarioFile'?128000:8e6),'File too large.');
 if(id==='uplinkFile')return queueFile('up',f.name,f);
 if(id==='scenarioFile')return restoreScenario(JSON.parse(await f.text()));
 if(id==='gpFile'){const m=loadGP(await f.text(),f.name);m.original=JSON.parse(f.name.endsWith('.json')?await f.text():'null');close();setMission(m);return}
 const target=ops,dat=parseHealth(await f.text());ensure(target===ops&&veh.rows.some(s=>healthAt(dat,s.t)),'CSV does not overlap the selected spacecraft timestamps.');ops.external=dat;runLink();setMode(5)
 });
 const down=space.onpointerdown;space.onpointerdown=e=>{
 if(mode===2&&e.shiftKey){stationFromMap(e.offsetX,e.offsetY);return}
 if(mode===0){const a=hotspots.map(([x,y,i])=>[Math.hypot(e.offsetX-x,e.offsetY-y),i]).sort((a,b)=>a[0]-b[0])[0];if(a&&a[0]<8&&a[1]!==vi){action('sc:'+a[1]);return}}
 down(e)
 };
 document.addEventListener('keydown',e=>{if(!$('modal').open&&!e.target.matches('input,select,textarea')&&['5','6'].includes(e.key))setMode(+e.key-1)});
 new ResizeObserver(()=>{if(mode===4)operationsView();if(mode===5)telemetryView()}).observe($('middle'));
}


prepare().then(start).catch(e=>{console.error(e);notify(e.message)});
