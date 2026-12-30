import test from 'node:test';import assert from 'node:assert';
import {writeMid,readMid,demo,toNotes,finish} from '../app/js/midi.js';
import {transcribe} from '../app/js/notation.js';
import {createRequire} from 'node:module';
import {rangeOf} from '../app/js/visual.js';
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
