import test from 'node:test';import assert from 'node:assert';
import {writeMid,readMid,demo,toNotes,finish} from '../app/js/midi.js';
import {transcribe} from '../app/js/notation.js';
import {createRequire} from 'node:module';
import {rangeOf} from '../app/js/visual.js';
import {plan} from '../app/js/fingering.js';
import {Hands,F,keyX} from '../app/js/hands.js';
test('MIDI hin und zurück',()=>{const d=demo(),r=readMid(writeMid(d));assert.deepEqual(toNotes(r.events,0).map(n=>[n.n,n.v,Math.round(n.t),Math.round(n.end),n.track]),toNotes(d.events,0).map(n=>[n.n,n.v,Math.round(n.t),Math.round(n.end),n.track]))});
test('MIDI mit Tempowechsel und Running Status',()=>{
  const trk=[0,0xff,0x51,3,0x07,0xa1,0x20, 0,0x90,60,64, 96,60,0, 0,0xff,0x51,3,0x0f,0x42,0x40, 0,62,64, 96,62,0, 0,0xff,0x2f,0];
  const f=new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,trk.length,...trk]);
  assert.deepEqual(toNotes(readMid(f).events,0).map(n=>[n.n,n.t,n.end]),[[60,0,500],[62,500,1500]])});
test('Kaputte Dateien werden abgelehnt',()=>{assert.throws(()=>readMid(new Uint8Array(20)));assert.throws(()=>finish([]))});
test('Ausschnitt beginnt und endet auf weißen Tasten',()=>{for(let n=21;n<=108;n++){const[a,b]=rangeOf([{n}],'played');assert(a<=n&&b>=n&&a>=21&&b<=108&&b-a>=35);for(const k of[a,b])assert(![1,3,6,8,10].includes(k%12))}});
test('Nur kurze Notenzeilen werden verlängert',()=>{const {extendShort,staves,toPdf}=createRequire(import.meta.url)('../src/notenblatt.cjs');
  const page=(...ends)=>{const w=1000,h=100+ends.length*200,px=new Uint8Array(w*h);ends.forEach((e,i)=>{for(let l=0;l<5;l++)px.fill(1,(100+i*200+l*20)*w+50,(100+i*200+l*20)*w+e)});return{w,h,px}};
  const a=page(950,250),b=page(950,900),copy=b.px.slice();assert.equal(extendShort([a,b]),1);assert.deepEqual(b.px,copy);assert(staves(a).every(s=>s.b-s.a>850));assert.equal(extendShort([a,b]),0);
  assert.equal(toPdf([a]).subarray(0,8).toString(),'%PDF-1.4')});
const written=r=>[...r.xml.matchAll(/<note id[^>]*>(?:<chord\/>)?<pitch><step>(.)<\/step>(?:<alter>(.*?)<\/alter>)?<octave>(.)<\/octave><\/pitch><duration>(\d+)/g)].map(m=>m[1]+(m[2]||'')+m[3]+':'+m[4]).join(' ');
test('Freies Spiel ergibt dieselben Noten wie das Original',()=>{
  const d=demo(),clean=transcribe({...d,name:'a'});let s=5;const r=()=>(s=s*16807%2147483647)/2147483647-.5,w=t=>(t-240*Math.cos(t/4000)+240)*1.13;
  const ev=d.events.map(e=>[Math.max(0,w(e[0])+(e[1]===0x90?r()*30:-20+r()*8)),e[1],e[2],e[3]]).sort((a,b)=>a[0]-b[0]),h=transcribe({name:'b',events:ev,duration:w(d.duration)});
  assert.equal(clean.bpm,125);assert.equal(clean.played.length,8);assert.equal(written(h),written(clean))});
test('Takte sind vollständig, auch mit Triolen und 6/8',()=>{let s=3;const r=()=>(s=s*16807%2147483647)/2147483647;
  for(const meter of['4/4','3/4','6/8','2/4'])for(let k=0;k<25;k++){const ev=[];let t=0;while(t<16000){const n=36+Math.floor(r()*50),d=[125,167,250,333,500,750,1000,2100][Math.floor(r()*8)];ev.push([t,0x90,n,80],[t+d*(.6+r()*.9),0x80,n,0]);if(r()>.3)t+=d}
    const x=transcribe({name:'z',...finish(ev)},{meter,bpm:120,pickup:k%3}),[a,b]=meter.split('/').map(Number);
    for(const m of x.xml.match(/<measure.*?<\/measure>/g)){let at=0,max=0;for(const e of m.matchAll(/<(note|backup|forward)\b.*?<\/\1>/g)){const d=+e[0].match(/<duration>(\d+)/)[1];assert(d>0);if(e[1]==='backup'){assert.equal(at,a*48/b);at-=d}else if(!e[0].includes('<chord/>'))at+=d;max=Math.max(max,at)}assert.equal(at,a*48/b);assert.equal(max,a*48/b)}}});
test('Fingersatz der Grundübungen',()=>{const f=(ns,h,d=250)=>plan(ns.map((n,i)=>({n,v:80,t:i*d,end:i*d+d-20,track:h,hand:h})).concat({n:h?90:30,v:1,t:1e6,end:1e6+9,track:1-h})).slice(0,ns.length).map(n=>n.finger).join('');
  const c=[60,62,64,65,67,69,71,72,74,76,77,79,81,83,84];assert.equal(f(c,0),'123123412312345');assert.equal(f([60,62,64,65,67,65,64,62,60],0),'123454321');
  const l=f(c.map(n=>n-24),1);assert(!/(.)\1/.test(l),l)});
test('Kein Finger spielt zwei gehaltene Töne, Hände bleiben endlich',()=>{let x=7;const r=()=>(x=x*16807%2147483647)/2147483647;
  for(let k=0;k<30;k++){const ns=[];let t=0;while(ns.length<150){ns.push({n:30+Math.floor(r()*60),v:80,t,end:t+100+r()*900});if(r()>.5)t+=60+r()*300}plan(ns);
    for(const a of ns){assert([0,1].includes(a.hand));if(a.finger)for(const b of ns)if(a!==b&&b.finger&&a.hand===b.hand&&a.finger===b.finger&&Math.abs(a.t-b.t)<=35&&a.n!==b.n)assert.fail(JSON.stringify([a,b]))}
    const h=new Hands(ns);for(let q=-500;q<t+2000;q+=97)for(const s of[0,1]){const a=h.at(s,q,6);if(a)bones(a)}}});
// Jedes Glied behält seine Länge; bei Fingern zählt die Höhe mit
const bones=a=>a.fingers.forEach((f,i)=>f.j.slice(1).forEach((p,k)=>{const d=Math.hypot(...p.map((v,c)=>v-f.j[k][c]));assert(Math.abs(d-F[i].l[k])<1e-6,`Finger ${i+1} Glied ${k+1}: ${d}`)}));
// Bei Oktavsprüngen muss die Hand eher los, um rechtzeitig anzukommen.
test('Finger bleiben gleich lang, treffen ihre Tasten und springen nicht',()=>{const mk=(c,d)=>plan(c.flatMap((ns,i)=>ns.map(n=>({n,v:80,t:i*d,end:i*d+d*.9,track:0}))).concat({n:20,v:1,t:1e6,end:1e6+9,track:1}));
  const scale=[60,62,64,65,67,69,71,72,74,76,77,79,81,83,84],sets={Läufe:[[...scale,...scale.toReversed()].map(n=>[n]),150],schwarz:[[61,63,66,68,70,73,75,78,80,82].map(n=>[n]),200],Oktaven:[[60,62,64,61,66,72].map(n=>[n,n+12]),350],Akkorde:[[[60,64,67],[60,65,69],[62,65,71],[59,62,67,71]],500]};
  for(const[name,[c,d]]of Object.entries(sets)){const ns=mk(c,d),h=new Hands(ns);let miss=0,last=null,vmax=0,early=0;for(const n of ns.slice(0,-1)){const a=h.at(0,n.t+15,6),f=a.fingers[n.finger-1],p=a.pose,[x,y]=f.j[3];const X=p.x+Math.cos(p.a)*x-Math.sin(p.a)*y;miss=Math.max(miss,Math.abs(X-keyX(n.n)));if(!h.at(0,n.t+d*(name==='Oktaven'?.45:.6),6).fingers[n.finger-1].down)early++}
    for(let t=-300;t<c.length*d+400;t+=8){const a=h.at(0,t,6);bones(a);const tips=a.fingers.map(f=>{const[x,y]=f.j[3],p=a.pose;return[p.x+Math.cos(p.a)*x-Math.sin(p.a)*y,p.y+Math.sin(p.a)*x+Math.cos(p.a)*y]});if(last)tips.forEach((p,i)=>vmax=Math.max(vmax,Math.hypot(p[0]-last[i][0],p[1]-last[i][1])));last=tips}
    if(process.env.ZEIGEN)console.log(name,'daneben',miss.toFixed(2),'Schritt',vmax.toFixed(2),'zu früh los',early,'von',ns.length-1);assert(early<=ns.length*.1,name+' lässt zu früh los '+early);assert(miss<.35,name+' daneben '+miss);assert(vmax<1.5,name+' springt '+vmax)}});
