// Virtuelle Hände: starre Handfläche, Finger mit festen Knochenlängen und Gelenken, von oben gesehen.
// Alle Maße in Breiten einer weißen Taste (2,35 cm). x nach rechts, y ab der Vorderkante der Tasten zum Spieler hin.
// Im Handsystem liegt der Ursprung am Grundgelenk des Mittelfingers, +x zeigt zum kleinen Finger (linke Hand gespiegelt).
const css=(c,a=1)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`,hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),mix=(a,b,p)=>a.map((x,i)=>x+(b[i]-x)*p);
const clamp=(x,a,b)=>x<a?a:x>b?b:x,ease=p=>p<=0?0:p>=1?1:p*p*p*(10-15*p+6*p*p); // ruckfreie Bewegung
const Z=1; // Höhe der Grundgelenke über den Tasten
// b Grundgelenk, l Glieder, tip Ruhelage der Spitze, a Grenzen für das Spreizen, r Dicke
export const F=[
  {b:[-.95,3.3],l:[1.9,1.55,1.25],tip:[-1.95,-.6],a:[-1,.7],r:[.52,.42,.4,.35]},
  {b:[-.95,.12],l:[1.6,.92,.72],tip:[-1,-2.3],a:[-.55,.35],r:[.44,.4,.36,.31]},
  {b:[0,0],l:[1.78,1.06,.78],tip:[0,-2.6],a:[-.35,.35],r:[.45,.41,.37,.32]},
  {b:[.9,.16],l:[1.64,1,.76],tip:[1,-2.3],a:[-.35,.45],r:[.43,.39,.35,.3]},
  {b:[1.7,.6],l:[1.28,.74,.66],tip:[2.02,-1.4],a:[-.3,.85],r:[.38,.33,.3,.26]}];
const BEND=[.8,1.75]; // stärkste Beugung: Daumen, Finger
function chain(f,q){const[a,b,c]=F[f].l,k=f?1.55:1.7,x=a+b*Math.cos(q)+c*Math.cos(k*q),y=b*Math.sin(q)+c*Math.sin(k*q);return[Math.hypot(x,y),Math.atan2(y,x)]}
for(let f=0;f<5;f++){const o=F[f],z=f?Z:0,s=o.l[0]+o.l[1]+o.l[2],dx=o.tip[0]-o.b[0],dy=o.tip[1]-o.b[1];o.max=Math.sqrt((s*.99)**2-z*z);o.min=Math.sqrt(Math.max(.2,chain(f,BEND[f?1:0])[0]**2-z*z));o.a0=Math.atan2(dx,-dy);o.d0=Math.hypot(dx,dy)}
// Nächste erreichbare Fingerstellung (Winkel, Abstand) zu einem Punkt im Handsystem
function reach(f,x,y){const o=F[f],dx=x-o.b[0],dy=y-o.b[1],a=clamp(Math.atan2(dx,-dy),o.a[0],o.a[1]),d=clamp(Math.hypot(dx,dy),o.min,o.max);return[a,d,Math.hypot(o.b[0]+Math.sin(a)*d-x,o.b[1]-Math.cos(a)*d-y)]}
// Gelenkpunkte im Handsystem; die Glieder behalten ihre Länge, gebeugte Finger wirken von oben kürzer
export function joints(f,a,d){const o=F[f],z=f?Z:0,D=Math.hypot(d,z);let lo=0,hi=BEND[f?1:0];for(let i=0;i<16;i++){const m=(lo+hi)/2;chain(f,m)[0]>D?lo=m:hi=m}
  const q=(lo+hi)/2,phi=chain(f,q)[1],out=[[...o.b,z]];let[x,y,h]=out[0];
  if(f){let e=phi-Math.atan2(z,d);for(const[i,b]of[0,q,.55*q].entries()){e-=b;x+=Math.sin(a)*Math.cos(e)*o.l[i];y-=Math.cos(a)*Math.cos(e)*o.l[i];h+=Math.sin(e)*o.l[i];out.push([x,y,h])}}
  else{let e=a-phi;for(const[i,b]of[0,q,.7*q].entries()){e+=b;x+=Math.sin(e)*o.l[i];y-=Math.cos(e)*o.l[i];out.push([x,y,0])}}
  return out}
const BLACK=[1,3,6,8,10],WHITE=[0,1,1,2,2,3,4,4,5,5,6,6],isB=n=>BLACK.includes(n%12);
export const keyX=n=>Math.floor(n/12)*7+WHITE[n%12]+(isB(n)?0:.5);
const toLocal=(p,sg,x,y)=>{const c=Math.cos(p.a),s=Math.sin(p.a),dx=sg*(x-p.x),dy=y-p.y;return[c*dx+s*dy,-s*dx+c*dy]},toWorld=(p,sg,x,y)=>{const c=Math.cos(p.a),s=Math.sin(p.a);return[p.x+sg*(c*x-s*y),p.y+s*x+c*y]};

export class Hands{
  constructor(notes){this.h=[0,1].map(hand=>{const groups=[],byF=[[],[],[],[],[]];
    for(const o of notes){if(o.hand!==hand||!o.finger)continue;const n={t:o.t,end:o.end,off:o.end,n:o.n,f:o.finger-1,x:keyX(o.n),b:isB(o.n),y:-1.2},l=byF[n.f],p=l.at(-1);
      if(p&&p.end>n.t-40)p.off=Math.max(p.t+20,n.t-40);l.push(n);const g=groups.at(-1);if(g&&n.t-g.t<=35)g.notes.push(n);else groups.push({t:n.t,notes:[n]})}
    return{groups,byF,sg:hand?-1:1}});this.ratio=0}
  // Handstellung für jeden Anschlag: bequem, alle Finger auf ihren Tasten, möglichst wenig Bewegung
  solve(ratio){if(this.ratio===ratio)return;this.ratio=ratio;const zone=b=>b?[-.37*ratio-1.1,-.37*ratio-.3]:[-Math.min(1.9,.34*ratio),-.35];
    for(const{groups,sg}of this.h){let prev=null,held=[];
      for(let i=0;i<groups.length;i++){const g=groups[i],nx=groups[i+1];held=held.filter(n=>n.off>g.t+60&&!g.notes.some(m=>m.f===n.f));const act=[...g.notes.map(n=>[n,1]),...held.map(n=>[n,.8])],used=new Set(act.map(a=>a[0].f));
        if(nx&&nx.t-g.t<700)for(const n of nx.notes)if(!used.has(n.f))act.push([n,.12]); // schon an die nächsten Tasten denken
        if(i)for(const n of groups[i-1].notes)if(n.off>g.t-90&&!act.some(a=>a[0].f===n.f))act.push([n,.45]); // gebunden: der vorige Finger bleibt, der Daumen setzt unter
        const at=(p,n)=>{const r=toWorld(p,sg,...F[n.f].tip),z=zone(n.b);return[n.x,clamp(r[1],z[0],z[1])]};
        const cost=p=>{let c=3*p.a*p.a+.03*(p.y-1.05)**2;if(prev)c+=.05*((p.x-prev.x)**2+(p.y-prev.y)**2)+.3*(p.a-prev.a)**2;
          for(const[n,w]of act){const v=toLocal(p,sg,...at(p,n)),o=F[n.f],r=reach(n.f,...v)[2];c+=w*(.25*(v[0]-o.tip[0])**2+.12*(v[1]-o.tip[1])**2+40*r*r)}return c};
        let sx=0,sw=0;for(const[n,w]of act){sx+=w*(n.x-sg*F[n.f].tip[0]);sw+=w}
        let p={x:sx/sw,y:prev?.y??1.05,a:prev?.a??0},c=cost(p);
        for(let s=.6;s>.015;s/=2)for(let k=0;k<6;k++){let better=false;for(const[q,m]of[['x',1],['y',1],['a',.3]])for(const d of[s*m,-s*m]){const o={...p,[q]:p[q]+d};if(q==='a'&&Math.abs(o.a)>.45)continue;const e=cost(o);if(e<c){p=o;c=e;better=true}}if(!better)break}
        g.pose=prev=p;for(const n of g.notes)n.y=at(p,n)[1];held.push(...g.notes)}}}
  raw(h,t){const G=this.h[h].groups;let lo=0,hi=G.length-1;while(lo<hi){const m=lo+hi+1>>1;G[m].t<=t?lo=m:hi=m-1}const a=G[lo],b=G[lo+1],p=a.pose;if(!b||t<a.t)return p;
    const q=b.pose,gap=b.t-a.t,dur=Math.min(gap*.6,180+75*Math.hypot(q.x-p.x,q.y-p.y)),e=ease((t-(b.t-Math.min(20,gap*.05)-dur))/dur);return{x:p.x+(q.x-p.x)*e,y:p.y+(q.y-p.y)*e,a:p.a+(q.a-p.a)*e}}
  pose(h,t){const o={x:0,y:0,a:0};for(const[d,w]of[[-45,.12],[-22,.23],[0,.3],[22,.23],[45,.12]]){const p=this.raw(h,t+d);o.x+=w*p.x;o.y+=w*p.y;o.a+=w*p.a}return o} // glättet schnelle Läufe
  // Stellung einer Hand zur Zeit t: Gelenke jedes Fingers im Handsystem
  at(h,t,ratio){const H=this.h[h];if(!H.groups.length)return null;this.solve(ratio);const p=this.pose(h,t),st=[];
    for(let f=0;f<5;f++){const o=F[f],l=H.byF[f];let lo=0,hi=l.length;while(lo<hi){const m=lo+hi>>1;l[m].t<=t?lo=m+1:hi=m}let sum=0,A=0,D=0,down=null,lift=0;
      for(const i of[lo-1,lo]){const n=l[i];if(!n)continue;const pr=l[i-1],lead=Math.min(190,Math.max(45,pr?n.t-pr.off:190)),tail=170;let v=t<n.t?ease((t-n.t+lead)/(lead-6)):1-ease((t-n.off)/tail);if(v<=0)continue;
        const r=reach(f,...toLocal(p,H.sg,n.x,n.y));v*=1-ease((r[2]-.15)/1.2); // zu weit weg: Finger bleibt locker, bis die Hand da ist
        sum+=v;A+=v*r[0];D+=v*r[1];if(t<n.t)lift=Math.max(lift,Math.sin(Math.PI*clamp((t-n.t+lead)/lead,0,1)));if(t>=n.t-10&&t<n.off&&r[2]<.5)down=n}
      const s=Math.min(1,sum);st.push({s,a:sum?A/sum:o.a0,d:sum?D/sum:o.d0,down,lift:down?0:lift})}
    // Finger ohne Aufgabe gehen mit ihren Nachbarn mit
    const dev=st.map((q,f)=>[q.s*(q.a-F[f].a0),q.s*(q.d-F[f].d0)]);
    const out=st.map((q,f)=>{const o=F[f];let a=dev[f][0],d=dev[f][1];if(f&&q.s<1){let x=0,y=0,w=0;for(let j=1;j<5;j++)if(j!==f){const k=.5**(Math.abs(j-f)-1);w+=k*st[j].s;x+=k*dev[j][0];y+=k*dev[j][1]}const m=(1-q.s)*.5/Math.max(1,w);a+=m*x;d+=m*y}
      return{a:clamp(o.a0+a,o.a[0],o.a[1]),d:clamp(o.d0+d-.12*q.lift,o.min,o.max),down:q.down,s:q.s,lift:q.lift}});
    // Nebeneinander liegende Fingerspitzen überschneiden sich nicht
    const tx=f=>F[f].b[0]+Math.sin(out[f].a)*out[f].d;for(let k=0;k<2;k++)for(let f=1;f<4;f++){const m=.66-(tx(f+1)-tx(f));if(m>0){const u=(1-out[f].s)+.001,v=(1-out[f+1].s)+.001;for(const[i,x]of[[f,-m*u/(u+v)],[f+1,m*v/(u+v)]])if(out[i].s<.98)out[i].a=clamp(out[i].a+x/out[i].d,F[i].a[0],F[i].a[1])}}
    return{pose:p,sg:H.sg,fingers:out.map((q,f)=>({...q,j:joints(f,q.a,q.d)}))}}
  draw(g,r,t,look){const{keys,y,kh,w,h}=r,kw=keys.find(k=>k&&!k.b).w,ox=keys[r.lo].x-kw*Math.floor(keyX(r.lo)),oy=y+kh,ratio=Math.round(kh/kw*4)/4;
    for(const H of[1,0]){const s=this.at(H,t,ratio);if(!s)continue;const base=hex(H?look.h2:look.h1),P=(x,v)=>{const q=toWorld(s.pose,s.sg,x,v);return[ox+kw*q[0],oy+kw*q[1]]};
      const L=this.layer??=new OffscreenCanvas(1,1),lh=Math.ceil(h-y);if(L.width!==w||L.height!==lh){L.width=w;L.height=lh}const q=L.getContext('2d');q.setTransform(1,0,0,1,0,0);q.clearRect(0,0,w,lh);q.translate(0,-y);q.lineJoin=q.lineCap='round';
      const edge=css(mix(base,[45,20,15],.62)),lw=Math.max(1,kw*.05),skin=css(base),fs=s.fingers.map((f,i)=>({...f,p:f.j.map(v=>P(v[0],v[1])),r:F[i].r.map((x,k)=>x*kw*(1+.05*f.j[k][2]+(k===3?.08*f.lift:0)))}));
      const seg=(a,ra,b,rb)=>{const d=Math.hypot(b[0]-a[0],b[1]-a[1])||1,A=Math.atan2(b[1]-a[1],b[0]-a[0]),B=Math.acos(clamp((ra-rb)/d,-1,1));q.beginPath();q.arc(...a,ra,A+B,A-B+2*Math.PI);q.arc(...b,rb,A-B,A+B);q.closePath()};
      const finger=(i,phases=[0,1])=>{const{p,r}=fs[i],tip=p[3],pre=p[2],end=[tip[0],tip[1]];
        for(const fill of phases)for(let k=0;k<3;k++){seg(p[k],r[k],k===2?end:p[k+1],r[k+1]);if(fill){q.fillStyle=skin;q.fill()}else{q.strokeStyle=edge;q.lineWidth=lw*2;q.stroke()}}
        if(!phases.includes(1))return;
        // Rundung: Licht in der Mitte, Schatten an den Seiten
        for(let k=0;k<3;k++){const a=p[k],b=p[k+1],n=Math.atan2(b[1]-a[1],b[0]-a[0])+Math.PI/2,R=r[k+1],G=q.createLinearGradient(b[0]-Math.cos(n)*R,b[1]-Math.sin(n)*R,b[0]+Math.cos(n)*R,b[1]+Math.sin(n)*R);G.addColorStop(0,'rgba(70,30,20,.2)');G.addColorStop(.4,'rgba(255,255,255,.1)');G.addColorStop(1,'rgba(70,30,20,.2)');seg(a,r[k]*.98,b,R*.98);q.fillStyle=G;q.fill()}
        const dir=Math.atan2(tip[1]-pre[1],tip[0]-pre[0]);
        q.strokeStyle='rgba(80,35,25,.32)';q.lineWidth=lw*.8;for(const k of i?[1,2]:[2]){const c=p[k],n=Math.atan2(p[k+1][1]-p[k-1][1],p[k+1][0]-p[k-1][0]);for(const o of[-.09,.09]){q.beginPath();q.ellipse(c[0]+Math.cos(n)*o*kw,c[1]+Math.sin(n)*o*kw,r[k]*.12,r[k]*.55,n,-1.3,1.3);q.stroke()}}
        const R=r[3];q.fillStyle=css(mix(base,[255,235,230],.6),.95);q.strokeStyle='rgba(80,35,25,.25)';q.beginPath();q.ellipse(tip[0]+Math.cos(dir)*R*.3,tip[1]+Math.sin(dir)*R*.3,R*.62,R*.56,dir,0,7);q.fill();q.stroke()};
      const palm=()=>{const[ix,mi,ri,pi]=[1,2,3,4].map(i=>F[i].b),T=s.fingers[0].j,wx=T[0][0]+(T[1][0]-T[0][0])*.62,wy=T[0][1]+(T[1][1]-T[0][1])*.62,c=(...v)=>v.flatMap(e=>P(...e));q.beginPath();q.moveTo(...P(ix[0]-.42,ix[1]));
        q.bezierCurveTo(...c([ix[0]-.5,1],[Math.min(-1.15,wx+.45),wy-.75],[Math.min(-1.2,wx),wy]));q.bezierCurveTo(...c([Math.min(-1.3,wx+.1),wy+.45],[-1.52,3.5],[-1.36,4.4]));q.bezierCurveTo(...c([-1.15,5.2],[-1.25,7],[-1.45,10]));q.lineTo(...P(1.75,10));q.bezierCurveTo(...c([1.6,7],[1.45,5.4],[1.6,4.4]));q.bezierCurveTo(...c([1.95,3],[2.2,1.8],[pi[0]+.37,pi[1]]));
        q.quadraticCurveTo(...c([pi[0]-.1,pi[1]-.42],[(ri[0]+pi[0])/2,.2]));q.quadraticCurveTo(...c([ri[0],-.3],[(mi[0]+ri[0])/2,-.18]));q.quadraticCurveTo(...c([0,-.48],[(mi[0]+ix[0])/2,-.2]));q.quadraticCurveTo(...c([ix[0]-.05,-.36],[ix[0]-.42,ix[1]]));q.closePath()};
      const mark=(g,i)=>{const f=fs[i],p=f.p[3],R=f.r[3];if(f.down){g.fillStyle=css(r.color({n:f.down.n,v:90,hand:H}),.95);g.beginPath();g.arc(...p,R*.95,0,7);g.fill()}
        if(look.fingers){const px=Math.max(8*r.u,R*1.5);g.font=`700 ${px}px "Segoe UI",system-ui,sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=f.down?'#0b1114':css(mix(base,[0,0,0],.75));g.fillText(i+1,p[0],p[1]+px*.05);g.textBaseline='alphabetic'}};
      finger(0,[0]);palm();q.strokeStyle=edge;q.lineWidth=lw*2;q.stroke();finger(0,[1]);mark(q,0);for(const i of[4,3,2,1])finger(i);palm();q.fillStyle=skin;q.fill();
      const sh=q.createLinearGradient(...P(0,-.3),...P(0,6));sh.addColorStop(0,'rgba(255,255,255,.07)');sh.addColorStop(1,'rgba(60,25,15,.35)');q.fillStyle=sh;q.fill();
      for(let i=1;i<5;i++){const b=F[i].b,c=P(...b),G=q.createRadialGradient(...c,0,...c,kw*.5);G.addColorStop(0,'rgba(255,255,255,.16)');G.addColorStop(1,'rgba(255,255,255,0)');q.fillStyle=G;q.fillRect(c[0]-kw,c[1]-kw,kw*2,kw*2);
        q.strokeStyle='rgba(80,35,25,.13)';q.lineWidth=lw*1.6;q.beginPath();q.moveTo(...P(b[0]*.94,b[1]+.55));q.lineTo(...P(b[0]*.55,b[1]+2.6));q.stroke()}
      g.save();g.globalAlpha=look.handAlpha;g.shadowColor='rgba(0,0,0,.5)';g.shadowBlur=kw*.4;g.shadowOffsetY=kw*.16;g.drawImage(L,0,y);g.restore();
      g.save();g.globalAlpha=1;for(const i of[1,2,3,4])mark(g,i);g.restore()}}}
