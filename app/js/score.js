// Mitlaufende Notenzeile: Verovio setzt das ganze Stück in eine Zeile, hier wird sie in Kacheln gezeichnet.
import {readMusicXml} from './musicxml.js';
import {transcribe} from './notation.js';
import {toNotes} from './midi.js';
import {plan} from './fingering.js';
let worker,next=1;const waiting=new Map();
function engrave(xml,mode){worker??=Object.assign(new Worker('dist/score-worker.js'),{onmessage:({data})=>{const w=waiting.get(data.id);waiting.delete(data.id);data.error?w.no(Error(data.error)):w.ok(data.pages)},
    onerror:()=>{for(const w of waiting.values())w.no(Error('Notensatz nicht verfügbar'));waiting.clear();worker=null}});
  return new Promise((ok,no)=>{const id=next++;waiting.set(id,{ok,no});worker.postMessage({id,xml,mode})})}
const enc=s=>new TextEncoder().encode(s);
// Noten eines Stücks: aus dem Notenblatt selbst oder aus dem Gespielten umgerechnet
export function notate(rec,split,fingers){let s;
  if(rec.xml){s=readMusicXml(enc(rec.xml)).score;s={...s,xml:clean(s.xml,rec.name)}}else s=transcribe(rec,{...rec.sheet,split});
  return fingers?{...s,xml:number(s,rec,split)}:s}
function number({xml,marks},rec,split){ // schreibt den Fingersatz als Zahlen in die Noten
  const at=new Map();for(const n of plan(toNotes(rec.events,rec.duration),split))if(n.finger){if(!at.has(n.n))at.set(n.n,[]);at.get(n.n).push(n)}
  const d=new DOMParser().parseFromString(xml,'application/xml'),els=new Map(),mk=n=>d.createElement(n),done=new Set(),kid=(e,...n)=>[...e.children].find(c=>n.includes(c.localName));
  for(const e of d.getElementsByTagName('note'))els.set(e.getAttribute('id'),e);
  for(const e of[...d.getElementsByTagName('fingering')])e.remove();
  for(const m of marks){const e=els.get(m.id);if(!e||done.has(m.id))continue;done.add(m.id);if([...e.children].some(c=>c.localName==='tie'&&c.getAttribute('type')==='stop'))continue;
    let f=null,b=60;for(const n of at.get(m.n)||[]){const x=Math.abs(n.t-m.t);if(x<b){b=x;f=n}}if(!f)continue;
    let no=kid(e,'notations');if(!no){no=mk('notations');e.insertBefore(no,kid(e,'lyric','play','listen')||null)}
    let te=kid(no,'technical');if(!te){te=mk('technical');no.append(te)}const fi=mk('fingering');fi.setAttribute('placement',f.hand?'below':'above');fi.textContent=f.finger;te.append(fi)}
  return new XMLSerializer().serializeToString(d)}
function clean(xml,name){const d=new DOMParser().parseFromString(xml,'application/xml'),r=d.documentElement,mk=(n,t)=>{const e=d.createElement(n);if(t!==undefined)e.textContent=t;return e};
  for(const n of['credit','movement-title','movement-number'])for(const e of[...r.getElementsByTagName(n)])e.remove();
  [...r.children].find(e=>e.localName==='work')?.remove();const w=mk('work');w.append(mk('work-title',name));r.prepend(w);
  for(const e of r.querySelectorAll('part-name,part-abbreviation,part-name-display,part-abbreviation-display'))e.textContent='';
  return new XMLSerializer().serializeToString(d)}
export async function pages(rec,split,fingers){return engrave(notate(rec,split,fingers).xml,'pages')}

export async function buildScore(rec,split,fingers){
  const {xml,marks,played,bpm,auto}=notate(rec,split,fingers),svg=(await engrave(xml,'line'))[0];
  const box=document.createElement('div');box.style.cssText='position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;contain:strict;width:10px;height:10px;overflow:hidden';box.innerHTML=svg;document.body.append(box);
  try{const root=box.querySelector('svg'),o=root.getBoundingClientRect(),rel=e=>{const b=e.getBoundingClientRect();return{x:b.left-o.left,y:b.top-o.top,w:b.width,h:b.height}};
    const ms=[...root.querySelectorAll('g.measure')],bars=ms.map(m=>{const st=m.querySelector('g.staff > path'),a=rel(st||m),f=rel(m);return{x:a.x,x1:a.x+a.w,fx:f.x,fx1:f.x+f.w}}),all=rel(root.querySelector('g.page-margin'));
    const heads=new Map();for(const m of marks){const e=root.querySelector('#'+CSS.escape(m.id));const h=e&&(e.querySelector('.notehead')||e);if(h)heads.set(m.id,rel(h))}
    // je gespieltem Takt: Zeit -> Ort. Bei Wiederholungen springt der Ort zurück.
    const byKey=new Map();for(const m of marks){const h=heads.get(m.id);if(h&&m.at!==null)(byKey.get(m.m)||byKey.set(m.m,[]).get(m.m)).push({t:m.at,x:h.x+h.w/2})}
    const segs=played.filter(p=>p.t1>p.t0&&bars[p.m]).map(p=>{const l=(byKey.get(p.m)||[]).filter(a=>a.t>=p.t0-2&&a.t<p.t1-2).sort((a,b)=>a.t-b.t||a.x-b.x),pts=[];for(const a of l)if(!pts.length||a.t>pts.at(-1).t+1&&a.x>pts.at(-1).x)pts.push(a);
      if(!pts.length||pts[0].t>p.t0+2)pts.unshift({t:p.t0,x:Math.min(bars[p.m].x+(p.m?12:60),pts[0]?pts[0].x-4:1e9)});return{m:p.m,t0:p.t0,t1:p.t1,pts}});
    segs.forEach((s,i)=>{const n=segs[i+1];s.pts.push({t:s.t1,x:n&&n.m===s.m+1&&n.pts[0].x>s.pts.at(-1).x?n.pts[0].x:Math.max(bars[s.m].x1,s.pts.at(-1).x+1)})});
    if(!segs.length)throw Error('Keine Takte');
    const ser=new XMLSerializer(),str=e=>ser.serializeToString(e); // outerHTML wäre hier kein gültiges XML (&nbsp;)
    const defs=[...root.querySelectorAll('defs')].map(str).join(''),style=[...root.querySelectorAll('style')].map(str).join(''),inner=root.querySelector('svg.definition-scale'),vb=inner.getAttribute('viewBox'),tr=root.querySelector('g.page-margin').getAttribute('transform')||'';
    const parts=ms.map(str);
    return new Score({w:o.width,top:all.y,h:all.h,bars,segs,parts,defs,style,vb,tr,rootId:root.id,cls:inner.getAttribute('class'),color:inner.getAttribute('color')||'black',vh:o.height,marks:marks.filter(m=>heads.has(m.id)).map(m=>({...m,box:heads.get(m.id)})).sort((a,b)=>a.t-b.t),bpm,auto})}
  finally{box.remove()}}

const TILE=1200; // Breite einer Kachel in Einheiten der Notenzeile
class Score{
  constructor(d){Object.assign(this,d);this.sets=new Map()}
  xAt(t){const s=this.segs;let l=0,h=s.length-1;while(l<h){const m=l+h+1>>1;s[m].t0<=t?l=m:h=m-1}const p=s[l].pts;if(t<=p[0].t)return p[0].x-(p[0].t-t)*.12; // Vorlauf gleichmäßig
    for(let i=1;i<p.length;i++)if(t<=p[i].t)return p[i-1].x+(t-p[i-1].t)/(p[i].t-p[i-1].t)*(p[i].x-p[i-1].x);return p.at(-1).x}
  tile(i,scale,ink){const k=scale.toFixed(4)+ink;let set=this.sets.get(k);if(!set){if(this.sets.size>1)this.sets.delete(this.sets.keys().next().value);set=new Map();this.sets.set(k,set)}
    let t=set.get(i);if(!t){t={img:null,p:null};set.set(i,t);t.p=this.raster(i,scale,ink).then(c=>{t.img=c},e=>{console.warn('Notenzeile',e)});if(set.size>14){for(const[j]of set)if(Math.abs(j-i)>5){set.delete(j);if(set.size<=14)break}}}return t}
  async raster(i,scale,ink){const x=i*TILE,w=Math.ceil(TILE*scale)+1,h=Math.ceil(this.h*scale),keep=this.parts.filter((_,m)=>this.bars[m].fx1>x-400&&this.bars[m].fx<x+TILE+400).join('');
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" id="${this.rootId}" width="${w}" height="${h}" viewBox="${x} ${this.top} ${w/scale} ${h/scale}">${this.defs}${this.style}<svg class="${this.cls}" width="${this.w}" height="${this.vh}" viewBox="${this.vb}" color="${ink}" fill="${ink}"><g class="page-margin" transform="${this.tr}">${keep}</g></svg></svg>`;
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));try{const im=new Image();im.src=url;await im.decode();const c=new OffscreenCanvas(w,h);c.getContext('2d').drawImage(im,0,0,w,h);return c}finally{URL.revokeObjectURL(url)}}
  place(w,H,t){const scale=H*.86/this.h,line=w*.3;return{scale,line,x0:this.xAt(t)-line/scale,x1:this.xAt(t)+(w-line)/scale}}
  async prepare(w,H,t,ink){const p=this.place(w,H,t),l=[];for(let i=Math.max(0,Math.floor(p.x0/TILE));i*TILE<Math.min(p.x1,this.w);i++)l.push(this.tile(i,p.scale,ink).p);await Promise.all(l)}
  // color(mark) liefert die Farbe einer klingenden Note
  draw(g,w,H,t,{dark,accent,u,color}){const ink=dark?'#e8efee':'#15191b',{scale,line,x0,x1}=this.place(w,H,t),oy=Math.round(H*.07);
    g.save();g.beginPath();g.rect(0,0,w,H);g.clip();g.fillStyle=dark?'#0d1316':'#f7f5ef';g.fillRect(0,0,w,H);
    for(let i=Math.max(0,Math.floor(x0/TILE));i*TILE<Math.min(x1+TILE,this.w);i++){const im=this.tile(i,scale,ink).img;if(im&&i*TILE<x1)g.drawImage(im,Math.round((i*TILE-x0)*scale),oy)}
    let lo=0,hi=this.marks.length;while(lo<hi){const m=lo+hi>>1;this.marks[m].t<t-12000?lo=m+1:hi=m}
    for(let i=lo;i<this.marks.length&&this.marks[i].t<=t;i++){const m=this.marks[i];if(m.end<=t)continue;const b=m.box,x=(b.x-x0)*scale;if(x<-50||x>w)continue;this.tint(g,m,x,oy,scale,ink,color(m))}
    g.fillStyle=accent;g.globalAlpha=.16;g.fillRect(line-9*u,0,18*u,H);g.globalAlpha=1;g.fillRect(line-1.25*u,0,2.5*u,H);
    g.fillStyle=dark?'#2d414b':'#cfcabd';g.fillRect(0,H-Math.max(1,u),w,Math.max(1,u));g.restore()}
  tint(g,m,x,oy,scale,ink,color){const b=m.box,i=Math.floor(b.x/TILE),im=this.tile(i,scale,ink).img;if(!im)return;const sx=(b.x-i*TILE)*scale,sy=(b.y-this.top)*scale,w=Math.ceil(b.w*scale)+2,h=Math.ceil(b.h*scale)+2;
    const c=Score.tmp??=new OffscreenCanvas(64,64);if(c.width<w||c.height<h){c.width=Math.max(c.width,w);c.height=Math.max(c.height,h)}const q=c.getContext('2d');q.globalCompositeOperation='source-over';q.clearRect(0,0,c.width,c.height);q.drawImage(im,sx-1,sy-1,w,h,0,0,w,h);q.globalCompositeOperation='source-in';q.fillStyle=color;q.fillRect(0,0,w,h);
    g.drawImage(c,0,0,w,h,x-1,oy+sy-1,w,h);g.globalAlpha=.3;g.fillStyle=color;g.beginPath();g.ellipse(x+b.w*scale/2,oy+sy+b.h*scale/2,b.w*scale*.95,b.h*scale*.95,0,0,7);g.fill();g.globalAlpha=1}}
