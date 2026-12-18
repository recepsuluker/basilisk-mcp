const $=id=>document.getElementById(id), ac='#5ae5d0',amber='#ffbc6d',dim='#95abc2';
const space=$('space'), c=space.getContext('2d',{alpha:false}),rad=x=>x*D;
let W,H,tex,globe,key='',stars,glowTex,baseMap;
const tw=3240,th=tw/2;
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
function rng(s){return ()=>{s=(1664525*s+1013904223)>>>0;return s/4294967296}}
async function prepare(){
  let photo=new Image();photo.src=earthUrl;
  await photo.decode();
  const off=canvas(tw,th),g=off.getContext('2d',{willReadFrequently:true});
  g.drawImage(photo,0,0,tw,th);tex=g.getImageData(0,0,tw,th).data;
  g.fillStyle='black';g.fillRect(0,0,tw,th);
  const rand=rng(330);
  for(let [lon,lat,rank] of GEOM.cities){
    let x=(lon/100+180)*9,y=(90-lat/100)*9;
    const a=3+rank*.52;
    let cloud=g.createRadialGradient(x,y,0,x,y,a);cloud.addColorStop(0,'#ffffffc0');cloud.addColorStop(1,'#ffffff00');g.fillStyle=cloud;
    g.fillRect(x-a,y-a,a*2,a*2);
    g.fillStyle='#ffffffbd';for(let i=0;i<rank*3;i++)g.fillRect(x+(rand()-.5)*a*2,y+(rand()-.5)*a*1.6,1.3,1.3);
  }
  glowTex=g.getImageData(0,0,tw,th).data;
  baseMap=canvas(2160,1080);const m=baseMap.getContext('2d');
  m.fillStyle='#071323';m.fillRect(0,0,2160,1080);
  m.fillStyle='#1c364b';m.lineWidth=1.4;m.strokeStyle='#42647c';
  for(let polys of [GEOM.land,GEOM.borders]){
    for(let path of polys){
      m.beginPath();for(let [lo,la] of path)m.lineTo((lo/100+180)*6,(90-la/100)*6);
      if(polys===GEOM.land){m.closePath();m.fill()}m.stroke()
    }m.strokeStyle='#2d4d65';m.lineWidth=1;
  }
}
function fit(el){
  const d=Math.min(devicePixelRatio||1,2),w=el.clientWidth,h=el.clientHeight;
  if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){el.width=Math.round(w*d);el.height=Math.round(h*d)}
  let ctx=el.getContext('2d');ctx.setTransform(d,0,0,d,0,0);return [ctx,w,h];
}
function line(a,b,color,width=1,dash=[]){
  c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([])
}
function circle(x,y,r,color,fill=false,width=1){
  c.beginPath();c.arc(x,y,r,0,TAU);
  if(fill){c.fillStyle=color;c.fill()}else{c.strokeStyle=color;c.lineWidth=width;c.stroke()}
}
function caption(s,x,y,color=dim,align='left',size=13){
  c.font=size+'px Consolas, monospace';c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;
  c.shadowColor='#000';c.shadowBlur=4;c.fillText(s,x,y);c.shadowBlur=0
}
function background(){
  if(!stars||stars.width!==W||stars.height!==H){
    stars=canvas(W,H);let g=stars.getContext('2d'),rand=rng(1337);
    const halo=g.createRadialGradient(W*.48,H*.52,10,W*.48,H*.52,Math.max(W,H)*.67);
    halo.addColorStop(0,'#0d2038');halo.addColorStop(.62,'#050c18');halo.addColorStop(1,'#040813');
    g.fillStyle=halo;g.fillRect(0,0,W,H);
    for(let i=0;i<W*H/585;i++){
      const x=rand()*W,y=rand()*H,l=rand()**6;
      g.globalAlpha=.18+rand()*.57;g.fillStyle=['#f0faff','#b9d8ff','#97b8e2'][i%3];
      g.beginPath();g.arc(x,y,.28+l*.77,0,TAU);g.fill()
    }
  }c.drawImage(stars,0,0)
}
function basis(lon,lat){
  let right=[-Math.sin(lon),Math.cos(lon),0],toward=xyz(lon,lat);
  return [right,cross(toward,right),toward]
}
function earthSphere(cx,cy,r,lon,lat,lit){
  // Orthographic sphere, screen normal transformed into Earth-fixed axes.
  const n=Math.min(Math.round(r*2*1.4),playing||drag?460:1250);
  const k=[n,lon,lat,lit,sunNow.map(x=>x.toFixed(2))].join(',');
  if(k!==key){
    key=k;globe=canvas(n,n);
    const g=globe.getContext('2d'),buf=g.createImageData(n,n),out=buf.data;
    const sl=Math.sin(lat),cl=Math.cos(lat),off=.5+lon/TAU,dt=tw/TAU;
    const light=project(sunNow,basis(lon,lat));
    for(let j=0;j<n;j++){
      const y=1-(j+.5)*2/n,l=1-y*y;
      for(let i=0;i<n;i++){
        const x=(i+.5)*2/n-1;if(x*x>l)continue;
        const z=Math.sqrt(l-x*x);
        const u=(tw*off+Math.atan2(x,cl*z-sl*y)*dt+tw*2)%tw;
        const v=th*.5-Math.asin(cl*y+sl*z)*dt;
        const idx=4*(Math.min(th-1,v|0)*tw+(u|0)),p=(j*n+i)*4;
        const L=lit?x*light[0]+y*light[1]+z*light[2]:.56;
        const day=clamp((L+.13)*3.5,0,1),power=.065+day*(.4+.62*Math.sqrt(Math.max(0,L)));
        const spot=glowTex[idx]*(1-day)*.82;
        const rim=(1-z)**3*(.35+.65*day),broad=(1-z)**2;
        const rr=tex[idx],gg=tex[idx+1],bb=tex[idx+2],ocean=bb>gg*1.18&&bb>rr*1.2;
        out[p]=4+power*rr*(ocean?.34:.92)+spot+rim*93;
        out[p+1]=12+power*gg*(ocean?.76:1.02)+spot*.68+rim*162+broad*12;
        out[p+2]=24+power*(bb*(ocean?1.12:1)+23)+spot*.27+rim*238+broad*22;
        out[p+3]=255;
      }
    }g.putImageData(buf,0,0);
  }
  let sky=c.createRadialGradient(cx,cy,.995*r,cx,cy,r*1.19);
  sky.addColorStop(0,'#69c5ffbc');sky.addColorStop(.11,'#3084ef57');sky.addColorStop(.5,'#1c6fd218');sky.addColorStop(1,'#1765ef00');
  circle(cx,cy,r*1.19,sky,true);
  c.drawImage(globe,cx-r,cy-r,r*2,r*2);circle(cx,cy,r-.4,'#a8e0ff99',false,1.25)
}
function drawSatellite(cx,cy,scale,s,view,full){
  // Local geometry is in body coordinates. Faces are resolved by a software depth buffer.
  const M=s.axes.map(v=>project(v,view)),P=v=>unproject(v,M);
  const screen=([x,y,z])=>[cx+scale*x,cy-scale*y,z],pts=v=>screen(P(v));
  let polys=[];
  function face(path,fill,edge='#516376',lw=.65,bias=0){
    const q=path.map(pts);polys.push([q,fill,bias])
  }
  function box(center,sz,colors,edge){
    for(let i=0;i<3;i++)for(let sign of [-1,1]){
      if(M[i][2]*sign<0)continue;
      const j=(i+1)%3,k=(i+2)%3;
      const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>{
        let q=center.slice();q[i]+=sign*sz[i]/2;q[j]+=a*sz[j]/2;q[k]+=b*sz[k]/2;return q
      });face(corners,colors[i],edge)
    }
  }
  let silver=['#7890a3','#b9cbd4','#e0ebec'],dark=['#1d3346','#28394d','#44596b'],gold=['#a05b19','#d78a2e','#ffe193'];
  function tube(z0,z1,r,col,n=24,ox=0,oy=0){
    let ring=z=>Array.from({length:n},(_,i)=>[ox+r*Math.cos(i*TAU/n),oy+r*Math.sin(i*TAU/n),z]);
    let a=ring(z0),b=ring(z1);
    for(let i=0;i<n;i++){let j=(i+1)%n;
      if(M[0][2]*Math.cos((i+.5)*TAU/n)+M[1][2]*Math.sin((i+.5)*TAU/n)>0)
        face([a[i],b[i],b[j],a[j]],col[i%col.length],null);
    }face(M[2][2]>0?b:a,col[0],'#07121c',.6,.03)
  }
  box([0,0,0],[1.8,1.54,1.42],gold,'#a7743c');
  for(let z of [-.74,.74])box([0,0,z],[1.9,1.63,.09],silver);
  for(let x of [-.86,.86])for(let y of [-.72,.72])box([x,y,0],[.105,.105,1.51],silver);
  for(let side of [-1,1]){
    box([side*1.17,0,0],[.65,.18,.17],silver);
    box([side*1.15,0,0],[.23,.32,.29],dark);
    for(let panel=0;panel<3;panel++){
      const x=(2.115+panel*1.29)*side;
      box([x,0,0],[1.255,1.81,.075],silver,'#a1b6c4');
      const Z=M[2][2]>0?.044:-.044;
      function tile(x1,x2,y1,y2,col,bias){
        face([[x1,y1,Z],[x2,y1,Z],[x2,y2,Z],[x1,y2,Z]],col,null,0,bias)
      }
      tile(x-.598,x+.598,-.87,.87,'#112744',.49);
      if(full){
        for(let j=0;j<6;j++)for(let k=0;k<10;k++){
          let xx=x-.59+j*.197, yy=-.86+k*.172;
          let val=clamp(Math.round(62+(side===1?k:9-k)*4+panel*7+6*((j+k)%2)),45,160);
          let hue='rgb('+(val*.22|0)+','+(val*.65|0)+','+(val*1.48|0)+')';
          const rect=[[xx+.02,yy],[xx+.165,yy],[xx+.187,yy+.02],[xx+.187,yy+.14],[xx+.165,yy+.161],[xx+.02,yy+.161],[xx,yy+.14],[xx,yy+.02]];
          face(rect.map(q=>[...q,Z]),hue,'#93bfef88',.45,.69);
          tile(xx+.087,xx+.097,yy,yy+.157,'#7194bb',.78);
        }
      }
    }
    if(full){
      for(let idx=0;idx<3;idx++){
        box([side*.91,-.42+idx*.42,.0],[.04,.35,.95],idx===1?dark:silver);
        box([-.55+idx*.55,side*.778,.25],[.37,.05,.39],dark);
      }
      for(let sy of [-1,1]){
        tube(.78,.96,.104,dark,12,side*.695,sy*.576);
        tube(.96,.98,.084,gold,12,side*.695,sy*.576)
      }
    }
  }
  tube(.78,.92,.61,dark);tube(.92,1.09,.538,silver);tube(1.09,1.38,.495,dark);
  tube(1.38,1.43,.50,silver);tube(1.43,1.45,.421,['#041424','#19304a']);
  tube(1.45,1.46,.31,['#154261','#0c1f31']);tube(1.46,1.47,.214,['#071827','#0f2c32']);
  tube(-.99,-.77,.4,dark);
  if(full){
    // Reflective thermal blanket facets, deterministic at every camera angle.
    const random=rng(712);
    for(let axis=0;axis<2;axis++){
      const side=M[axis][2]>0?1:-1;
      for(let j=0;j<8;j++)for(let k=0;k<7;k++){
        const u=(j/8-.5)*(axis===0?1.35:1.6),v=(k/7-.5)*1.38,du=(axis===0?1.35:1.6)/8,dv=1.38/7;
        let coord=(a,b)=>axis===0?[side*.902,a,b]:[a,side*.772,b];
        let t=[coord(u,v),coord(u+du,v),coord(u+du,v+dv),coord(u,v+dv)];
        let palette=['#e8a341','#fbc46a','#bc702c','#bd732c','#e59939','#ffd679','#d78026'];
        for(let tri of [[0,1,2],[2,3,0]])face(tri.map(i=>t[i]),palette[Math.floor(random()*7)],null,0,.075)
      }
    }
  }
  // A per-pixel depth test keeps solar cells and foil on their own surfaces.
  const ss=full?Math.min(2,1550/W):2.4;
  const x0=Math.max(0,Math.floor(cx-5.6*scale)),y0=Math.max(0,Math.floor(cy-5.6*scale));
  const w=Math.ceil((Math.min(W,cx+5.6*scale)-x0)*ss),h=Math.ceil((Math.min(H,cy+5.6*scale)-y0)*ss);
  if(w<1||h<1)return pts;
  const mesh=canvas(w,h),ctx=mesh.getContext('2d'),pixels=ctx.createImageData(w,h);
  const colors=new Uint32Array(pixels.data.buffer),zbuf=new Float32Array(w*h).fill(-100);
  const colorMap=new Map();
  for(let [q,fill,bias] of polys){
    if(!colorMap.has(fill)){
      let [r,g,b]=fill.startsWith('#')?[1,3,5].map(off=>parseInt(fill.slice(off,off+2),16)):fill.match(/[0-9]+/g).map(Number);
      colorMap.set(fill,(255<<24)|(b<<16)|(g<<8)|r)
    }
    let col=colorMap.get(fill);
    for(let v of q){v[0]=(v[0]-x0)*ss;v[1]=(v[1]-y0)*ss;v[2]+=bias*.001}
    const [ax,ay,az]=q[0];
    for(let n=1;n<q.length-1;n++){
      const [bx,by,bz]=q[n],[dx,dy,dz]=q[n+1];
      const dd=(by-dy)*(ax-dx)+(dx-bx)*(ay-dy);if(Math.abs(dd)<.0001)continue;
      const x1=Math.max(0,Math.floor(Math.min(ax,bx,dx))),x2=Math.min(w-1,Math.ceil(Math.max(ax,bx,dx)));
      const y1=Math.max(0,Math.floor(Math.min(ay,by,dy))),y2=Math.min(h-1,Math.ceil(Math.max(ay,by,dy)));
      for(let yy=y1;yy<=y2;yy++){
        const e=yy+.5-dy;
        for(let xx=x1;xx<=x2;xx++){
          const k=xx+.5-dx;
          const u=((by-dy)*k+(dx-bx)*e)/dd;if(u<-.00001)continue;
          const v=((dy-ay)*k+(ax-dx)*e)/dd;if(v<-.00001||u+v>1.00001)continue;
          const depth=dz+(az-dz)*u+(bz-dz)*v,p=yy*w+xx;
          if(depth>zbuf[p]){zbuf[p]=depth;colors[p]=col}
        }
      }
    }
  }
  ctx.putImageData(pixels,0,0);c.drawImage(mesh,x0,y0,w/ss,h/ss);
  return pts
}
function attitude(s,cam){
  background();let cx=W*.49,cy=H*.52;
  const scale=Math.min(W/13,H/10.3)*cam.z;
  const view=basis(cam.lon,cam.lat);
  const size=Math.min(W,H);
  for(let rr of [.24,.373]){
    circle(cx,cy,size*rr,'#6c99bd2b');
    for(let i=0;i<120;i++){
      const a=i*TAU/120,d=[Math.cos(a),Math.sin(a)],t=size*rr;
      line(add([cx,cy],mul(d,t)),add([cx,cy],mul(d,t+(i%5?3:7))),i%5?'#81b6db2e':'#81b6db70')
    }
  }
  const pts=customShape?drawOBJ(cx,cy,scale,s,view):drawSatellite(cx,cy,scale,s,view,true);
  if(cam.detail){
    function arrow(a,b,co,title,dash){
      const v=add(b,mul(a,-1)),l=len(v);
      if(l<6)return;
      const u=unit(v),right=[-u[1],u[0]],tip=add(b,mul(u,-10));
      line(a,b,co,2,dash?[6,5]:[]);for(let sign of [-1,1])line(b,add(tip,mul(right,sign*4)),co,2);
      let p=add(b,mul(u,17));caption(title,p[0],p[1],co,'center',14)
    }
    const a=[cx,cy],l=(W<530?4.33:3.9)*scale;
    const nv=project(s.nadir,view);
    const nb=[cx+nv[0]*l,cy-nv[1]*l];
    arrow(a,nb,amber,'',true);
    const nd=add(nb,mul(a,-1)),v=unit(nd);
    if(len(nd)>20){const np=add(nb,mul(v,W<530?24:40));caption('Nadir',np[0],np[1],amber,'center',13)}
    s.axes.forEach((axis,i)=>{
      let b=pts(mul([[1,0,0],[0,1,0],[0,0,1]][i],i===0?5.64:i===1?3.72:3.14));
      arrow(a,b.slice(0,2),['#ff8f94','#86dfa7','#67c4ff'][i],['+X','+Y','+Z'][i])
    });circle(cx,cy,4,'white',true)
  }
}
