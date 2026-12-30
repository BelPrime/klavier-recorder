// Virtuelle Hände: Bewegung aus Noten mit Hand und Finger, gezeichnet von oben aus Sicht des Spielers.
const ease=p=>p<=0?0:p>=1?1:p*p*(3-2*p),OFF=[-1.95,-1,0,1,2.05];
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),mix=(a,b,p)=>a.map((x,i)=>x+(b[i]-x)*p),css=(c,a=1)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
function capsule(g,x1,y1,r1,x2,y2,r2){const a=Math.atan2(y2-y1,x2-x1),d=Math.hypot(x2-x1,y2-y1)||1,b=Math.acos(Math.max(-1,Math.min(1,(r1-r2)/d)));g.beginPath();g.arc(x1,y1,r1,a+b,a-b+2*Math.PI);g.arc(x2,y2,r2,a-b,a+b);g.closePath()}

export class Hands{
  constructor(notes){this.h=[0,1].map(hand=>{const groups=[],byF=[[],[],[],[],[]];
    for(const n of notes){if(n.hand!==hand||!n.finger)continue;const l=byF[n.finger-1],p=l.at(-1);if(p&&p.end>n.t-30)p.off=Math.max(p.t+20,n.t-30);l.push({t:n.t,end:n.end,off:n.end,n:n.n});
      const g=groups.at(-1);if(g&&n.t-g.t<=35){g.notes.push(n);g.end=Math.max(g.end,n.end)}else groups.push({t:n.t,end:n.end,notes:[n]})}
    return{groups,byF}})}
  // Lage der Hand in Vielfachen einer weißen Taste; x(n) liefert die Tastenmitte
  centre(h,t,x,kw,sg){const G=this.h[h].groups;if(!G.length)return null;const c=g=>g.key===kw&&g.x0===x(60)?g.c:(g.key=kw,g.x0=x(60),g.c=g.notes.reduce((s,n)=>s+x(n.n)-sg*OFF[n.finger-1]*kw,0)/g.notes.length);
    let lo=0,hi=G.length-1;while(lo<hi){const m=lo+hi+1>>1;G[m].t<=t?lo=m:hi=m-1}const a=G[lo],b=G[lo+1];if(!b||t<a.t)return c(a);
    const gap=b.t-a.t,dist=Math.abs(c(b)-c(a))/kw,dur=Math.min(gap*.92,120+dist*45),s=b.t-dur-Math.min(25,gap*.05);return c(a)+(c(b)-c(a))*ease((t-s)/dur)}
  fingers(h,t){const out=[];for(let f=0;f<5;f++){const l=this.h[h].byF[f];let lo=0,hi=l.length;while(lo<hi){const m=lo+hi>>1;l[m].t<=t?lo=m+1:hi=m}const w=[];
      for(const i of[lo-1,lo]){const n=l[i];if(!n)continue;const prev=l[i-1],lead=Math.min(170,Math.max(40,prev?n.t-prev.off:170)),v=t<n.t?ease((t-n.t+lead)/(lead-8)):1-ease((t-n.off)/140);if(v>0)w.push({n,v,down:t>=n.t-12&&t<n.off})}
      out.push(w)}return out}
  draw(g,r,t,look){const {keys,y,kh,w,h,u}=r,kw=keys.find(k=>k&&!k.b).w,xm=n=>{const k=keys[n];if(k)return k.x+k.w/2;return n<r.lo?-kw*3:w+kw*3};
    for(const H of[1,0]){const sg=H?-1:1,c0=this.centre(H,t,xm,kw,sg);if(c0===null)continue;const fs=this.fingers(H,t),base=hex(H?look.h2:look.h1),W=y+kh*.8;
      const ny=[.75,-.05,-.4,-.15,.45].map(o=>W+o*kw),tips=fs.map((l,f)=>{const nx=c0+sg*OFF[f]*kw;let sum=0,X=0,Y=0,down=0,n=null;for(const a of l){sum+=a.v;X+=a.v*xm(a.n.n);Y+=a.v*(keys[a.n.n]?.b?y+kh*.47:Math.min(y+kh*.9,ny[f]));if(a.down){down=1;n=a.n}}
        const s=Math.min(1,sum);return{x:nx*(1-s)+(sum?X/sum*s:0),y:ny[f]*(1-s)+(sum?Y/sum*s:0),down,n}});
      const act=tips.filter(p=>p.down),lift=Math.max(-kh*.22,Math.min(0,tips.slice(1).reduce((s,p,i)=>s+p.y-ny[i+1],0)/4*.8)),K=W+kw*2.9+lift; // Hand rückt für schwarze Tasten nach vorn
      const kn=[0,1,2,3,4].map(f=>f?{x:c0+sg*(f-2)*.86*kw+sg*.1*kw,y:K+[0,.12,0,.14,.45][f]*kw}:{x:c0-sg*1.35*kw,y:K+2.05*kw});
      const L=this.layer??=new OffscreenCanvas(1,1),lh=Math.ceil(h-y);if(L.width!==w||L.height!==lh){L.width=w;L.height=lh}const q=L.getContext('2d');q.setTransform(1,0,0,1,0,0);q.clearRect(0,0,w,lh);q.translate(0,-y);
      const edge=css(mix(base,[0,0,0],.45)),fill=css(base),lw=Math.max(1,kw*.055);q.lineJoin='round';q.lineWidth=lw*2;q.strokeStyle=edge;
      const palm=()=>{q.beginPath();const a=kn[1],e=kn[4],o=sg*kw;q.moveTo(a.x-o*.5,a.y);q.bezierCurveTo(a.x-o*.75,K+1.4*kw,c0-o*1.35,K+2.1*kw,c0-o*1.15,K+4*kw);q.lineTo(c0-o*1.05,K+9*kw);q.lineTo(c0+o*1.45,K+9*kw);q.lineTo(c0+o*1.5,K+4*kw);q.bezierCurveTo(c0+o*1.75,K+2.6*kw,e.x+o*.62,e.y+1.2*kw,e.x+o*.42,e.y);q.quadraticCurveTo(kn[2].x,K-.55*kw,a.x-o*.5,a.y);q.closePath()};
      // Daumen liegt unter der Hand, dann Handfläche, dann die Finger
      const finger=f=>{const a=kn[f],b=tips[f],R=(f===0?.46:f===4?.36:.42)*kw,T=(f===0?.38:f===4?.29:.33)*kw,bend=(f===0?-.5:(f-2)*.09)*sg*kw,mx=a.x+(b.x-a.x)*.52+bend,my=a.y+(b.y-a.y)*.52,M=(R+T)/2*1.02;
        for(const p of[0,1]){for(const s of[[a.x,a.y,R,mx,my,M],[mx,my,M,b.x,b.y+T,T]]){capsule(q,...s);if(p){q.fillStyle=fill;q.fill()}else q.stroke()}}
        const lg=q.createLinearGradient(b.x-T,0,b.x+T,0);lg.addColorStop(0,css([0,0,0],.12));lg.addColorStop(.45,css([255,255,255],.16));lg.addColorStop(1,css([0,0,0],.14));capsule(q,mx,my,M*.96,b.x,b.y+T,T*.96);q.fillStyle=lg;q.fill();
        q.fillStyle=css(mix(base,[255,255,255],.5),.9);q.beginPath();q.ellipse(b.x,b.y+T*.62,T*.56,T*.66,Math.atan2(b.x-mx,my-b.y),0,7);q.fill();
        q.strokeStyle=css(mix(base,[0,0,0],.35),.5);q.lineWidth=lw*.8;q.beginPath();q.arc(mx,my,M*.55,Math.PI*1.2,Math.PI*1.8);q.stroke();q.strokeStyle=edge;q.lineWidth=lw*2};
      finger(0);palm();q.stroke();q.fillStyle=fill;q.fill();const sh=q.createLinearGradient(0,K-kw,0,K+5*kw);sh.addColorStop(0,'rgba(255,255,255,.08)');sh.addColorStop(1,'rgba(0,0,0,.28)');q.fillStyle=sh;palm();q.fill();
      for(const f of[4,3,2,1])finger(f);
      g.save();g.globalAlpha=look.handAlpha;g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=9*u;g.shadowOffsetY=4*u;g.drawImage(L,0,y);g.restore();
      for(let f=0;f<5;f++){const p=tips[f],R=kw*.36;if(p.down&&keys[p.n.n]){const c=r.color({n:p.n.n,v:90,hand:H});g.fillStyle=css(c,.95);g.beginPath();g.arc(p.x,p.y+R*.9,R,0,7);g.fill()}
        if(look.fingers){const px=Math.max(8*u,R*1.45);g.font=`700 ${px}px "Segoe UI",system-ui,sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=p.down?'#0b1114':css(mix(base,[0,0,0],.72));g.fillText(f+1,p.x,p.y+R*.95);g.textBaseline='alphabetic'}}}}}
