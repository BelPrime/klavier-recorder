// Zeichnet Tastatur, Noten, Effekte und Hintergrund. Vorschau und Video-Export benutzen dieselbe Klasse.
export const LOOK={colors:'black',c1:'#74d6c2',c2:'#3fa7c4',split:60,style:'solid',radius:.35,glow:.35,seconds:3,
  fx:{sparks:true,flare:true,ring:false,smoke:false,beam:false},amount:.6,bg:'color',b1:'#10181c',b2:'#1c3038',dim:.45,lines:true,felt:'#c23a43',range:'all',sheet:false,sheetSize:.26,sheetDark:false,hands:false,fingers:false,h1:'#ecd3bd',h2:'#ecd3bd',handAlpha:.88};
export const PRESETS={
  'Klassisch':{},
  'Neon':{colors:'hands',c1:'#ff4fa3',c2:'#35c9ff',style:'neon',glow:.9,radius:.5,fx:{sparks:true,flare:true,ring:true,smoke:false,beam:true},amount:.7,bg:'gradient',b1:'#05050c',b2:'#17102e',lines:false,felt:'#35c9ff'},
  'Glut':{colors:'velocity',c1:'#ffd166',c2:'#e8352b',style:'gradient',glow:.6,radius:.3,fx:{sparks:true,flare:true,ring:false,smoke:true,beam:false},amount:.9,bg:'gradient',b1:'#0b0706',b2:'#2a0f0a',lines:false,felt:'#e8352b'},
  'Eis':{colors:'hands',c1:'#d6f4ff',c2:'#5aa9ff',style:'glass',glow:.5,radius:.6,fx:{sparks:true,flare:true,ring:true,smoke:true,beam:false},amount:.5,bg:'gradient',b1:'#071521',b2:'#123a55',lines:false,felt:'#d6f4ff'},
  'Regenbogen':{colors:'rainbow',style:'gradient',glow:.6,radius:.5,fx:{sparks:true,flare:true,ring:true,smoke:false,beam:false},amount:.7,bg:'color',b1:'#0c0d12',lines:true,felt:'#ffffff'},
  'Papier':{colors:'hands',c1:'#b3262e',c2:'#23466e',style:'solid',glow:0,radius:.2,fx:{sparks:false,flare:false,ring:true,smoke:false,beam:false},amount:.5,bg:'color',b1:'#eceae4',lines:true,felt:'#23466e'}};
export const preset=name=>({...LOOK,...PRESETS[name],fx:{...LOOK.fx,...PRESETS[name].fx}});

const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),css=(c,a=1)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
const mix=(a,b,p)=>a.map((x,i)=>x+(b[i]-x)*p),WHITE=[255,255,255],INK=[0,0,0];
const hsl=(h,s,l)=>{const f=n=>{const k=(n+h/30)%12;return 255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1)))};return[f(0),f(8),f(4)]};
const isBlack=n=>[1,3,6,8,10].includes(n%12),RAIN=Array.from({length:12},(_,i)=>hsl(i*30,.85,.62));
const dots=new Map();
function dot(c){const k=c.map(x=>x>>3).join();let d=dots.get(k);if(!d){d=new OffscreenCanvas(64,64);const g=d.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);
  r.addColorStop(0,css(c,1));r.addColorStop(.25,css(c,.55));r.addColorStop(.6,css(c,.12));r.addColorStop(1,css(c,0));g.fillStyle=r;g.fillRect(0,0,64,64);if(dots.size>400)dots.clear();dots.set(k,d)}return d}

export class Renderer{
  constructor(){this.look=LOOK;this.image=null;this.reset();this.seed=7}
  reset(){this.parts=[];this.hits=new Map();this.rings=[]}
  rnd(){this.seed=this.seed*16807%2147483647;return this.seed/2147483647}
  size(w,h,range){const hands=this.look.hands,k=w+'/'+h+'/'+range+hands;if(k===this.sized)return;this.sized=k;this.w=w;this.h=h;this.u=Math.min(w/1160,h/800);
    let[lo,hi]=range;const whites=[];for(let n=lo;n<=hi;n++)if(!isBlack(n))whites.push(n);
    const kw=w/whites.length;this.kh=Math.max(h*.08,Math.min(kw*6.2,h*.26));this.pad=hands?Math.min(kw*4.8,h*.16):0;this.y=h-this.kh-this.pad;this.top=0;this.keys=[];this.lo=lo;this.hi=hi;let x=0;
    for(let n=lo;n<=hi;n++)if(isBlack(n))this.keys[n]={x:x-kw*.29,w:kw*.58,b:true};else{this.keys[n]={x,w:kw,b:false};x+=kw}}
  color(n){const l=this.look,a=hex(l.c1),b=hex(l.c2);switch(l.colors){
    case'single':return a;case'rainbow':return RAIN[n.n%12];case'velocity':return mix(a,b,Math.max(0,Math.min(1,(n.v-25)/90)));
    case'hands':return(n.hand!==undefined?n.hand===0:n.track!==undefined&&this.tracks>1?n.track%2===0:n.n>=l.split)?a:b;
    default:return isBlack(n.n)?b:a}}
  hit(n){const k=this.keys?.[n.n];if(!k)return;const c=this.color(n),f=this.look.fx,x=k.x+k.w/2,p=.4+n.v/127;this.hits.set(n.n,{age:0,c,v:n.v});
    if(f.ring)this.rings.push({x,c,age:0,r:(26+30*p)*this.u*(1+this.look.amount)});
    if(f.sparks)this.sparks(x,k.w,c,Math.round((8+26*p)*this.look.amount*1.6),p)}
  sparks(x,w,c,n,p){const u=this.u;for(let i=0;i<n;i++){const a=-Math.PI/2+(this.rnd()-.5)*1.9,s=(90+260*this.rnd())*p*u;
    this.parts.push({x:x+(this.rnd()-.5)*w*.8,y:this.y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,age:0,life:.35+this.rnd()*.75,c,s:(1.2+this.rnd()*1.9)*u,g:420*u})}}
  step(dt,active){const f=this.look.fx,am=this.look.amount;
    for(const[n,a]of active){const k=this.keys[n];if(!k)continue;const x=k.x+k.w/2;
      if(f.sparks&&this.rnd()<dt*34*am)this.sparks(x,k.w,a.c,1,.75);
      if(f.smoke&&this.rnd()<dt*22*am)this.parts.push({x:x+(this.rnd()-.5)*k.w,y:this.y,vx:(this.rnd()-.5)*26*this.u,vy:-(35+50*this.rnd())*this.u,age:0,life:1.4+this.rnd()*1.4,c:a.c,s:(12+14*this.rnd())*this.u,g:0,smoke:true})}
    for(const p of this.parts){p.age+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.g*dt;if(p.smoke)p.vx+=Math.sin(p.age*3+p.s)*18*this.u*dt}
    this.parts=this.parts.filter(p=>p.age<p.life&&(p.smoke||p.y<this.y+4*this.u));if(this.parts.length>2500)this.parts.splice(0,this.parts.length-2500);
    for(const r of this.rings)r.age+=dt;this.rings=this.rings.filter(r=>r.age<.6);
    for(const[n,h]of this.hits){h.age+=dt;if(h.age>.5&&!active.has(n))this.hits.delete(n)}}

  // notes: Liste {n,v,t,end}; t: aktuelle Zeit in ms; rising: Live-Ansicht, Noten steigen auf
  draw(g,{notes,t,dt,rising=false,held=[],running=true,score=null,hands=null,learn=null}){
    this.top=score?Math.round(this.h*this.look.sheetSize):0;
    const l=this.look,{w,h,y,u}=this,active=new Map(),top0=this.top,pps=(y-top0)/(l.seconds*1000);this.tracks=0;
    if(l.colors==='hands')for(const n of notes)if((n.track||0)+1>this.tracks)this.tracks=(n.track||0)+1;
    g.globalCompositeOperation='source-over';g.globalAlpha=1;this.background(g);
    const light=l.bg!=='image'&&hex(l.b1).reduce((a,b)=>a+b)>380,vis=[];
    for(const n of notes){if(!this.keys[n.n])continue;
      if(rising){const e=n.end??t;if(e<t-l.seconds*1000)continue;vis.push([n,y-(t-n.t)*pps,y-(t-e)*pps]);if(n.end==null)active.set(n.n,{c:this.color(n)})}
      else{if(n.t>t+l.seconds*1000)break;if(n.end<t)continue;vis.push([n,y-(n.end-t)*pps,y-(n.t-t)*pps]);if(n.t<=t&&running)active.set(n.n,{c:this.color(n)})}}
    for(const n of held)if(this.keys[n.n])active.set(n.n,{c:this.color(n)});
    if(learn){active.clear();for(const n of held)if(this.keys[n.n])active.set(n.n,{c:this.color(n)})}
    if(dt)this.step(dt,active);
    if(learn){for(const n of learn.need)active.set(n.n,{c:this.color(n)});for(const n of learn.wrong)if(this.keys[n])active.set(n,{c:[232,60,70]})}
    g.save();g.beginPath();g.rect(0,top0,w,y-top0);g.clip();
    const blend=light?'source-over':'lighter';
    if(l.fx.beam){g.globalCompositeOperation=blend;for(const[n,a]of active){const k=this.keys[n],gr=g.createLinearGradient(0,y,0,top0+(y-top0)*.12);gr.addColorStop(0,css(a.c,.34*l.amount+.08));gr.addColorStop(1,css(a.c,0));g.fillStyle=gr;g.fillRect(k.x-k.w*.15,0,k.w*1.3,y)}g.globalCompositeOperation='source-over'}
    for(const b of [false,true])for(const[n,top,bot]of vis)if(this.keys[n.n].b===b)this.bar(g,n,top,bot,active.has(n.n)&&bot>=y-1);
    if(l.fingers&&!rising)for(const[n,top,bot]of vis)if(n.finger)this.number(g,n,Math.max(top,top0),Math.min(bot,y));
    g.globalCompositeOperation=blend;
    for(const p of this.parts){const a=1-p.age/p.life;if(p.smoke){const s=p.s*(1+p.age*1.6);g.globalAlpha=a*Math.min(1,p.age*4)*.17;g.drawImage(dot(p.c),p.x-s,p.y-s,s*2,s*2)}
      else{const s=p.s*3.2;g.globalAlpha=a;g.drawImage(dot(p.c),p.x-s,p.y-s,s*2,s*2);g.globalAlpha=a*.9;g.fillStyle=light?css(p.c):css(mix(p.c,WHITE,.65));g.fillRect(p.x-p.s/2,p.y-p.s/2,p.s,p.s)}}
    g.globalAlpha=1;
    for(const r of this.rings){const p=r.age/.6,q=1-(1-p)**3;g.strokeStyle=css(r.c,(1-p)*.85);g.lineWidth=(3.2*(1-p)+.6)*u;g.beginPath();g.ellipse(r.x,y,r.r*q*1.5+1,r.r*q+1,0,Math.PI,2*Math.PI);g.stroke()}
    g.restore();
    if(score)score.draw(g,w,top0,t,{dark:l.sheetDark,accent:l.felt,u,color:m=>{const c=this.color(m),b=c[0]*.3+c[1]*.59+c[2]*.11;return css(!l.sheetDark&&b>120?mix(c,INK,1-120/b):l.sheetDark&&b<110?mix(c,WHITE,.4):c)}});
    this.keyboard(g,active);if(hands&&l.hands)hands.draw(g,this,t,l);
    if(l.fx.flare){g.globalCompositeOperation=blend;for(const[n,hh]of this.hits){const k=this.keys[n];if(!k)continue;const on=active.has(n),e=Math.exp(-hh.age*7),s=(on?.5:0)+e*(on?.9:.6);
        const rx=(k.w*.9+34*u*s)*(1+l.amount*.6),ry=(12+22*s)*u*(1+l.amount*.6);g.globalAlpha=Math.min(1,s*(.45+l.amount*.5));g.drawImage(dot(hh.c),k.x+k.w/2-rx,y-ry,rx*2,ry*2);
        if(!light){g.globalAlpha*=.8;g.drawImage(dot(WHITE),k.x+k.w/2-rx*.5,y-ry*.45,rx,ry*.9)}}
      g.globalAlpha=1;g.globalCompositeOperation='source-over'}}
  background(g){const l=this.look,{w,h,y}=this;
    if(l.bg==='image'&&this.image){const s=Math.max(w/this.image.width,h/this.image.height),a=this.image.width*s,b=this.image.height*s;g.drawImage(this.image,(w-a)/2,(h-b)/2,a,b);g.fillStyle=`rgba(0,0,0,${l.dim})`;g.fillRect(0,0,w,h)}
    else if(l.bg==='gradient'){const gr=g.createLinearGradient(0,0,0,y);gr.addColorStop(0,l.b1);gr.addColorStop(1,l.b2);g.fillStyle=gr;g.fillRect(0,0,w,h)}
    else{g.fillStyle=l.b1;g.fillRect(0,0,w,h)}
    if(l.lines){const c=l.bg!=='image'&&hex(l.b1).reduce((a,b)=>a+b)>380?INK:WHITE;for(let n=this.lo;n<=this.hi;n++)if(n%12===0||n%12===5){g.fillStyle=css(c,n%12?.05:.13);g.fillRect(Math.round(this.keys[n].x),0,Math.max(1,this.u),y)}}}
  bar(g,n,top,bot,on){const l=this.look,k=this.keys[n.n],u=this.u,pad=Math.min(1.2*u,k.w*.08),x=k.x+pad,w=k.w-2*pad,y=Math.max(top,-40*u),h=Math.max(4*u,Math.min(bot,this.y+30*u)-y)-1.5*u;
    let c=this.color(n);if(l.colors!=='velocity')c=mix(mix(c,INK,.22),c,Math.min(1,n.v/90));if(on)c=mix(c,WHITE,.28);
    const r=Math.min(w/2,h/2,w*l.radius);g.beginPath();g.roundRect(x,y,w,h,r);
    if(l.glow>0){g.shadowColor=css(c,.9);g.shadowBlur=(on?34:18)*l.glow*u}
    switch(l.style){
      case'gradient':{const gr=g.createLinearGradient(0,y,0,y+h);gr.addColorStop(0,css(mix(c,INK,.45)));gr.addColorStop(1,css(mix(c,WHITE,.18)));g.fillStyle=gr;g.fill();break}
      case'glass':g.fillStyle=css(c,.3);g.fill();g.shadowBlur=0;g.strokeStyle=css(mix(c,WHITE,.35),.95);g.lineWidth=1.5*u;g.stroke();g.fillStyle=css(WHITE,.28);g.beginPath();g.roundRect(x+w*.16,y+r*.6+2*u,w*.2,Math.max(0,h-r*1.2-4*u),w*.1);g.fill();break;
      case'neon':g.fillStyle=css(mix(c,INK,.72),.85);g.fill();g.strokeStyle=css(mix(c,WHITE,on?.6:.15));g.lineWidth=2.4*u;g.stroke();break;
      default:g.fillStyle=css(c);g.fill()}
    g.shadowBlur=0;g.shadowColor='transparent'}
  number(g,n,top,bot){const k=this.keys[n.n],u=this.u,s=Math.max(9*u,Math.min(k.w*.82,22*u)),x=k.x+k.w/2,y=Math.max(Math.min(bot-s*.62,bot-2*u),top+Math.min(s*.6,(bot-top)/2)); // Zahl unten im Balken
    g.font=`700 ${s}px "Segoe UI",system-ui,sans-serif`;g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';const c=this.color(n),dark=c[0]*.3+c[1]*.59+c[2]*.11>120&&!['neon','glass'].includes(this.look.style);
    g.lineWidth=s*.22;g.strokeStyle=dark?css(mix(c,WHITE,.35),.9):'rgba(0,0,0,.6)';g.strokeText(n.finger,x,y);g.fillStyle=dark?'#0b1114':'#fff';g.fillText(n.finger,x,y);g.textBaseline='alphabetic'}
  keyboard(g,active){const l=this.look,{y,h,kh,u}=this;g.fillStyle='#0b0d0e';g.fillRect(0,y,this.w,kh+this.pad);if(this.pad){const gr=g.createLinearGradient(0,y+kh,0,h);gr.addColorStop(0,'#05080a');gr.addColorStop(.25,'#1b2429');gr.addColorStop(1,'#121a1e');g.fillStyle=gr;g.fillRect(0,y+kh,this.w,this.pad)}
    for(const b of [false,true])for(let n=this.lo;n<=this.hi;n++){const k=this.keys[n];if(k.b!==b)continue;const a=active.get(n);
      const H=b?kh*.63:kh-2*u,x=b?k.x:k.x+.5*u,w=b?k.w:k.w-1*u;g.beginPath();g.roundRect(x,y,w,H,[0,0,(b?3:4)*u,(b?3:4)*u]);
      if(a){const gr=g.createLinearGradient(0,y,0,y+H);gr.addColorStop(0,css(mix(a.c,WHITE,.25)));gr.addColorStop(1,css(b?mix(a.c,INK,.25):a.c));g.fillStyle=gr}else g.fillStyle=b?'#1a1c1e':'#f1f0ea';g.fill();
      if(!b&&n%12===0&&k.w>13*u){g.fillStyle=a?'#10181c':'#5b6669';g.font=`${11*u}px "Segoe UI",system-ui,sans-serif`;g.textAlign='center';g.fillText('C'+(n/12-1),k.x+k.w/2,y+kh-9*u)}}
    g.fillStyle=l.felt;g.fillRect(0,y-2*u,this.w,4*u)}}
export function rangeOf(notes,mode){if(mode!=='played'||!notes.length)return[21,108];
  let lo=127,hi=0;for(const n of notes){lo=Math.min(lo,n.n);hi=Math.max(hi,n.n)}
  lo=Math.max(21,lo-3);hi=Math.min(108,hi+3);while(hi-lo<35){if(lo>21)lo--;if(hi<108)hi++}
  while(isBlack(lo)||(lo%12!==0&&lo%12!==5&&lo>21))lo--;while(isBlack(hi)||(hi%12!==4&&hi%12!==11&&hi<108))hi++;return[lo,hi]}
