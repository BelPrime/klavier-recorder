// Liest MusicXML (.musicxml, .xml, .mxl) und rollt Wiederholungen, Voltenklammern, D.C. und D.S. ab.
import {unzipSync,strFromU8} from 'fflate';
import {finish} from './midi.js';
const DYN={ppp:22,pp:34,p:48,mp:62,mf:76,f:92,ff:108,fff:120},STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const UNIT={whole:4,half:2,quarter:1,eighth:.5,'16th':.25,'32nd':.125};
const kid=(e,n)=>{for(const c of e.children)if(c.localName===n)return c;return null},txt=(e,n)=>kid(e,n)?.textContent.trim(),num=(e,n,d)=>{const v=parseFloat(txt(e,n));return Number.isFinite(v)?v:d};
const xml=(u,Parser)=>{const enc=u[0]===0xff&&u[1]===0xfe?'utf-16le':u[0]===0xfe&&u[1]===0xff?'utf-16be':'utf-8';
  const doc=new Parser().parseFromString(new TextDecoder(enc).decode(u),'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Kein gültiges MusicXML');return doc};

// Liefert Ereignisse und zusätzlich, was die Notenzeile braucht: xml mit Kennungen, marks und played.
export function readMusicXml(buf,Parser=globalThis.DOMParser){
  let u=new Uint8Array(buf);
  if(u[0]===0x50&&u[1]===0x4b){const zip=unzipSync(u),c=zip['META-INF/container.xml'];
    let name=c&&xml(c,Parser).getElementsByTagName('rootfile')[0]?.getAttribute('full-path');
    if(!name||!zip[name])name=Object.keys(zip).find(n=>/\.(musicxml|xml)$/i.test(n)&&!n.startsWith('META-INF'));if(!name)throw Error('Keine Noten in der Datei');u=zip[name]}
  const root=xml(u,Parser).documentElement;if(root.localName!=='score-partwise')throw Error('Dieses Format wird nicht unterstützt');
  const parts=[...root.children].filter(e=>e.localName==='part').map(p=>[...p.children].filter(e=>e.localName==='measure'));
  const count=Math.max(0,...parts.map(p=>p.length)),order=unroll(Array.from({length:count},(_,i)=>info(parts.map(p=>p[i]).filter(Boolean))),parts.length);
  // 1. Taktlängen in Vierteln, damit alle Stimmen gemeinsam weiterlaufen
  const ids={n:0},read=parts.map(p=>readPart(p,ids)),len=Array.from({length:count},(_,i)=>Math.max(0,...read.map(r=>r[i]?.len||0)));
  const single=parts.length===1,raw=[],tempos=[],pedals=[],marks=[],played=[];let pos=0;
  const open=new Map();
  for(const i of order){played.push({m:i,t0:pos,t1:pos+len[i]});
    read.forEach((r,pi)=>{const m=r[i];if(!m)return;
      for(const t of m.tempos)tempos.push([pos+t.at,t.bpm]);
      for(const p of m.pedals)pedals.push([pos+p.at,p.down]);
      for(const n of m.notes){const track=single?n.staff-1:pi,k=pi+'/'+n.n+'/'+n.staff,at=pos+n.at,o=open.get(k);marks.push({id:n.id,m:i,at:n.grace?null:at,t:at,end:at+n.dur,n:n.n,v:n.v,track});
        if(n.tieStop&&o&&Math.abs(o.end-at)<.02){o.end=at+n.dur;if(!n.tieStart)open.delete(k);continue}
        const x={n:n.n,v:n.v,at,end:at+n.dur,cut:n.cut,track};raw.push(x);if(n.tieStart)open.set(k,x);else open.delete(k)}});
    pos+=len[i]}
  // 2. Viertel in Millisekunden
  tempos.sort((a,b)=>a[0]-b[0]);
  const map=[[0,0,100]];for(const[at,bpm]of tempos){const l=map.at(-1),ms=l[1]+(at-l[0])*60000/l[2];if(at===l[0])l[2]=bpm;else if(bpm!==l[2])map.push([at,ms,bpm])}
  const ms=q=>{let lo=0,hi=map.length-1;while(lo<hi){const m=lo+hi+1>>1;map[m][0]<=q?lo=m:hi=m-1}const s=map[lo];return s[1]+(q-s[0])*60000/s[2]};
  const ev=[],seen=new Map();
  raw.sort((a,b)=>a.at-b.at||b.end-a.end);
  for(const n of raw){const k=n.track+'/'+n.n+'/'+n.at.toFixed(4);if(seen.has(k))continue;seen.set(k,1);
    const a=ms(n.at),b=ms(n.at+(n.end-n.at)*n.cut);ev.push([a,0x90,n.n,n.v,n.track],[Math.max(a+30,b-12),0x80,n.n,0,n.track])}
  for(const[q,down]of pedals)ev.push([ms(q),0xb0,64,down?127:0,0]);
  const first=Math.min(...ev.filter(e=>e[1]===0x90).map(e=>e[0]));const off=first<Infinity?first:0;for(const e of ev)e[0]=Math.max(0,e[0]-off);
  for(const m of marks){if(m.at!==null)m.at=ms(m.at)-off;m.t=ms(m.t)-off;m.end=ms(m.end)-off}for(const p of played){p.t0=ms(p.t0)-off;p.t1=ms(p.t1)-off}
  const work=kid(root,'work'),title=(work&&txt(work,'work-title'))||txt(root,'movement-title')||'';
  const Ser=globalThis.XMLSerializer;return {...finish(ev),title,score:{xml:Ser?new Ser().serializeToString(root):'',marks,played}}}

function readPart(measures,ids){let div=1,transpose=0,v=76;
  return measures.map(m=>{const out={notes:[],tempos:[],pedals:[],len:0};let at=0,last=0,graces=[];
    const flush=()=>{graces.forEach((g,i)=>{g.at=Math.max(0,at-(graces.length-i)*.12);g.dur=Math.min(.12,Math.max(.05,at-g.at||.05));out.notes.push(g)});graces=[]};
    const sound=(s,when)=>{const t=parseFloat(s.getAttribute('tempo')),d=parseFloat(s.getAttribute('dynamics'));if(t>0)out.tempos.push({at:when,bpm:t});if(d>0)v=Math.max(10,Math.min(127,Math.round(d*.9)))};
    for(const e of m.children){switch(e.localName){
      case'attributes':{div=num(e,'divisions',div)||1;const tr=kid(e,'transpose');if(tr)transpose=num(tr,'chromatic',0)+12*num(tr,'octave-change',0);break}
      case'backup':at-=num(e,'duration',0)/div;break;
      case'forward':at+=num(e,'duration',0)/div;out.len=Math.max(out.len,at);break;
      case'sound':sound(e,at);break;
      case'direction':{const when=Math.max(0,at+num(e,'offset',0)/div);let hasTempo=false;
        for(const t of e.children)if(t.localName==='direction-type')for(const x of t.children){
          if(x.localName==='dynamics'){const d=x.children[0]?.localName;if(DYN[d])v=DYN[d]}
          if(x.localName==='pedal'){const ty=x.getAttribute('type');if(ty==='change')out.pedals.push({at:when,down:false},{at:when+.02,down:true});else if(ty==='start'||ty==='stop')out.pedals.push({at:when,down:ty==='start'})}
          if(x.localName==='metronome'){const bpm=num(x,'per-minute',0),u=UNIT[txt(x,'beat-unit')]||1;if(bpm>0){hasTempo=true;out.tempos.push({at:when,bpm:bpm*u*(kid(x,'beat-unit-dot')?1.5:1)})}}}
        const s=kid(e,'sound');if(s){if(hasTempo&&s.hasAttribute('tempo'))out.tempos.pop();sound(s,when)}break}
      case'note':{const dur=num(e,'duration',0)/div,chord=kid(e,'chord'),grace=kid(e,'grace'),start=chord?last:at,p=kid(e,'pitch');
        if(!chord&&!grace){flush();last=at;at+=dur;out.len=Math.max(out.len,at)}
        if(!p||kid(e,'cue'))break;
        const n=STEP[txt(p,'step')]+Math.round(num(p,'alter',0))+12*(num(p,'octave',4)+1)+transpose;if(!(n>=0&&n<128))break;
        const ties=[...e.children].filter(c=>c.localName==='tie').map(c=>c.getAttribute('type')),art=e.getElementsByTagName('staccato').length||e.getElementsByTagName('staccatissimo').length;
        const id='k'+ids.n++;e.setAttribute('id',id);const x={id,grace:!!grace,n,v,at:start,dur,staff:num(e,'staff',1),tieStart:ties.includes('start'),tieStop:ties.includes('stop'),cut:art?.5:1};
        if(e.getElementsByTagName('accent').length)x.v=Math.min(127,v+14);
        grace?graces.push(x):out.notes.push(x);break}}}
    flush();return out})}

function info(ms){const r={forward:false,times:0,start:null,stop:false,sound:{}};
  for(const m of ms){for(const b of m.children)if(b.localName==='barline'){const rp=kid(b,'repeat'),en=kid(b,'ending');
      if(rp?.getAttribute('direction')==='forward')r.forward=true;if(rp?.getAttribute('direction')==='backward')r.times=Math.max(r.times,+rp.getAttribute('times')||2);
      if(en){if(en.getAttribute('type')==='start')r.start=new Set((en.getAttribute('number')||'1').split(/[\s,]+/).map(Number));else r.stop=true}}
    for(const s of m.getElementsByTagName('sound'))for(const a of ['dacapo','dalsegno','segno','fine','tocoda','coda'])if(s.hasAttribute(a))r.sound[a]=true}
  return r}
function unroll(I){
  let cur=null;for(const m of I){if(m.start)cur=m.start;m.ending=cur;if(m.stop)cur=null}
  for(let i=0;i<I.length;i++)if(I[i].times&&I[i].ending)I[i].times=Math.max(I[i].times,Math.max(...I[i].ending)+1);
  const out=[];let i=0,pass=1,from=0,jumped=false;
  while(i<I.length&&out.length<20000){const m=I[i];
    if(m.forward&&from!==i){from=i;pass=1}
    if(m.ending&&(jumped?I.some((x,j)=>j>i&&x.start&&x.start!==m.ending&&I.slice(i,j).every(y=>y.ending)):!m.ending.has(pass))){i++;continue}
    out.push(i);
    if(jumped&&m.sound.fine)break;
    if(jumped&&m.sound.tocoda){const c=I.findIndex((x,j)=>j>i&&x.sound.coda);if(c>0){i=c;jumped='coda';continue}}
    if(m.times&&!jumped){if(pass<m.times){pass++;i=from;continue}pass=1;from=i+1}
    if(!jumped&&(m.sound.dacapo||m.sound.dalsegno)){const s=m.sound.dacapo?0:I.findIndex(x=>x.sound.segno);if(s>=0){jumped=true;i=s;continue}}
    i++}
  return out}
