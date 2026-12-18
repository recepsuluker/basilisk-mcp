// Independent constellation implementation. Analytic shell with lazy selected tracks.
const shellDefaults={planes:12,slots:12,phase:5,alt:550,inc:53};
let watch=new Set(),rosterSearch='',rosterFilter='all',altFilter=50000,fleetMemo=null,geoFrame='fixed',opBank=new Map(),ops=null,visibleKey=[];
function makeOrbit(alt,inc,node,arg){
 const a=RE+alt,I=inc*D;
 return {a,n:Math.sqrt(MU/a**3),X:xyz(node*D,0),Y:xyz(node*D+PI/2,I),arg:arg*D}
}
function orbitPoint(o,t){
 const u=o.arg+t*o.n;return add(mul(o.X,o.a*Math.cos(u)),mul(o.Y,o.a*Math.sin(u)))
}
function makeFleet(cfg=shellDefaults,extra=[]){
 const {planes:P,slots:S,phase:F,alt,inc}=cfg;
 ensure([P,S,F].every(Number.isInteger)&&P>0&&P<=72&&S>0&&S<=40&&P*S<=1584&&F>=0&&F<P,'1–1,584 spacecraft. Phase factor must be less than the plane count.');
 ensure(ok(alt)&&alt>=200&&alt<=2000&&ok(inc)&&inc>=0&&inc<=180&&extra.length<=32,'Invalid altitude, inclination or additional spacecraft limit.');
 const I=inc*D,u=Math.asin(clamp(Math.sin(39.3*D)/(Math.sin(I)||1),-1,1)),n=Math.sqrt(MU/(RE+alt)**3);
 const node=(35.8*D+OMEGA*860-Math.atan2(Math.sin(u)*Math.cos(I),Math.cos(u)))/D;
 const vehicles=[];
 for(let p=0;p<P;p++)for(let j=0;j<S;j++){
 const o=makeOrbit(alt,inc,node+360*p/P,u/D-n*860/D+360*(j/S+p*F/(P*S)));
 vehicles.push({name:'ATLAS-'+String(p+1).padStart(2,'0')+'-'+String(j+1).padStart(2,'0'),plane:p,orbit:o,hasPos:true,start:0,end:11520,position:t=>orbitPoint(o,t),group:'LEO'})
 }
 for(const e of extra){
  ensure(/^[\p{L}0-9][\p{L}0-9 _.-]{0,22}$/u.test(e.name)&&ok(e.alt)&&e.alt>=200&&e.alt<=2000&&ok(e.inc)&&e.inc>=0&&e.inc<=180&&ok(e.node)&&ok(e.arg),'Invalid additional satellite parameters.');
  const o=makeOrbit(e.alt,e.inc,e.node,e.arg);
  vehicles.push({name:e.name,orbit:o,extra:true,hasPos:true,start:0,end:11520,position:t=>orbitPoint(o,t),group:'LEO'})
 }
 ensure(new Set(vehicles.map(v=>v.name)).size===vehicles.length,'Spacecraft names must be unique.');
 return {name:'ATLAS · '+vehicles.length,kind:'Walker Δ · Simulation',demo:true,shell:{...cfg},extra,vehicles,R:RE,mu:MU,
 params:{source:'synthetic',model:'Walker Delta, circular two-body',...cfg,duration_s:11520,dt_s:4},marks:[{t:0,label:'Simulation start'},{t:11520,label:'End of recording'}]}
}
function prepareTrack(m,i){
 const v=m.vehicles[i];if(v.rows)return;
 const rows=[],step=m.catalog?20:4,end=m.catalog?86400:11520;
 for(let t=0;t<=end;t+=step){
  const r=v.position(t);if(!r)continue;
  let vel,s=null,track,wh,torque,rot;
  if(v.orbit){
    const o=v.orbit,u=o.arg+o.n*t;vel=add(mul(o.X,-o.a*o.n*Math.sin(u)),mul(o.Y,o.a*o.n*Math.cos(u)));
    const Z=mul(unit(r),-1),Y=unit(cross(Z,vel)),X=cross(Y,Z);
    track=.21+.1*Math.sin(t/65+i)+7.79*Math.exp(-(((t-860-i%11*400)/65)**2))+2.43*Math.exp(-(((t-3370)/98)**2));
    const q=qAxes([X,add(mul(Y,Math.cos(track*D)),mul(Z,Math.sin(track*D))),add(mul(Z,Math.cos(track*D)),mul(Y,-Math.sin(track*D)))]);
    s=mul(q.slice(1),1/(1+q[0]));wh=[0,1,2].map(j=>900*(j+1)+670*Math.sin(t/870+j*2.7)+track*200*(1-j));
    torque=wh.map((a,j)=>(a-(rows.at(-1)?.wheels[j]??a))*TAU/60*.018/step);rot=zrot(t*OMEGA)
  }else{
    const a=satellite.propagate(v.satrec,new Date(m.epoch+t*1000));
    if(!a.velocity)continue;vel=[a.velocity.x,a.velocity.y,a.velocity.z];rot=zrot(satellite.gstime(new Date(m.epoch+t*1000)))
  }
  rows.push({t,id:t/step,r,v:vel,s,track,wheels:wh,torque,rot,sun:m.catalog?null:mul(xyz(-56*D,11*D),AU)})
 }
 v.rows=rows;setupMission({...m,vehicles:[v]})
}
function fleetState(){
 const s=now(),t=s.t;if(fleetMemo&&fleetMemo.s===s&&fleetMemo.st===station&&fleetMemo.mask===mask&&fleetMemo.geo===veh.geo)return fleetMemo;
 const N=xyz(station.lon*D,station.lat*D),out=[];
 for(let i=0;i<mission.vehicles.length;i++){
  const v=mission.vehicles[i];if(!v.hasPos||t<v.start||t>v.end)continue;
  const r=i===vi?s.r:v.position?v.position(t):v.rows[nearest(v.rows,t)].r;if(!r)continue;
  const fixed=veh.geo?project(r,s.ecef):null,el=fixed?90-dotAngle(sub(fixed,mul(N,R)),N):null;
  out.push({i,v,r,fixed,el,contact:ok(el)&&el>=mask,h:len(r)-R})
 }
 return fleetMemo={s,geo:veh.geo,st:station,mask,out,visible:out.filter(a=>a.contact)}
}
function showFleetPoint(a){return a.h<=altFilter}
function fleetWorldOverlay(g,w,h){
 if(!layers.fleet)return;
 for(const a of fleetState().out)if(a.i!==vi&&a.fixed&&showFleetPoint(a)){
  const loc=ll(a.fixed),x=(loc[0]+180)*w/360,y=(90-loc[1])*h/180;
  g.fillStyle=a.contact?amber:watch.has(a.i)?'#e2b8ff':'#b7d7ef';g.beginPath();g.arc(x,y,a.contact?3:1.8,0,TAU);g.fill()
 }
}
function drawFleetOverlay(s){
 if(!layers.fleet||!mission.shell&&!mission.catalog)return;
 const cam=cam3,scale=Math.min(W*.36,H*(W<490?.348:.398))*cam.z,cx=W*.493,cy=H*(W<490?.555:.523);
 let lon=cam.lon,lat=cam.lat;
 if(cam.follow){const a=ll(veh.geo?s.fixed:s.r);lon=a[0]*D+cam.lon;lat=clamp(a[1]*D+cam.lat,-1.55,1.55)}
 const b=basis(lon,lat),view=veh.geo?b.map(v=>unproject(v,s.ecef)):b;
 const xy=r=>{const a=project(r,view),x=a[0]/R,y=-a[1]/R;return [cx+x*scale,cy+y*scale,a[2]<0&&x*x+y*y<1]};
 if(layers.path&&mission.shell){
 const seen=new Set();
 for(const {v} of fleetState().out){
  if(!v.orbit||v===veh||seen.has(v.plane)||v.plane%Math.max(1,Math.ceil(mission.shell.planes/18)))continue;
  seen.add(v.plane);c.beginPath();let first=true;
  for(let j=0;j<=144;j++){const p=xy(orbitPoint(v.orbit,TAU/v.orbit.n*j/144));if(p[2]){first=true;continue}if(first)c.moveTo(p[0],p[1]);else c.lineTo(p[0],p[1]);first=false}
  c.strokeStyle=v.plane%2?'#84a8ff60':'#65d8d354';c.lineWidth=.9;c.stroke()
 }
 }
 for(const a of fleetState().out){
 if(a.i===vi||!showFleetPoint(a))continue;
 const [x,y,back]=xy(a.r);if(back||x<6||x>W-6||y<95||y>H-30)continue;
 const col=a.contact?amber:watch.has(a.i)?'#e6b8ff':a.v.plane%2?'#afc5ff':'#6debdc',sz=mission.vehicles.length>300?1.6:2.5;
 if(a.contact||watch.has(a.i))circle(x,y,6,col+'44',true);
 circle(x,y,sz,col,true);hotspots.push([x,y,a.i]);
 if(watch.has(a.i)&&watch.size<=4&&layers.labels&&x<W-120)caption(a.v.name.slice(0,18),x+9,y,col,'left',11)
 }
}
function fleetPanel(){
 modal('Fleet management','<div class="toolrow">'+btn('fleet:config','Build constellation','primary')+(mission.shell?btn('fleet:add','+ Add satellite')+btn('fleet:save','Download scenario'):'')+btn('fleet:load','Open scenario')+btn('fleet:catalog','GP / TLE catalog')+'</div><hr><div class="inputs"><label>Satellite name or NORAD<input id="rosterSearch" placeholder="ATLAS, ISS, Starlink…" value="'+esc(rosterSearch)+'"></label><label>Filter<select id="rosterFilter">'+opts([['all','All'],['watch','Watchlist'],['visible','In station view'],['LEO','LEO'],['MEO','MEO'],['GEO','GEO'],['OTHER','Other']],rosterFilter)+'</select></label></div><div id="rosterRows"></div><p class="note">Select a spacecraft to inspect it. Follow locks the camera to that satellite.</p>',true);
 $('rosterSearch').oninput=e=>{rosterSearch=e.target.value;rosterRows()};$('rosterFilter').onchange=e=>{rosterFilter=e.target.value;rosterRows()};rosterRows()
}
function rosterRows(){
 const state=new Map(fleetState().out.map(a=>[a.i,a])),saved=$('rosterScroll')?.scrollTop||0;
 const list=mission.vehicles.map((v,i)=>({v,i,a:state.get(i)})).filter(({v,i,a})=>(v.name+' '+(v.norad||'')).toLowerCase().includes(rosterSearch.toLowerCase())&&(rosterFilter==='all'||(rosterFilter==='watch'?watch.has(i):rosterFilter==='visible'?a?.contact:v.group===rosterFilter)));
 $('rosterRows').innerHTML='<div class="level padY"><span>'+list.length+' spacecraft</span><span class="aqua">'+watch.size+' watched</span></div><div id="rosterScroll">'+list.slice(0,1800).map(({v,i,a})=>'<div class="rosterRow">'+btn('watch:'+i,watch.has(i)?'★':'☆','square '+(watch.has(i)?'warm':''),'aria-label="Toggle watch"')+btn('pick:'+i,esc(v.name)+(v.norad?'<small>NORAD '+v.norad+'</small>':v.plane!=null?'<small>Plane '+(v.plane+1)+'</small>':''),'item '+(i===vi?'on':''))+'<span class="'+(a?.contact?'aqua':'muted')+'">'+(ok(a?.el)?fmt(a.el,1)+'°':'—')+'</span>'+btn('follow:'+i,'Follow')+'</div>').join('')+'</div>';
 $('rosterScroll').scrollTop=saved
}
function shellForm(){
 const z=mission.shell||shellDefaults;
 modal('Build constellation','<div class="toolrow">'+[[6,8,1],[12,12,5],[36,20,5],[72,22,1]].map((a,i)=>btn('preset:'+i,a[0]+' × '+a[1])).join('')+'</div><p>Walker Delta · Circular LEO simulation.</p><div class="inputs">'+[['planes','Plane count',1,72],['slots','Satellites per plane',1,40],['phase','Phase factor F',0,71],['alt','Altitude · km',200,2000],['inc','Inclination · °',0,180]].map(([id,l,a,b])=>numField(id,l,z[id],a,b)).join('')+'</div><hr><div class="level"><strong id="satCount"></strong>'+btn('fleet:build','Open new fleet','primary')+'</div><p class="note">A new session clears the temporary file queue.</p>');
 const count=()=>{$('satCount').textContent=($('planes').valueAsNumber*$('slots').valueAsNumber||0)+' satellites'};['planes','slots'].forEach(k=>$(k).oninput=count);count()
}
function customForm(){
 modal('Add custom satellite','<label>Satellite name<input id="satName" maxlength="23" value="NOVA-'+(mission.extra.length+1)+'"></label><div class="inputs">'+[['alt','Altitude · km',600,200,2000],['inc','Inclination · °',53,0,180],['node','RAAN · °',10,0,360],['arg','Initial argument · ° ',0,0,360]].map(a=>numField(...a)).join('')+'</div><hr>'+btn('fleet:create','Add and follow','primary'))
}
function pickSat(i,follow=false){
 close();selectVehicle(i,now().t);if(follow){cam3.follow=true;cam3.lon=-.23;cam3.lat=.12}setMode(follow?0:mode)
}
function fleetAction(k){
 if(k==='manage')fleetPanel();
 if(k==='config')shellForm();
 if(k==='build'){const m=makeFleet(Object.fromEntries(Object.keys(shellDefaults).map(k=>[k,getNum(k)])));close();setMission(m)}
 if(k==='add')customForm();
 if(k==='create'){
 const e={name:$('satName').value.trim(),alt:getNum('alt'),inc:getNum('inc'),node:getNum('node'),arg:getNum('arg')};
 const m=makeFleet(mission.shell,[...mission.extra,e]);const t=now().t;close();setMission(m);watch.add(m.vehicles.length-1);selectVehicle(m.vehicles.length-1,t);setMode(0)
 }
 if(k==='save')download('OrbitReview-Scenario.json',{format:'orbit-review-fleet-2',config:mission.shell,extra:mission.extra,watch:[...watch],active:vi,t:now().t,station,mask,threshold,link:ops.config});
 if(k==='load')$('scenarioFile').click();
 if(k==='catalog')catalogForm()
}
function restoreScenario(d){
 ensure(d.format==='orbit-review-fleet-2'&&Array.isArray(d.watch)&&Array.isArray(d.extra),'An Orbit Review scenario file is required.');
 const m=makeFleet(d.config,d.extra),valid=i=>Number.isInteger(i)&&i>=0&&i<m.vehicles.length;
 ensure(valid(d.active)&&d.watch.every(valid)&&ok(d.t)&&d.t>=0&&d.t<=11520&&ok(d.mask)&&d.mask>=0&&d.mask<90&&ok(d.threshold)&&d.threshold>0&&d.threshold<=180,'Invalid scenario fields.');
 const c=validateLink(d.link),st=d.station;ensure(st&&typeof st.name==='string'&&st.name.length<=28&&ok(st.lat)&&Math.abs(st.lat)<=90&&ok(st.lon)&&Math.abs(st.lon)<=180,'Invalid station fields.');
 station=stations.find(s=>s.name===st.name&&s.lat===st.lat&&s.lon===st.lon);if(!station){station=st;stations.push(st)}
 mask=d.mask;threshold=d.threshold;close();setMission(m);watch=new Set(d.watch);selectVehicle(d.active,d.t);ops.config=c;runLink();setMode(0)
}
