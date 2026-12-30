import test from 'node:test';import assert from 'node:assert';
import {writeMid,readMid,demo,toNotes,finish} from '../app/js/midi.js';
import {rangeOf} from '../app/js/visual.js';
test('MIDI hin und zurück',()=>{const d=demo(),r=readMid(writeMid(d));assert.deepEqual(toNotes(r.events,0).map(n=>[n.n,n.v,Math.round(n.t),Math.round(n.end),n.track]),toNotes(d.events,0).map(n=>[n.n,n.v,Math.round(n.t),Math.round(n.end),n.track]))});
test('MIDI mit Tempowechsel und Running Status',()=>{
  const trk=[0,0xff,0x51,3,0x07,0xa1,0x20, 0,0x90,60,64, 96,60,0, 0,0xff,0x51,3,0x0f,0x42,0x40, 0,62,64, 96,62,0, 0,0xff,0x2f,0];
  const f=new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,trk.length,...trk]);
  assert.deepEqual(toNotes(readMid(f).events,0).map(n=>[n.n,n.t,n.end]),[[60,0,500],[62,500,1500]])});
test('Kaputte Dateien werden abgelehnt',()=>{assert.throws(()=>readMid(new Uint8Array(20)));assert.throws(()=>finish([]))});
test('Ausschnitt beginnt und endet auf weißen Tasten',()=>{for(let n=21;n<=108;n++){const[a,b]=rangeOf([{n}],'played');assert(a<=n&&b>=n&&a>=21&&b<=108&&b-a>=35);for(const k of[a,b])assert(![1,3,6,8,10].includes(k%12))}});
