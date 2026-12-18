let sunNow=xyz(-56*D,11*D),customShape=null,hotspots=[],mapRect,covCache=null;
const palette=[ac,'#96adff','#ff9f82','#d4bcff','#6dd6ff'];
const colorOf=i=>palette[i%palette.length];
function parseOBJ(text){
 let vertices=[],faces=[];
 for(const raw of text.split('\n')){
   const tok=raw.split('#')[0].trim().split(/\s+/);
   if(tok[0]==='v'){
     let p=tok.slice(1,4).map(Number);
     ensure(p.length===3&&p.every(n=>ok(n)&&Math.abs(n)<1e10)&&vertices.length<30000,'Invalid OBJ vertex data or limit exceeded.');
     vertices.push(p)
   }
   if(tok[0]==='f'){
     const poly=tok.slice(1).map(z=>Number(z.split('/')[0])).map(j=>j<0?vertices.length+j:j-1);
     ensure(poly.length>=3&&poly.length<=64&&poly.every(n=>Number.isInteger(n)&&vertices[n]),'Unable to read OBJ face.');
     for(let i=2;i<poly.length;i++)faces.push([poly[0],poly[i-1],poly[i]]);
     ensure(faces.length<=18000,'Maximum 18,000 triangles.')
   }
 }
 ensure(faces.length,'No Wavefront OBJ faces found.');
 const center=[0,1,2].map(j=>{const vals=vertices.map(p=>p[j]);return (Math.min(...vals)+Math.max(...vals))/2});
 vertices=vertices.map(p=>sub(p,center));let size=Math.max(...vertices.map(len));ensure(size>0,'Model has zero size.');
 return {faces,vertices:vertices.map(v=>mul(v,4.1/size))}
}
function drawOBJ(cx,cy,scale,s,view){
 const p=v=>{let [x,y,z]=project(unproject(v,s.axes),view);return [cx+x*scale,cy-y*scale,z]};
 const verts=customShape.vertices.map(p);
 const faces=customShape.faces.map(ids=>ids.map(i=>verts[i])).sort((a,b)=>a[0][2]+a[1][2]+a[2][2]-b[0][2]-b[1][2]-b[2][2]);
 for(const face of faces){
   const normal=unit(cross(sub(face[1],face[0]),sub(face[2],face[0])).map((x,i)=>i===2?x:x*scale));
   const tint=28+55*Math.abs(dot(normal,[.2,-.6,.775]));
   c.beginPath();face.forEach(q=>c.lineTo(q[0],q[1]));c.closePath();
   c.fillStyle='hsl(204,36%,'+tint+'%)';c.strokeStyle='#476580';c.lineWidth=.42;c.fill();c.stroke()
 }
 return p
}
function neutralPlanet(x,y,r){
 const g=c.createRadialGradient(x-.4*r,y-.5*r,.08*r,x,y,r);g.addColorStop(0,'#214768');g.addColorStop(.9,'#0d2742');g.addColorStop(1,'#366389');circle(x,y,r,g,true);circle(x,y,r,'#639bc9');
 for(let i=1;i<5;i++){c.beginPath();c.ellipse(x,y,r*i/5,r,0,0,TAU);c.strokeStyle='#83bbdc26';c.stroke()}
 for(let i=-4;i<=4;i++){let u=Math.sqrt(1-i*i/25)*r;line([x-u,y+i*r/5],[x+u,y+i*r/5],'#83bbdc26')}
}
function screenOrbit(s){
 background();let cam=cam3,scale=Math.min(W*.36,H*(W<490?.348:.398))*cam.z;
 let cx=W*.493,cy=H*(W<490?.555:.523);
 let lon=cam.lon,lat=cam.lat;
 if(cam.follow){const a=ll(veh.geo?s.fixed:s.r);lon=a[0]*D+cam.lon;lat=clamp(a[1]*D+cam.lat,-1.55,1.55)}
 const basis0=basis(lon,lat),view=veh.geo?basis0.map(v=>unproject(v,s.ecef)):basis0;
 if(veh.geo){
   sunNow=s.sunPos?unit(project(s.sunPos,s.ecef)):xyz(-56*D,11*D);
   earthSphere(cx,cy,scale,lon,lat,!!s.sunPos)
 }else neutralPlanet(cx,cy,scale);
 function xy(p){
   let x=dot(p,view[0])/R,y=-dot(p,view[1])/R;
   return [cx+x*scale,cy+y*scale,dot(p,view[2])<0&&x*x+y*y<1]
 }
 const t=s.t,fold=mission.vehicles.map((v,i)=>({v,i,cur:v.rows[nearest(v.rows,t)]})).filter(o=>o.v.hasPos&&o.v.start<=t&&o.v.end>=t&&(o.v===veh||layers.fleet)).sort((a,b)=>(a.v===veh)-(b.v===veh));
 if(layers.path)for(const {v,i} of fold){
   let step=Math.max(1,Math.ceil(v.rows.length/(fold.length>6?500:1650)));
   const path=[];
   for(let j=0;j<v.rows.length;j+=step)path.push(xy(v.rows[j].r));
   path.push(xy(v.rows.at(-1).r));
   for(let back of [true,false]){
     let started=false;c.beginPath();
     for(let p of path){
       if(p[2]!==back){started=false;continue}
       if(!started)c.moveTo(p[0],p[1]);else c.lineTo(p[0],p[1]);started=true
     }
     c.setLineDash(back?[4,7]:[]);c.strokeStyle=colorOf(i)+(back?'59':v===veh?'ff':'ad');c.lineWidth=(back||v!==veh)?1.1:2;c.shadowBlur=back?0:5;c.shadowColor=colorOf(i)+'55';c.stroke();c.shadowBlur=0;c.setLineDash([])
   }
 }
 if(veh.geo&&layers.footprint&&s.psi>0){
   const b=basis(s.loc[0]*D,s.loc[1]*D);c.beginPath();let all=true,prev=false;
   for(let i=0;i<=100;i++){
     const a=i*TAU/100,p=unproject([Math.cos(a)*Math.sin(s.psi),Math.sin(a)*Math.sin(s.psi),Math.cos(s.psi)],b);
     const X=cx+dot(p,basis0[0])*scale,Y=cy-dot(p,basis0[1])*scale;
     if(dot(p,basis0[2])<0){all=prev=false;continue}if(prev)c.lineTo(X,Y);else c.moveTo(X,Y);prev=true
   }
   c.strokeStyle=ac+'bb';c.lineWidth=1;c.stroke();if(all){c.fillStyle=ac+'1d';c.fill()}
 }
 if(veh.geo&&layers.station){
   const point=xyz(station.lon*D,station.lat*D),a=project(point,basis0),x=cx+a[0]*scale,y=cy-a[1]*scale;
   if(a[2]>0){
     const p=xy(s.r);
     if(s.el>=mask)line([x,y],p.slice(0,2),amber,1.7,[4,3]);
     circle(x,y,5,'#142231',true);circle(x,y,4,amber,false,2);
     if(W>520&&layers.labels)caption(station.name,x-12,y+14,'#ffd19b','right',13)
   }
 }
 for(const {v,i,cur} of fold){
   let [x,y,back]=xy(cur.r),is=v===veh,col=colorOf(i);
   if(x<8||x>W-8||y<10||y>H-14){if(is)caption('Outside view · Follow satellite',W/2,H-52,amber,'center',12);continue}
   hotspots.push([x,y,i]);
   if(back){circle(x,y,6,col,false,1.5);if(is&&layers.labels)caption('Far side',x,y+21,col,'center',12);continue}
   circle(x,y,is?13:8,col+'38',true);circle(x,y,5,col,true);circle(x,y,7,'white',false,.9);
   if(cur.axes&&is&&layers.model){
     const f=clamp(W*.013,5.7,12);
     if(customShape)drawOBJ(x,y,f,cur,view);else drawSatellite(x,y,f,cur,view,false)
   }
   if(!layers.labels)continue;
   const sign=x>W-140?-1:1,up=y<140?1:-1;
   const q=[x+sign*(is?43:27),y+up*(is?48:32)];
   line([x+sign*8,y+up*9],q,col+'aa');line(q,add(q,[sign*14,0]),col+'aa');
   caption(v.name.slice(0,15),q[0]+sign*20,q[1],col,sign<0?'right':'left',W<520?11:13)
 }
}
function world(g,w,h,s,mini=false){
 const xy=([x,y])=>[(x+180)*w/360,(90-y)*h/180];
 g.save();g.beginPath();g.rect(0,0,w,h);g.clip();g.drawImage(baseMap,0,0,w,h);
 if(!mini&&layers.heat){
   const q=covCache;
   for(let i=0;i<q.g.length;i++)if(q.g[i]){
     let t=q.g[i]/q.peak;g.fillStyle='hsla('+(202-157*t)+',87%,60%,'+(.19+.55*t)+')';
     g.fillRect(i%q.nx*w/q.nx,Math.floor(i/q.nx)*h/q.ny,w/q.nx+.25,h/q.ny+.25)
   }
 }
 if(!mini){
   g.strokeStyle='#aecde223';g.lineWidth=1;
   for(let i=1;i<12;i++){g.beginPath();g.moveTo(i*w/12,0);g.lineTo(i*w/12,h);g.stroke()}
   for(let i=1;i<6;i++){g.beginPath();g.moveTo(0,i*h/6);g.lineTo(w,i*h/6);g.stroke()}
 }
 function trace(points,col,ls,thickness){
   g.beginPath();let prev=null;
   for(let p of points){
    if(!prev||Math.abs(p[0]-prev[0])>180)g.moveTo(...xy(p));else g.lineTo(...xy(p));prev=p
   }
   g.strokeStyle=col;g.lineWidth=thickness;g.setLineDash(ls);g.stroke();g.setLineDash([])
 }
 const step=Math.max(1,Math.ceil(veh.rows.length/(mini?880:2500)));
 const a=[],b=[];
 for(let i=0;i<veh.rows.length;i+=step){const p=veh.rows[i];a.push(p.loc);if(i<=idx)b.push(p.loc)}
 b.push(s.loc);trace(a,'#90caffcc',mini?[3,3]:[6,4],mini?1:1.4);trace(b,ac,[],mini?1.4:2.1);
 if(!mini&&layers.footprint){
   const m=basis(s.loc[0]*D,s.loc[1]*D),ring=[];
   for(let i=0;i<=100;i++){const u=i*TAU/100;ring.push(ll(unproject([Math.cos(u)*Math.sin(s.psi),Math.sin(u)*Math.sin(s.psi),Math.cos(s.psi)],m)))}
   trace(ring,amber,[4,2],1.5)
 }
 for(const st of stations){
   const [x,y]=xy([st.lon,st.lat]);if(mini&&st!==station)continue;
   g.fillStyle=st===station?amber:'#bdd7ee';g.beginPath();g.arc(x,y,mini?2.5:3.4,0,TAU);g.fill();
   if(!mini&&(st===station||w>770)){
     g.textAlign=x>w*.75?'right':'left';g.font='12px Segoe UI, sans-serif';g.shadowBlur=4;g.shadowColor='black';
     g.fillText(st.name,x+(x>w*.75?-5:5),y+(st===station?18:-10));g.shadowBlur=0
   }
 }
 const [x,y]=xy(s.loc);g.beginPath();g.arc(x,y,mini?3:6,0,TAU);g.fillStyle=ac;g.fill();g.strokeStyle='#fff';g.lineWidth=1.3;g.stroke();
 if(!mini){g.fillStyle='#c2fff3';g.textAlign='center';g.font='13px Consolas,monospace';g.shadowBlur=4;g.shadowColor='black';g.fillText(veh.name.slice(0,16),clamp(x,62,w-62),clamp(y-15,12,h-14))}
 g.restore()
}
function groundView(s){
 c.fillStyle='#070e19';c.fillRect(0,0,W,H);
 const w=Math.min(W-26,(H-160)*2),h=w/2,x=(W-w)/2,y=H*.53-h/2;
 mapRect=[x,y,w,h];c.save();c.translate(x,y);world(c,w,h,s);c.restore();
 for(let i=-120;i<=120;i+=60)caption(i+'°',x+(180+i)*w/360,y+h+13,dim,'center',11);
 if(layers.heat&&W>430){
    const g=c.createLinearGradient(x,0,x+100,0);
    for(let i=0;i<=10;i++)g.addColorStop(i/10,'hsl('+(202-15.7*i)+',80%,58%)');
    c.fillStyle=g;c.fillRect(x,y-16,100,5);caption('0 – '+fmt(covCache.peak/60,1)+' min',x+107,y-13,dim,'left',12)
 }
}
function scene(){
 if(mode===3||!tex||!veh)return;
 [,W,H]=fit(space);hotspots=[];mapRect=null;
 const s=veh.rows[idx];const missing=mode===0?!veh.hasPos:mode===1?!veh.hasAtt||!veh.hasPos:!veh.geo;
 if(missing){
   background();caption(mode===2&&veh.hasPos?'Earth rotation matrix missing':mode===0?'No position recording':'Full body state not recorded',W/2,H*.48,dim,'center',14);
   caption(mode===2&&veh.hasPos?'Settings → Approximate environment model':'Inspect available fields under Parameters',W/2,H*.48+26,ac,'center',12)
 }else if(mode===0)screenOrbit(s);else if(mode===1)attitude(s,camG);else groundView(s);
 if($('tinyMap')&&veh.geo){const [g,w,h]=fit($('tinyMap'));world(g,w,h,s,true)}
}
function tsChart(id,rows,keys,limit=null,unit='',large=false){
 const el=$(id);if(!el||!rows.length)return;
 const [g,w,h]=fit(el);g.clearRect(0,0,w,h);
 let lo=limit??Infinity,hi=limit??-Infinity;
 for(const k of keys)for(const r of rows)if(ok(r[k])){lo=Math.min(lo,r[k]);hi=Math.max(hi,r[k])}
 if(!ok(lo))return;
 const span=(hi-lo)||1;lo-=span*.09;hi+=span*.12;
 const left=large?55:0,right=w-(large?10:0),end=h-(large?24:6);
 const x=t=>left+(right-left)*(t-rows[0].t)/(rows.at(-1).t-rows[0].t||1),y=v=>end-(v-lo)/(hi-lo)*(end-6);
 g.font='12px Consolas,monospace';g.fillStyle=dim;g.lineWidth=1;
 for(let i=0;i<=4;i++){
   let v=lo+i*(hi-lo)/4;g.beginPath();g.moveTo(left,y(v));g.lineTo(right,y(v));g.strokeStyle='#26364a';g.stroke();
   if(large){g.textAlign='right';g.fillText(fmt(v,Math.abs(v)>999?0:2),left-8,y(v)+4)}
 }
 if(large)for(let i=0;i<=2;i++){
   let t=rows[0].t+(rows.at(-1).t-rows[0].t)*i/2;
   g.textAlign=['left','center','right'][i];g.fillText(tm(t),x(t),h-3)
 }
 if(ok(limit)){g.beginPath();g.moveTo(left,y(limit));g.lineTo(right,y(limit));g.strokeStyle=amber;g.setLineDash([5,5]);g.stroke();g.setLineDash([])}
 keys.forEach((k,i)=>{
   g.beginPath();let first=true;
   for(const row of rows){if(!ok(row[k])){first=true;continue}if(first)g.moveTo(x(row.t),y(row[k]));else g.lineTo(x(row.t),y(row[k]));first=false}
   g.lineWidth=1.65;g.strokeStyle=colorOf(i);g.stroke();
   if(keys.length===1&&!rows.some(r=>!ok(r[k]))){const fill=g.createLinearGradient(0,0,0,end);fill.addColorStop(0,ac+'48');fill.addColorStop(1,ac+'03');g.lineTo(right,end);g.lineTo(left,end);g.closePath();g.fillStyle=fill;g.fill()}
 });
 const row=rows[nearest(rows,now().t)];
 if(now().t>=rows[0].t&&now().t<=rows.at(-1).t){
   const px=x(now().t);
   g.lineWidth=1;g.strokeStyle='#ecf4ff99';g.beginPath();g.moveTo(px,3);g.lineTo(px,end);g.stroke();
   keys.forEach((k,i)=>{if(ok(row[k])){g.beginPath();g.arc(px,y(row[k]),3.6,0,TAU);g.fillStyle=colorOf(i);g.fill()}})
 }
 el.onclick=e=>seekTime(rows[0].t+clamp((e.offsetX-left)/(right-left),0,1)*(rows.at(-1).t-rows[0].t))
}
function timeline(){
 const [g,w,h]=fit($('linechart'));g.clearRect(0,0,w,h);
 const x=t=>w*(t-veh.start)/(veh.end-veh.start);
 g.font='12px Consolas,monospace';const nt=w>830?8:w>460?4:2;
 for(let i=0;i<=nt;i++){
   const p=w*i/nt;g.fillStyle='#92a9c2';g.textAlign=i===0?'left':i===nt?'right':'center';
   g.fillText(tm(veh.start+(veh.end-veh.start)*i/nt),p,14);
   g.fillStyle='#2a394e';g.fillRect(p,20,1,h-20)
 }
 for(let j=0;j<3;j++){g.fillStyle='#1b2a3d';g.fillRect(0,30+j*21,w,11)}
 for(let [arr,j,col] of [[passes,0,ac],[shadows,1,'#526989'],[umbra,1,'#89aff1'],[alarms,2,amber]]){
   g.fillStyle=col;
   for(let a of arr)g.fillRect(x(a.from),30+j*21,Math.max(2,x(a.to)-x(a.from)),11)
 }
 for(let p of pins){g.fillStyle='#efb6ff';g.fillRect(x(p.t)-1,19,2,68)}
 let p=clamp(x(now().t),1,w-1);g.fillStyle='#f3fbff';g.fillRect(p-1,21,2,66);g.beginPath();g.moveTo(p-5,19);g.lineTo(p+5,19);g.lineTo(p,26);g.fill();
}
