const linkDefaults={down:32,up:2,loss:2,gen:1.2,storage:4096,initial:1400,temp:55,battery:25};
const linkInputs=[['down','Downlink · Mbit/s',0,10000],['up','Uplink · Mbit/s',0,10000],['loss','Packet loss · %',0,100],['gen','Generation · Mbit/s',0,1000],['storage','Storage · MB',1,1e7],['initial','Initial load · MB',0,1e7],['temp','Temperature threshold · °C',-100,200],['battery','Battery threshold · %',0,100]];
function validateLink(x){ensure(x&&linkInputs.every(([k,l,a,b])=>ok(x[k])&&x[k]>=a&&x[k]<=b)&&x.initial<=x.storage,'Link settings out of range.');return {...x}}
function getOps(){if(!opBank.has(vi))opBank.set(vi,{config:{...linkDefaults},jobs:[],external:null,channel:'temp',serial:0});ops=opBank.get(vi)}
function parseHealth(text){
 const a=csvTable(text.replace(/^\uFEFF/,'')),head=a.shift(),keys=['t_s','temperature_c','battery_pct'].map(k=>head.indexOf(k));ensure(keys.every(i=>i>=0)&&a.length>=2&&a.length<=240000,'CSV header must be t_s,temperature_c,battery_pct.');
 let prev=-1;const out=a.map(row=>{const [t,temp,soc]=keys.map(k=>row[k]?.trim()?Number(row[k]):NaN);ensure(ok(t)&&t>=0&&t>prev&&ok(temp)&&temp>=-273&&temp<=1000&&ok(soc)&&soc>=0&&soc<=100,'Check CSV values. Timestamps must increase.');prev=t;return {t,temp,soc}});
 const steps=out.slice(1).map((r,i)=>r.t-out[i].t).sort((a,b)=>a-b);out.gap=3*steps[Math.floor((steps.length-1)/2)];return out
}
function healthAt(data,t){
 if(!data||t<data[0].t||t>data.at(-1).t)return null;const k=nearest(data,t),a=data[k],b=data[k+(a.t<t?1:-1)];if(a.t===t)return a;
 if(!b||Math.abs(b.t-a.t)>data.gap)return null;
 const f=(t-a.t)/(b.t-a.t);return {temp:a.temp+(b.temp-a.temp)*f,soc:a.soc+(b.soc-a.soc)*f}
}
function runLink(){
 const z=ops.config,jobs=ops.jobs;for(const j of jobs){j.points=[];j.finish=null;j.sent=0}
 let buffer=z.initial,downTotal=0,upTotal=0,lost=0,capacityDown=0,capacityUp=0;
 const out=[];
 function dispatch(cap,dir,t0,t){
 for(const j of jobs)if(j.dir===dir&&t0>=j.start&&(!j.parent||j.parent.finish!=null&&j.parent.finish<=t0)&&j.finish===null&&cap>0){
 const x=Math.min(cap,j.size-j.sent);cap-=x;j.sent+=x;j.points.push({t,value:j.sent});
 if(j.size-j.sent<1e-10){j.finish=t;j.sent=j.size}
 }return cap
 }
 for(let i=0;i<veh.rows.length;i++){
 const a=veh.rows[i],p=veh.rows[i?i-1:0],dt=a.t-p.t,contact=ok(a.el)&&a.el>=mask,connection=contact&&ok(p.el)&&p.el>=mask;
 const efficiency=.9*(1-z.loss/100),gain=connection?efficiency*(.26+.74*Math.sin(Math.min(a.el,p.el)*D)):0;
 const capU=z.up*gain*dt/8,capD=z.down*gain*dt/8;
 capacityUp+=capU;capacityDown+=capD;
 const u=capU-dispatch(capU,'up',p.t,a.t),remain=dispatch(capD,'down',p.t,a.t);
 buffer+=z.gen*dt/8;const take=Math.min(buffer,remain);buffer-=take;
 const overflow=Math.max(0,buffer-z.storage);lost+=overflow;buffer=Math.min(buffer,z.storage);
 const d=capD-remain+take;downTotal+=d;upTotal+=u;
 const h=ops.external?healthAt(ops.external,a.t):mission.demo?{temp:32+6*Math.sin(a.t/340+vi)+31*Math.exp(-(((a.t-860-120*(vi%7))/90)**2)),soc:73+13*Math.cos(a.t/900+vi)-48*Math.exp(-(((a.t-3000-100*(vi%9))/240)**2))}:null;
 out.push({t:a.t,el:a.el,down:dt?d*8/dt:0,up:dt?u*8/dt:0,contact,buffer,downTotal,upTotal,lost,capacityDown,capacityUp,temp:h?.temp??null,soc:h?.soc??null,hot:h&&h.temp>=z.temp?1:0,low:h&&h.soc<=z.battery?1:0,gap:ops.external&&!h?1:0,overflow:overflow>0?1:0,err:a.err,h:a.h,rpm:a.rpm,speed:a.speed})
 }
 ops.rows=out;ops.alerts=[];
 for(const [k,key,l,u,min] of [['hot','temp','High temperature','°C'],['low','soc','Low battery','%',true],['overflow','lost','Storage overflow','MB'],['gap','gap','Missing sample','']]){
 for(const a of intervals(out,k,1)){
 let peak=a.a;for(let j=a.a;j<=a.b;j++)if(min?out[j][key]<out[peak][key]:out[j][key]>out[peak][key])peak=j;
 ops.alerts.push({t:out[peak].t,from:a.from,to:a.to,key,label:l,value:u?fmt(out[peak][key],1)+' '+u:''})
 }
 }
 for(const p of alarms)ops.alerts.push({t:p.time,from:p.from,to:p.to,key:'err',label:errName(),value:fmt(p.val,2)+'°'});
 ops.alerts.sort((a,b)=>a.t-b.t)
}
const opNow=()=>ops.rows[idx];
const volume=x=>x>=1000?fmt(x/1000,2)+' GB':x>=1?fmt(x,2)+' MB':x>=.001?fmt(x*1000,1)+' kB':Math.round(x*1e6)+' B';
function jobAmount(j,t){if(t<j.start||!j.points.length||t<j.points[0].t)return 0;let n=nearest(j.points,t);if(j.points[n].t>t)n--;return j.points[n]?.value||0}
function queueFile(dir,name,blob,parent=null){
 ensure(blob.size>0&&blob.size<=8e6&&ops.jobs.length<12&&ops.jobs.reduce((s,j)=>s+j.blob.size,0)+blob.size<=32e6,'Limits: 8 MB per file, 12 jobs and 32 MB per queue.');
 ops.jobs.push({id:++ops.serial,dir,name,blob,size:blob.size/1e6,start:now().t,parent});runLink();setMode(4)
}
function linkCSV(all=true){
 const keys=['t','el','down','up','downTotal','upTotal','buffer','lost','temp','soc','err','rpm'];
 return 't_s,elevation_deg,down_mbps,up_mbps,down_mb,up_mb,buffer_mb,overflow_mb,temperature_c,battery_pct,angle_deg,max_abs_rpm\r\n'+toCsv(ops.rows.slice(0,all?undefined:idx+1).map(r=>keys.map(k=>r[k])))
}
function jobCard(j){
 const done=j.finish!==null&&j.finish<=now().t,x=jobAmount(j,now().t),pct=done?100:Math.min(99.9,x/j.size*100);
 return '<div class="job"><div class="level"><b class="clip">'+(j.dir==='up'?'↑ ':'↓ ')+esc(j.name)+'</b><span class="small">'+volume(x)+' / '+volume(j.size)+'</span></div><div class="gauge"><i style="width:'+pct+'%"></i></div><div class="level"><span class="muted">'+(done?'Delivered':x?'Transferring':'Queued')+' · '+fmt(pct,1)+' %</span><div class="row">'+(done?btn((j.dir==='up'?'return:':'receive:')+j.id,j.dir==='up'?'Return download':'Save'):j.finish!==null?btn('go:'+j.finish,'Go to delivery · '+tm(j.finish)):'<span class="small">Recording too short</span>')+btn('removeJob:'+j.id,'×','square','aria-label="Remove job"')+'</div></div></div>'
}
function linkSettings(){
 const z=ops.config;modal('Link and thresholds','<div class="inputs">'+linkInputs.map(([k,l,a,b])=>numField('lf_'+k,l,z[k],a,b)).join('')+'</div><p class="note">Rates include 90% protocol efficiency, an elevation factor and packet loss. Files and sensor storage are separate. Settings recalculate the entire time series.</p>'+btn('op:apply','Apply','primary'))
}
function operationsView(){
 const a=opNow(),z=ops.config,p=passes.find(p=>p.to>=now().t);
 $('operations').innerHTML='<div class="level"><div><div class="eyebrow">COMMUNICATION SIMULATION</div><h2>'+esc(veh.name)+' &nbsp;↔&nbsp; '+esc(station.name)+'</h2></div>'+btn('op:settings',icon('tune')+'Settings')+'</div>'+
 '<div class="signalBox"><div class="level"><span class="state '+(a.contact?'':'offline')+'">'+(veh.geo?a.contact?'IN VIEW':'OUT OF VIEW':'POSITION MISSING')+'</span>'+(p?btn('go:'+(a.contact?p.time:p.from),(a.contact?'Go to peak':'Go to pass')+' · '+tm(a.contact?p.time:p.from)):'')+'</div><div class="circuit"><div class="nodeOrb">'+icon('sat')+'</div><div class="wires"><div class="downwire">Downlink &nbsp; '+fmt(a.down,2)+' Mbit/s &nbsp; →</div><div class="upwire">← &nbsp; Uplink &nbsp; '+fmt(a.up,2)+' Mbit/s</div></div><div class="nodeOrb">'+icon('station')+'</div></div></div>'+
 '<div class="level"><h3>Transfer rate</h3><div class="row">'+badge(ac,'Downlink')+badge(colorOf(1),'Uplink')+'</div></div><canvas id="rates" class="wireChart" aria-label="Uplink and downlink rates"></canvas><div class="level"><h3>File queue</h3><div class="row">'+btn('op:upload','↑ Uplink')+btn('op:packet','↓ Telemetry packet','primary')+'</div></div>'+
 (ops.jobs.length?ops.jobs.map(jobCard).join(''):'<p class="note">Upload a file or package telemetry collected up to the selected time.</p>')+
 '<p class="note">Virtual transfer · Files stay in browser memory. No spacecraft commands or physical radio connection.</p>';
 $('metrics').innerHTML=block('Ground station','<select id="stPick" aria-label="Station" style="width:100%">'+opts(stations.map((s,i)=>[i,s.name]),stations.indexOf(station))+'</select>'+pair('Elevation',fmt(now().el,1)+'°')+pair('Range',fmt(now().range,0)+' km')+pair('One-way light time',ok(now().range)?fmt(now().range/299.792458,2)+' ms':'—')+envButton())+
 block('Transferred data',pair('↓ To ground station',volume(a.downTotal))+pair('↑ To spacecraft',volume(a.upTotal))+pair('Packet loss',z.loss+' %'))+
 block('Sensor buffer','<div class="num aqua">'+volume(a.buffer)+'</div><div class="gauge"><i style="width:'+a.buffer/z.storage*100+'%"></i></div>'+pair('Capacity',volume(z.storage))+pair('Overflow data',volume(a.lost))+pair('Generation',z.gen+' Mbit/s')+btn('op:csv','Link CSV','full'))+
 block('Recording capacity',pair('Downlink',volume(ops.rows.at(-1).capacityDown))+pair('Uplink',volume(ops.rows.at(-1).capacityUp)));
 tsChart('rates',ops.rows,['down','up'],null,'',true)
}
function telemetryView(){
 const a=opNow(),z=ops.config,options=[['temp','Temperature · °C'],['soc','Battery · %'],['down','Downlink · Mbit/s'],['up','Uplink · Mbit/s'],['buffer','Storage · MB'],['err',errName()+' · °'],['h','Altitude · km'],['rpm','Wheel speed · rpm']].filter(([k])=>ops.rows.some(r=>ok(r[k])));
 if(!options.some(([k])=>k===ops.channel))ops.channel=options[0][0];
 const k=ops.channel,data=ops.rows.filter(r=>ok(r[k])),high=data.reduce((a,b)=>a[k]>b[k]?a:b),low=data.reduce((a,r)=>Math.min(a,r[k]),Infinity),mean=data.reduce((s,r)=>s+r[k],0)/data.length,limit={temp:z.temp,soc:z.battery,err:threshold}[k];
 $('operations').innerHTML='<div class="level"><div><div class="eyebrow">TELEMETRY REVIEW</div><h2>'+esc(veh.name)+'</h2></div><div class="row">'+btn('op:import','Import CSV')+btn('op:csv',icon('export')+'Download')+'</div></div><hr><div class="level"><select id="opChannel" aria-label="Telemetry channel">'+opts(options,k)+'</select><span class="muted">'+data.length+' samples</span></div>'+trio([['Current',fmt(a[k]),''],['Mean',fmt(mean),''],['Maximum',fmt(high[k]),'']])+
 '<canvas class="wireChart tall" id="healthPlot" aria-label="Telemetry history"></canvas><div class="level"><span class="muted">Minimum '+fmt(low)+'</span>'+btn('go:'+high.t,'Go to peak · '+tm(high.t))+'</div><hr><div class="level"><h3>Threshold and data events · '+ops.alerts.length+'</h3>'+btn('op:alerts','Event CSV')+'</div><div class="eventsList">'+
 (ops.alerts.length?ops.alerts.slice(0,300).map(e=>btn('go:'+e.t,'<b>'+esc(e.label)+'</b><span>'+tm(e.from)+' – '+tm(e.to)+'</span><span>'+esc(e.value)+'</span>','item '+(e.from<=a.t&&e.to>=a.t?'on':''))).join(''):'<p class="note">No events at selected thresholds.</p>')+'</div>';
 $('metrics').innerHTML=block('Spacecraft health',pair('Temperature',ok(a.temp)?fmt(a.temp,1)+' °C':'—')+'<canvas class="subchart" id="tempPlot"></canvas>'+pair('Battery',ok(a.soc)?fmt(a.soc,1)+' %':'—')+'<canvas class="subchart" id="socPlot"></canvas><p class="note">'+(ops.external?'Imported CSV':mission.demo?'Synthetic channels':'Measurement CSV required')+'</p>')+
 block('Thresholds',pair('Temperature ≥',z.temp+' °C')+pair('Battery ≤',z.battery+' %')+pair('Angle ≥',threshold+'°')+btn('op:settings','Sensor thresholds','full')+'<div class="spacer"></div>'+envButton())+
 block('Measurement file','<p class="note">Attach t_s,temperature_c,battery_pct columns to the selected spacecraft. Long data gaps are not filled.</p>'+btn('op:template','CSV template','full')+(ops.external?btn('op:reset','Detach CSV','full'):''));
 tsChart('healthPlot',ops.rows,[k],limit,'',true);tsChart('tempPlot',ops.rows,['temp'],z.temp);tsChart('socPlot',ops.rows,['soc'],z.battery);
 $('opChannel').onchange=e=>{ops.channel=e.target.value;telemetryView()}
}
function operationAction(k){
 if(k==='settings')linkSettings();
 if(k==='apply'){ops.config=validateLink(Object.fromEntries(linkInputs.map(([k])=>[k,getNum('lf_'+k)])));close();runLink();setMode(mode)}
 if(k==='upload')$('uplinkFile').click();
 if(k==='packet')queueFile('down','Telemetry-'+Math.floor(now().t)+'.csv',new Blob([linkCSV(false)],{type:'text/csv'}));
 if(k==='csv')download('OrbitReview-Link.csv',linkCSV(),'text/csv');
 if(k==='alerts')download('OrbitReview-Events.csv','peak_s,start_s,end_s,event,value\r\n'+ops.alerts.map(a=>[a.t,a.from,a.to,a.label,'"'+a.value+'"'].join(',')).join('\r\n'),'text/csv');
 if(k==='import')$('healthFile').click();
 if(k==='reset'){ops.external=null;runLink();setMode(5)}
 if(k==='template')download('Housekeeping.csv','t_s,temperature_c,battery_pct\r\n0,24,90\r\n600,32,71\r\n860,62,45\r\n1100,39,17\r\n1400,29,48\r\n1800,25,75\r\n','text/csv')
}
function jobAction(k,n){
 const j=ops.jobs.find(j=>j.id===n);ensure(j,'Job not found.');
 if(k==='removeJob'){ops.jobs=ops.jobs.filter(a=>a!==j&&a.parent!==j);runLink();setMode(4);return}
 ensure(j.finish!==null&&now().t>=j.finish,'File has not been delivered.');
 if(k==='receive')download(j.name,j.blob);else queueFile('down',j.name,j.blob,j)
}
function numericalLink(){
 const a=opNow();return {fleet_size:mission.vehicles.length,station_visible:veh.geo?fleetState().visible.length:null,link_active:veh.geo?a.contact:null,
 rate_down_mbps:a.down,rate_up_mbps:a.up,down_mb:a.downTotal,up_mb:a.upTotal,buffer_mb:a.buffer,dropped_mb:a.lost,health_soc_pct:a.soc,health_celsius:a.temp,health_alert_count:ops.alerts.length}
}
