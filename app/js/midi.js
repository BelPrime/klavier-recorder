// Ereignis: [Zeit in ms, Status, Daten1, Daten2, Spur]. Spur 0 = rechte Hand, 1 = linke Hand, nur bei Importen gesetzt.
export const isOn=e=>(e[1]&0xf0)===0x90&&e[3]>0;
export const isOff=e=>(e[1]&0xf0)===0x80||((e[1]&0xf0)===0x90&&e[3]===0);
export const isPedal=e=>(e[1]&0xf0)===0xb0&&e[2]===64;
export const bytes=e=>e.slice(1,(e[1]&0xe0)===0xc0?3:4);
const key=e=>(e[4]||0)*2048+(e[1]&15)*128+e[2];
export function toNotes(events,end){
  const open=new Map(),out=[];
  for(const e of events){const k=key(e);
    if(isOn(e)||isOff(e)){const o=open.get(k);if(o){o.end=e[0];open.delete(k)}}
    if(isOn(e)){const n={n:e[2],v:e[3],t:e[0],end:null,track:e[4]};open.set(k,n);out.push(n)}}
  for(const n of open.values())n.end=Math.max(end,n.t+50);
  return out}
export function finish(events){ // sortiert und misst die Länge
  events.sort((a,b)=>a[0]-b[0]||isOn(a)-isOn(b));
  const notes=toNotes(events,events.length?events.at(-1)[0]:0);if(!notes.length)throw Error('Keine Noten');
  return {events,duration:notes.reduce((m,n)=>Math.max(m,n.end),0)}}

export function writeMid(rec){ // 500 Ticks pro Viertel bei 120 BPM: 1 Tick = 1 ms
  const vlq=n=>{const o=[n&127];while(n>>=7)o.unshift(n&127|128);return o};
  const tracks=[...new Set(rec.events.map(e=>e[4]||0))].sort((a,b)=>a-b).map((tr,i)=>{
    const b=i?[]:[0,0xff,0x51,3,0x07,0xa1,0x20];let last=0;
    for(const e of rec.events){if((e[4]||0)!==tr)continue;const t=Math.round(e[0]);for(const x of vlq(t-last))b.push(x);b.push(...bytes(e));last=t}
    b.push(0,0xff,0x2f,0);return b});
  const u32=l=>[l>>>24,l>>16&255,l>>8&255,l&255],out=[77,84,104,100,0,0,0,6,0,tracks.length>1?1:0,0,tracks.length,1,0xf4];
  const parts=[new Uint8Array(out)];for(const t of tracks)parts.push(new Uint8Array([77,84,114,107,...u32(t.length)]),new Uint8Array(t));
  const all=new Uint8Array(parts.reduce((s,p)=>s+p.length,0));let o=0;for(const p of parts){all.set(p,o);o+=p.length}return all}

export function readMid(buf){
  const u=new Uint8Array(buf),d=new DataView(u.buffer,u.byteOffset,u.byteLength);
  if(d.getUint32(0)!==0x4d546864)throw Error('Keine MIDI-Datei');
  const count=d.getUint16(10),div=d.getUint16(12),all=[];let p=8+d.getUint32(4),order=0;
  for(let i=0;i<count&&p+8<=u.length;i++){
    const isTrk=d.getUint32(p)===0x4d54726b,end=Math.min(u.length,p+8+d.getUint32(p+4));p+=8;let tick=0,run=0;
    const vl=()=>{let v=0,c;do{c=u[p++];v=v<<7|c&127}while(c&128);return v};
    while(isTrk&&p<end){tick+=vl();let s=u[p];if(s&128)p++;else s=run;
      if(s===0xff){const ty=u[p++],l=vl();if(ty===0x51)all.push({tick,o:order++,tempo:u[p]<<16|u[p+1]<<8|u[p+2]});if(ty===0x58)all.push({tick,o:order++,meter:u[p]+'/'+2**u[p+1]});p+=l}
      else if(s===0xf0||s===0xf7){const l=vl();p+=l}
      else{if(!(s&128))throw Error('Beschädigte MIDI-Datei');run=s;const n=(s&0xe0)===0xc0?1:2;all.push({tick,o:order++,trk:i,m:[s,...u.subarray(p,p+n)]});p+=n}}
    p=end}
  all.sort((a,b)=>a.tick-b.tick||a.o-b.o);
  const smpte=div&0x8000,per=smpte?1000/((256-(div>>8))*(div&255)):0,used=new Map();
  for(const a of all)if(a.m&&(a.m[0]&15)!==9&&isOn([0,...a.m])&&!used.has(a.trk))used.set(a.trk,0);
  [...used.keys()].sort((a,b)=>a-b).forEach((t,i)=>used.set(t,i));
  let tempo=500000,ms=0,lt=0,meter=null;const ev=[],map=[[0,0,500]]; // map: [ms, Viertel, ms je Viertel]
  for(const a of all){ms+=(a.tick-lt)*(smpte?per:tempo/1000/div);lt=a.tick;if(a.tempo){tempo=a.tempo;map.push([ms,a.tick/div,tempo/1000])}else if(a.meter)meter??=a.meter;
    else if((a.m[0]&15)!==9){const e=[ms,...a.m];if(used.size>1){while(e.length<4)e.push(0);e.push(used.get(a.trk)??0)}ev.push(e)}} // Kanal 10 ist Schlagzeug
  const first=ev.find(isOn)?.[0]||0;for(const e of ev)e[0]=Math.max(0,e[0]-first);
  while(map.length>1&&map[1][0]<=first)map.shift();const m0=map[0];m0[1]+=(first-m0[0])/m0[2];m0[0]=first;for(const m of map)m[0]-=first;
  return {...finish(ev),...(smpte?{}:{grid:{map,meter:/^([2-7]\/4|[369]\/8|12\/8|2\/2)$/.test(meter)?meter:'4/4'}})}}

export function demo(){
  const q=480,ev=[],add=(n,t,d,v,h)=>ev.push([t,0x90,n,v,h],[t+d*.92,0x80,n,0,h]);
  const a=[64,64,65,67,67,65,64,62,60,60,62,64],ends=[[[64,1.5],[62,.5],[62,2]],[[62,1.5],[60,.5],[60,2]]];let t=0;
  for(const e of ends){const s=t;for(const n of a){add(n,t,q,78,0);t+=q}for(const[n,l]of e){add(n,t,l*q,72,0);t+=l*q}
    [[48,55],[43,55],[48,52],[43,55]].forEach((c,i)=>c.forEach(n=>add(n,s+i*4*q,(i===3&&e===ends[1]?2:4)*q,52,1)));if(e===ends[1])add(48,t-2*q,2*q,56,1)}
  return finish(ev)}
