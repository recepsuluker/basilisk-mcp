function info(){
 modal('Orbit Review · Preview', '<h3>Playback and navigation</h3><p>Press 1–6 to switch workspaces, Space to play, and arrow keys to select samples. Drag to rotate Earth or the spacecraft and scroll to zoom. On small screens, the mission tree is below. Select a ground-map cell to inspect coverage duration.</p><h3>Data source</h3><p>ATLAS is a synthetic Walker Delta fleet. Add spacecraft and catalogs through Fleet management. Link operations are virtual file transfers. Import telemetry from CSV. The Sun direction and Earth rotation rate are fixed in the demo. Wheel and attitude deviations are synthetic. Import real runs separately. Startup sends no data externally.</p><h3>Accuracy limits</h3><p>Uses a single Earth-centered model, spherical radius, geocentric latitude, sea level and sampled times. Keplerian elements are instantaneous two-body estimates. Spacecraft graphics are not to scale. Shadow classes are calculated from apparent angular disks. Enable an optional approximate model if Earth rotation or Sun data is missing. If a dashboard run states its UTC epoch, missing Earth rotation is computed from GMST and missing Sun direction from a low-precision analytic model.</p><p>Attitude tracking uses σ_BR; body attitude uses σ_BN. If tracking data is missing, the +Z-to-nadir angle is shown. Threshold crossings are not proof of faults. Coverage is geometric and excludes terrain, RF budgets and antenna patterns.</p><p>Keyboard and file guides are included. There is no official affiliation with Vizard, STK, NASA or universities.</p><details><summary>Data and licenses</summary><pre>'+esc($('notice').textContent)+'</pre></details>')
}
function settings(add=false){
 modal(add?'New station':'Environment and thresholds',
 (add?'<div class="field">Name<input id="siteName" maxlength="28" value="New station"></div><div class="spacer"></div><div class="inputs">'+numField('latNew','Latitude °',39.93,-90,90)+numField('lonNew','Longitude °',32.86,-180,180)+'</div><hr>':'')+
 '<div class="inputs">'+numField('mask','Minimum elevation °',mask,0,89)+numField('threshold',errName()+' threshold °',threshold,.01,180)+'</div>'+
 (veh.hasPos&&(!veh.hasGeo||!veh.hasSun)?'<hr>'+check('assume','Use approximate environment model for missing data',assume)+'<div class="inputs">'+numField('angle','T+0 Greenwich angle °',angle,-360,360)+'</div><p class="note">If Earth rotation is missing, a fixed 7.292115 × 10⁻⁵ rad/s is used. If Sun data is missing, the ECI direction is −56° / +11°. These assumptions do not provide absolute pass predictions.</p>':'')+
 (envNote(veh)?'<hr><p class="note">T+0 = '+esc(mission.env.epoch_utc)+'. '+envNote(veh)+'</p>':'')+
 '<hr>'+btn(add?'commitStation':'commitSettings',add?'Add and review':'Apply','primary'))
}
function chooseRun(b=false){
 const header=b?'Comparison recording B':'Open simulation recording';
 const history=localRuns.length?'<hr><h3>Local Basilisk history</h3><p class="note">Source folders are read-only. Selected files are transferred only to the local browser.</p><div class="spacer"></div><div class="pick">'+localRuns.map((v,i)=>btn((b?'histB:':'histA:')+i,icon('file')+'<span>'+esc(v.id)+'<small class="eventtime">'+esc(v.types.join(' · '))+'</small></span><small>'+fmt(v.bytes/1048576,1)+' MiB</small>','choose')).join('')+'</div>':
 '<p class="note">Use Start.cmd for one-click history access. In the standalone version, select your files here.</p>';
 modal(header,'<div class="toolrow">'+btn(b?'fileB':'fileA',icon('folder')+'Select files','primary')+(typeof showDirectoryPicker==='function'?btn(b?'dirB':'dirA','Run folder'):'')+btn(b?'sampleB':'sampleA',b?'Demo B':'Demo flight')+(bridge?btn(b?'refreshB':'refreshA',icon('refresh')+'Refresh'):'')+'</div><p>Select <code>vizard.bin</code>, <code>results.npz</code>, <code>summary.json</code> and <code>spec.json</code> from a single run. Dashboard <code>events.jsonl</code> and <code>params.json</code> are also supported.</p><p class="note">BIN or NPZ can be opened alone. Source units are m, m/s and seconds; BIN timestamps are ns. Select Earth-centered recordings only. Unrecorded fields remain blank. Maximum 128 MiB.</p>'+history)
}
async function api(action,data={}){
 ensure(bridge,'Local launcher required.');
 const r=await fetch('/review',{method:'POST',headers:{'Content-Type':'application/json','X-Review':bridge},body:JSON.stringify({action,...data})});
 if(!r.ok)throw Error((await r.json()).error||'Unable to reach local service.');return r
}
async function refreshHistory(){localRuns=(await (await api('list')).json()).runs}
async function loadLocal(i,b=false){
 const item=localRuns[i];ensure(item,'Recording not found.');
 const files=[];
 for(let name of item.files){
   const r=await api('file',{run:item.id,name});files.push(new File([await r.blob()],name))
 }
 await importFiles(files,b,item.id);
}
async function importFiles(files,b,label){
 if(!files.length)return;
 const m=await missionFrom(files,label);close();
 if(b){compareSet=m;bIndex=0;labMode=0;setMode(3)}else setMission(m)
}
function eventList(){
 const list=events.slice(0,600);
 modal('Mission sequence · '+events.length,'<p class="note">Chronological events for the active spacecraft and station. Select a row to jump to the nearest sample.</p><div class="spacer"></div><div class="pick">'+list.map((e,i)=>btn('go:'+e.t,'<small>'+String(i+1).padStart(2,'0')+'</small><span>'+esc(e.label)+'</span><small>'+timeText(e.t)+'</small>','choose')).join('')+'</div>')
}
function layersMenu(){
 const menu=$('camMenu');menu.hidden=!menu.hidden;if(menu.hidden)return;
 menu.innerHTML=(mode===0?[['fleet','Other satellites'],['path','Orbit paths'],['model','Spacecraft model'],['labels','Labels'],['station','Ground station'],['footprint','Geometric coverage']]:mode===1?[['axes','Body axes']]:[['heat','Coverage duration'],['footprint','Visibility boundary']]).map(([id,name])=>check('layer_'+id,name,id==='axes'?camG.detail:layers[id])).join('')+(mode===1&&customShape?btn('clearShape','Restore default model','full'):'')
}
function zoom(f){let cam=mode===1?camG:cam3;cam.z=clamp(cam.z*f,.01,3);scene()}
function cameraPick(n){
 home3();
 if(n===1){cam3.follow=true;cam3.lon=-.24;cam3.lat=.08}
 if(n===2){cam3.lon=0;cam3.lat=PI/2-.001}
 if(n===3){cam3.lon=0;cam3.lat=0}
 scene()
}
function pickCell(x,y){
 if(!mapRect||!veh.geo)return;
 const [x0,y0,w,h]=mapRect;let j=Math.floor((x-x0)*120/w),k=Math.floor((y-y0)*60/h);
 if(j<0||k<0||j>=120||k>=60)return;
 const q=k*120+j;
 modal('Coverage cell',pair('Center · latitude, longitude',fmt(88.5-3*k,1)+'°, '+fmt(-178.5+3*j,1)+'°')+pair('Total visibility',fmt(covCache.g[q]/60,2)+' min')+pair('Pass count',covCache.visits[q])+pair('Longest gap between passes',covCache.visits[q]>1?fmt(covCache.gap[q]/60,2)+' min':'—')+'<p class="note">At the center of the 3° × 3° cell, an elevation mask of '+mask+'° was applied. Results cover the recording interval only. Time before the first and after the last pass is excluded from the gap calculation. Sampling stride: '+covCache.stride+' frames.</p>')
}
function chartAnswer(topic){
 const a=summary(),s=now();let text,go=null;
 if(topic==='peak'){
   text=ok(a.peak_deg)?errName()+' peaks at T+ '+timeText(a.peak_s)+' at '+fmt(a.peak_deg,3)+'°. '+fmt(threshold,2)+'° threshold met in '+alarms.length+' intervals. '+(veh.hasTrack?'Source: attitude tracking relative to the reference.':'This is the angle between +Z and nadir. Mission reference was not recorded.'):'Tracking error or nadir angle cannot be derived from this recording.';go=a.peak_s
 }else if(topic==='station'){
   const p=passes.find(x=>x.to>=s.t);
   text=!veh.geo?'Ground network requires position and Earth rotation.':station.name+' elevation at the selected sample: '+fmt(s.el)+'°. '+(p?'Current or next window T+ '+tm(p.from)+' – '+tm(p.to)+'. Peak '+fmt(p.val)+'°.':'No remaining visible pass.')+' Geometric access does not establish RF quality.';go=p?.time
 }else if(topic==='shadow'){
   let p=umbra.find(x=>x.to>=s.t);text=veh.sun?'This interval contains '+umbra.length+' umbra intervals. '+(p?'Current or next interval '+tm(p.from)+' – '+tm(p.to)+'.':'No remaining umbra intervals.'):'No valid Sun vector found.';go=p?.from
 }else if(topic==='wheel'){
   const p=findPeak(veh.rows,'rpm');text=p?'Peak absolute wheel speed in displayed samples: '+fmt(p.rpm,1)+' rpm, T+ '+timeText(p.t)+'. Assessing saturation requires wheel limits.':'No wheel speed channel.';go=p?.t
 }else if(topic==='diff'){
   text=a.comparison?'RMS difference at shared times: '+fmt(a.comparison.rms,3)+' '+metricsList[metric][1]+'. Maximum absolute difference: '+fmt(a.comparison.max,3)+' '+metricsList[metric][1]+'.':'Select recording B and a shared metric in Analysis.';go=a.comparison?.peak_s
 }else text='T+ '+timeText(s.t)+' · '+veh.name+'\n'+[ok(s.h)?'Altitude '+fmt(s.h)+' km':'',ok(s.speed)?'Speed '+fmt(s.speed,3)+' km/s':'',ok(s.err)?errName()+' '+fmt(s.err,2)+'°':'',veh.sun?lightName(s):'',veh.geo?'Elevation '+fmt(s.el)+'°':''].filter(Boolean).join(' · ')+'.';
 if(assume&&(!veh.hasGeo||!veh.hasSun))text+='\nApproximate model enabled for missing environment data.';
 if(envNote(veh))text+='\n'+envNote(veh);
 $('aiOut').innerHTML=esc(text)+(ok(go)?'<div class="spacer"></div>'+btn('go:'+go,'T+ '+timeText(go)+' · Go to time'):'')
}
let aiPlatform='openai',reviewed=null;
function aiModal(){
 reviewed=null;
 modal('Mission assistant','<h3>Local analysis</h3><p class="note">Built-in questions are calculated directly from the selected recording. No data is sent to AI services.</p><div class="aiq">'+[['peak','Peak deviation'],['station','Next pass'],['shadow','Eclipses'],['wheel','Wheel speeds'],['diff','A/B difference']].map(([k,s])=>btn('query:'+k,s)).join('')+'</div><div id="aiOut"></div><hr><h3>Review with ChatGPT or Claude</h3><p class="note">Copy the numerical summary with your question to your own account. Direct API use requires the local launcher and separate API access.</p><div class="spacer"></div><textarea id="question" maxlength="1200" aria-label="Analysis question">Compare the selected state and the largest deviation. Distinguish potential explanations from verified observations.</textarea><div class="toolrow"><select aria-label="Provider" id="provider">'+opts([['openai','OpenAI'],['claude','Anthropic · Claude']],aiPlatform)+'</select>'+btn('copy','Copy summary','primary')+btn('apiPreview','API preview')+'</div><div id="consent"></div><details><summary>Numerical summary to share</summary><pre>'+esc(JSON.stringify(summary(),null,2))+'</pre></details>');
 chartAnswer('summary')
}
async function aiAction(act){
 const q=$('question').value.trim(),p=$('provider').value;aiPlatform=p;
 const prompt=q+'\n\n'+JSON.stringify(summary(),null,2);
 if(act==='copy'){
   try{await navigator.clipboard.writeText(prompt);$('consent').textContent='Copied. Paste into your chosen chat.'}
   catch{ $('consent').innerHTML='<textarea id="backupText" readonly></textarea>';$('backupText').value=prompt;$('backupText').select() }
   return
 }
 if(act==='apiPreview'){
   if(!bridge){$('consent').innerHTML='<p>Use Start.cmd or the local launcher for API access. Copying works in this standalone file.</p>';return}
   const original=$('question');
   ensure(q,'Enter a question.');
   const settings=await(await api('providers')).json();
   if(original!==$('question')||q!==original.value.trim()||p!==$('provider').value)return;
   reviewed=settings[p].ready?{p,prompt,model:settings[p].model}:null;
   $('consent').innerHTML=settings[p].ready?'<div class="warnline">'+esc(settings[p].model)+' will receive only the question and numerical summary below. API charges may apply.</div><pre>'+esc(prompt)+'</pre>'+btn('ask','Send this data','primary'):'<p>Configure both '+(p==='openai'?'OPENAI_API_KEY and ORBIT_OPENAI_MODEL':'ANTHROPIC_API_KEY and ORBIT_CLAUDE_MODEL')+' in the local environment. Do not enter your key in this window.</p>';
   return
 }
 ensure(reviewed&&p===reviewed.p&&prompt===reviewed.prompt,'Preview the data again before sending.');
 const confirm=reviewed.model;reviewed=null;
 const box=$('consent');box.textContent='Waiting for response…';
 try{const r=await(await api('ask',{provider:p,question:q,evidence:summary(),confirm})).json();box.className='answer';box.textContent=r.text}
 catch(err){box.textContent=err.message}
}
function toggleLayer(k,on){
 if(k==='axes')camG.detail=on;else layers[k]=on;scene()
}
async function action(str){
 const [a,param]=str.split(':'),v=+param;
 switch(a){
 case 'tab':setMode(v);break;
 case 'play':play();break;
 case 'restart':seek(0);break;
 case 'prev':seek(idx-1);break;
 case 'next':seek(idx+1);break;
 case 'close':close();break;
 case 'info':info();break;
 case 'params':stop();parameters();break;
 case 'report':stop();briefing();break;
 case 'saveReport':saveReport();break;
 case 'csv':csv();break;
 case 'raw':rawCsv(v);break;
 case 'json':download('orbit-parameters.json',fullData());break;
 case 'events':eventList();break;
 case 'pin':pins.push({t:now().t,label:'Marker '+(pins.length+1)});recalculate();tree();update();notify('T+ '+timeText(now().t)+' marked.');break;
 case 'go':close();seekTime(v);if(mode===1){homeG();scene()}break;
 case 'sc':stop();selectVehicle(v,now().t);setMode(mode);break;
 case 'st':station=stations[v];recalculate();setMode(2);break;
 case 'settings':settings();break;
 case 'addStation':settings(true);break;
 case 'commitStation':case 'commitSettings':{
   let ma=getNum('mask'),th=getNum('threshold'),ang=$('angle')?getNum('angle'):angle;
   if(a==='commitStation'){let name=$('siteName').value.trim();ensure(name,'Enter a station name.');station={name,lon:getNum('lonNew'),lat:getNum('latNew')};stations.push(station)}
   mask=ma;threshold=th;angle=ang;if($('assume'))assume=$('assume').checked;
   close();recalculate();setMode(a==='commitStation'?2:mode);break}
 case 'in':zoom(1.2);break;
 case 'out':zoom(1/1.2);break;
 case 'home':if(mode===1)homeG();else home3();cameraTools();scene();break;
 case 'layers':layersMenu();break;
 case 'snapshot':{let el=mode===3?$('labplot'):space;ensure(el,'No chart available to save.');el.toBlob(blob=>download('OrbitReview-'+now().id+'.png',blob));break}
 case 'shape':$('shape').click();break;
 case 'clearShape':customShape=null;cameraTools();scene();break;
 case 'lab':labMode=v;setMode(3);break;
 case 'other':chooseRun(true);break;
 case 'sampleA':close();setMission(setupMission(demoFleet()));break;
 case 'sampleB':close();compareSet=setupMission(demoFleet(true));bIndex=0;setMode(3);break;
 case 'simulate':sigR=getNum('sigmaR');sigV=getNum('sigmaV');mcN=+$('nsamples').value;mc=null;lab();update();break;
 case 'diffCSV':download('orbit-compare.csv','t_s,A,B,B_minus_A\r\n'+toCsv(comparison.rows.map(r=>[r.t,r.A,r.B,r.delta])),'text/csv');break;
 case 'mcExport':download('orbit-monte-carlo.json',mc);break;
 case 'assistant':stop();aiModal();break;
 case 'query':chartAnswer(param);break;
 case 'copy':case 'apiPreview':case 'ask':await aiAction(a);break;
 case 'import':chooseRun();break;
 case 'dirA':case 'dirB':{
   let dir;
   try{dir=await showDirectoryPicker({mode:'read'})}catch(e){if(e.name==='AbortError')return;throw Error('Could not open folder selection. Use Select files.')}
   const files=[];
   for(const name of ['vizard.bin','results.npz','spec.json','summary.json','events.jsonl','params.json']){
     try{files.push(await (await dir.getFileHandle(name)).getFile())}catch(e){if(e.name!=='NotFoundError')throw e}
   }
   ensure(files.length,'Select a single run folder.');await importFiles(files,a==='dirB',dir.name);break
 }
 case 'fileA':case 'fileB':$('load'+a.at(-1)).click();break;
 case 'refreshA':case 'refreshB':await refreshHistory();chooseRun(a==='refreshB');break;
 case 'histA':case 'histB':await loadLocal(v,a==='histB');break;
 }
}
// The page starts on the demo fleet: never leave that on screen in place of a requested run.
function loadFailed(run,why){
 const box=document.createElement('div');box.id='loadError';box.setAttribute('role','alert');
 box.innerHTML='<h1>This run could not be opened</h1><p><b>'+esc(run)+'</b><br>'+esc(why)+'</p><p class="note">Orbit Review reads complete recordings of Earth-orbiting spacecraft.</p>'+btn('import','Open another recording','primary')+btn('demoAnyway','Show the demo fleet');
 document.body.append(box);
 box.onclick=e=>{const a=e.target.closest('[data-act]')?.dataset.act;if(a){box.remove();if(a==='demoAnyway')e.stopPropagation()}}
}
function safe(fn){return async e=>{try{await fn(e)}catch(err){console.warn(err);notify(err.message)}}}
async function start(){
 document.querySelectorAll('[data-ico]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.ico)));
 setMission(makeFleet());
 document.addEventListener('click',safe(async e=>{
   const b=e.target.closest('[data-act]');
   if(!e.target.closest('#camMenu')&&b?.dataset.act!=='layers')$('camMenu').hidden=true;
   if(b&&!b.disabled)await action(b.dataset.act)
 }));
 $('metrics').addEventListener('pointerdown',()=>{if(playing)stop()},true);
 $('scrub').oninput=e=>seekTime(+e.target.value);
 for(let key of ['A','B'])$('load'+key).onchange=safe(async e=>{const files=[...e.target.files];e.target.value='';await importFiles(files,key==='B')});
 $('shape').onchange=safe(async e=>{
   const f=e.target.files[0];e.target.value='';if(!f)return;ensure(f.size<=4*1024*1024,'OBJ maximum size is 4 MiB.');
   customShape=parseOBJ(await f.text());cameraTools();scene();notify('OBJ model loaded. Size normalized for display.')
 });
 document.oninput=e=>{if(['question','provider'].includes(e.target.id)&&$('consent')){reviewed=null;$('consent').replaceChildren()}};
 document.onchange=safe(async e=>{
   let {id,value,checked}=e.target;
   if(id.startsWith('layer_'))toggleLayer(id.slice(6),checked);
   if(id==='stPick')await action('st:'+value);
   if(id==='labA')await action('sc:'+value);
   if(id==='labB'){bIndex=+value;lab();update()}
   if(id==='compareMetric'){metric=value;lab();update()}
   if(id==='camPick')cameraPick(+value);
   if(id==='camBody'){
     if(!+value)homeG();
     else if(now().axes){let a=ll(now().axes[value-1]);camG.lon=a[0]*D;camG.lat=a[1]*D}
     scene()
   }
 });
 document.onkeydown=e=>{
   if($('modal').open||e.target.matches('input,select,textarea')||e.ctrlKey||e.altKey||e.metaKey)return;
   if(['1','2','3','4'].includes(e.key))setMode(+e.key-1);
   if(e.key===' '&&!e.target.matches('button')){e.preventDefault();play()}
   if(e.key==='ArrowLeft')seek(idx-1);if(e.key==='ArrowRight')seek(idx+1);if(e.key==='Escape')$('camMenu').hidden=true
 };
 space.onpointerdown=e=>{
   if(mode===2){pickCell(e.offsetX,e.offsetY);return}
   if(mode===0&&!mission.shell&&!mission.catalog)for(const [x,y,i] of hotspots)if(i!==vi&&Math.hypot(e.offsetX-x,e.offsetY-y)<15){action('sc:'+i);return}
   space.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]
 };
 space.onpointermove=e=>{
   if(!drag||mode>=2)return;
   let cam=mode?camG:cam3;
   cam.lon=(cam.lon-(e.clientX-drag[0])*.008)%TAU;cam.lat=clamp(cam.lat+(e.clientY-drag[1])*.008,-1.569,1.569);drag=[e.clientX,e.clientY];scene()
 };
 space.onlostpointercapture=()=>{drag=null;scene()};
 space.addEventListener('wheel',e=>{if(mode<2){e.preventDefault();zoom(e.deltaY>0?.9:1/.9)}},{passive:false});
 new ResizeObserver(()=>{scene();timeline();if(mode===3)labDraw();else if($('profile')){let k=$('profile').dataset.field;tsChart('profile',k==='err'&&veh.tracking?veh.tracking:veh.rows,[k],k==='err'?threshold:k==='el'?mask:null)}}).observe($('middle'));
 const hash=new URLSearchParams(location.hash.slice(1));
 if(location.hostname==='127.0.0.1'&&hash.has('access')){
   bridge=hash.get('access');await refreshHistory();
   const run=hash.get('run');
   if(run){
     try{const i=localRuns.findIndex(x=>x.id===run);ensure(i>=0,'No supported data for this run.');await loadLocal(i)}
     catch(e){loadFailed(run,e.message);return}
     if(hash.has('time'))seekTime(+hash.get('time'))
   }
   else if(localRuns.length)chooseRun()
 }
}
