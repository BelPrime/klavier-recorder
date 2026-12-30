import {isOn,isOff,isPedal,bytes,toNotes,finish,writeMid,readMid,demo} from './midi.js';
import {readMusicXml} from './musicxml.js';
import {INSTRUMENTS,loadInstrument,makeBus,Player} from './audio.js';
import {capture,Monitor} from './capture.js';
import {plan} from './fingering.js';
import {Hands} from './hands.js';
import {Learn} from './learn.js';
import {DEFAULT as LED,KEYS,frame as ledFrame,packets} from './leds.js';
import {Renderer,LOOK,PRESETS,preset,rangeOf} from './visual.js';
import {buildScore,pages} from './score.js';
import {exportVideo,LEAD} from './export.js';
const $=id=>document.getElementById(id),now=()=>performance.now(),host=window.host;
const pref=(k,v)=>v===undefined?localStorage.getItem(k):localStorage.setItem(k,v);

/* ---------- Speicher ---------- */
const db=new Promise((ok,no)=>{const r=indexedDB.open('klavier-recorder',1);r.onupgradeneeded=()=>{r.result.createObjectStore('recordings',{keyPath:'id'});r.result.createObjectStore('kv')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function store(name,mode,fn){const d=await db;return new Promise((ok,no)=>{const tx=d.transaction(name,mode),q=fn(tx.objectStore(name));tx.oncomplete=()=>ok(q.result);tx.onerror=tx.onabort=()=>no(tx.error)})}
const save=r=>store('recordings','readwrite',s=>s.put(r)).catch(()=>toast('Die Aufnahme konnte nicht gespeichert werden. Prüfe, ob auf der Festplatte noch Platz ist.'));

/* ---------- Klang ---------- */
let ctx,bus;const AHEAD=60;
function audio(){if(!ctx){ctx=new AudioContext();bus=makeBus(ctx)}return ctx.resume()}
const at=ms=>ctx.currentTime+Math.max(0,ms-now())/1000;
const inst={p:null,send(e,ms){this.p?.send(e,at(ms))},stop(){this.p?.stop()},async use(id){await audio();const i=await loadInstrument(id);if(this.p?.inst!==i){this.p?.stop();this.p=new Player(ctx,bus,i)}}};
const mouseInst={p:null,async use(){await audio();this.p??=new Player(ctx,bus,await loadInstrument('piano'))}};
const midiOut={port:null,chans:new Set([0]),sounding:new Set(),
  send(e,ms){if(!this.port)return;this.chans.add(e[1]&15);const k=(e[1]&15)*128+e[2];if(isOn(e))this.sounding.add(k);else if(isOff(e))this.sounding.delete(k);try{this.port.send(bytes(e),ms)}catch{}},
  stop(){if(!this.port)return;const t=now()+AHEAD+5;try{for(const c of this.chans){this.port.send([0xb0|c,64,0],t);this.port.send([0xb0|c,123,0],t)}for(const k of this.sounding)this.port.send([0x80|k>>7,k&127,0],t)}catch{}this.sounding.clear()}};
const orig={el:new Audio(),url:null,rec:null,
  load(r){if(this.rec===r)return;this.el.pause();if(this.url)URL.revokeObjectURL(this.url);this.rec=r;this.url=r?.audio?URL.createObjectURL(r.audio.blob):null;if(this.url)this.el.src=this.url;else this.el.removeAttribute('src')},
  zero(){return this.rec.audio.offset+(this.rec.audio.shift||0)/1000}};
// Gewünschter Klang; ohne Originalton in der Aufnahme spielt der Flügel.
const mode=()=>{const v=$('sound').value;return v==='original'&&!player.rec?.audio?'piano':v};
const sink=()=>{const m=mode();return m==='off'||m==='original'?null:m.startsWith('out:')?midiOut:inst};

/* ---------- Wiedergabe ---------- */
const player={rec:null,notes:[],pos:-LEAD,playing:false,speed:1,anchor:0,idx:0,hitIdx:0,timer:0,token:0,
  at(){return this.playing?this.pos+(now()-this.anchor)*this.speed:this.pos},
  load(r){this.pause();this.token++;this.rec=r;this.notes=r?toNotes(r.events,r.duration):[];this.hands=null;this.pos=-LEAD;learn.load();orig.load(r);view.reset()},
  async play(){if(!this.rec||this.playing)return;learn.quiet();const t=++this.token,m=mode();
    try{if(m!=='off'&&m!=='original'&&!m.startsWith('out:'))await inst.use(m)}catch{return toast('Der Klang konnte nicht geladen werden.')}
    if(t!==this.token||rec.state||this.playing)return;if(this.pos>=this.rec.duration)this.pos=-LEAD;this.start()},
  start(){const ev=this.rec.events;this.anchor=now();this.playing=true;this.idx=ev.findIndex(e=>e[0]>=this.pos);if(this.idx<0)this.idx=ev.length;
    this.hitIdx=this.notes.findIndex(n=>n.t>=this.pos);if(this.hitIdx<0)this.hitIdx=this.notes.length;
    const s=sink();let p=null;for(let i=0;i<this.idx;i++)if(isPedal(ev[i]))p=ev[i];if(p)s?.send(p,now());
    this.tick();this.timer=setInterval(()=>this.tick(),20);ui()},
  tick(){const ev=this.rec.events,t=now(),s=sink();
    while(this.idx<ev.length){const e=ev[this.idx],due=this.anchor+(e[0]-this.pos)/this.speed;if(due>t+AHEAD)break;this.idx++;if(isOn(e)&&due<t-300)continue;s?.send(e,Math.max(t,due))}
    if(mode()==='original')this.sync();
    if(this.at()>=this.rec.duration+1500){this.pause();this.pos=learn.on?-LEAD:this.rec.duration;learn.restart();ui()}},
  sync(){const el=orig.el,want=orig.zero()+this.at()/1000; // der Ton führt, die Noten folgen
    if(el.ended||want<0||(el.duration&&want>=el.duration))return;
    if(el.paused){if(this.starting)return;this.starting=true;el.playbackRate=this.speed;el.preservesPitch=true;el.currentTime=want;const t=this.token;el.play().catch(()=>{}).finally(()=>{this.starting=false;if(!this.playing||t!==this.token)el.pause()});return}
    if(el.seeking)return;const d=(el.currentTime-want)*1000;if(Math.abs(d)>400)el.currentTime=want;else if(Math.abs(d)>4)this.anchor-=d/this.speed*(Math.abs(d)>60?1:.15)},
  halt(){this.playing=false;clearInterval(this.timer);orig.el.pause();inst.stop();midiOut.stop()},
  pause(){this.token++;if(!this.playing)return;this.pos=Math.min(this.at(),this.rec.duration);this.halt();learn.restart();ui()},
  seek(ms){if(!this.rec)return;const p=this.playing;if(p)this.halt();this.token++;this.pos=Math.max(-LEAD,Math.min(this.rec.duration,ms));view.reset();if(p)this.start();else learn.restart()},
  setSpeed(v){if(this.playing){this.pos=this.at();this.anchor=now()}this.speed=v;orig.el.playbackRate=v}};

/* ---------- Lernmodus ---------- */
const heldKeys=()=>new Set([...live.down.values()].map(n=>n.n));
const learn={on:false,run:null,hand:null,
  load(){this.quiet();this.run=null;if(!player.rec)this.on=false},
  restart(){this.quiet();if(this.on&&player.rec){split();if(!this.run||this.run.hand!==this.hand)this.run=new Learn(player.notes,this.hand);this.run.reset(player.pos,now())}},
  async toggle(){this.on=!this.on;if(!this.on){this.quiet();this.run=null;return ui()}
    player.pause();if(player.pos>=player.rec.duration)player.pos=-LEAD;this.restart();ui();if(!current)toast('Es ist kein E-Piano verbunden. Du kannst die Tasten auch mit der Maus spielen.');await this.sound()},
  async sound(){const m=mode();try{if(this.hand!==null&&m!=='off'&&!m.startsWith('out:'))await inst.use(m==='original'?'piano':m)}catch{toast('Der Klang konnte nicht geladen werden.')}},
  quiet(){if(this.run?.offs.length){this.run.offs=[];inst.stop();midiOut.stop()}},
  note(n,ms){if(!this.on||!this.run||player.playing)return;if(this.run.note(n,ms,heldKeys())==='fertig'){const r=this.run,p=Math.round(100*r.clean/r.done);toast('Geschafft! '+p+' % der Anschläge waren sofort richtig'+(r.errors?', '+r.errors+(r.errors===1?' falsche Taste.':' falsche Tasten.'):'.'),'Noch einmal',()=>{if(learn.on)player.seek(-LEAD)})}},
  tick(dt){const r=this.run;if(!this.on||!r||player.playing||dragging||document.querySelector('dialog[open]'))return;player.pos=r.move(player.pos,dt*1000,player.speed,player.rec.duration);
    const m=mode(),s=m==='off'?null:m.startsWith('out:')?midiOut:inst;for(const e of r.backing(player.pos))s?.send(e,now()+5);
    $('lstat').textContent=r.done+' / '+(r.steps.length-r.from)+(r.errors?', '+r.errors+' falsch':'')},
  show(){return this.on&&this.run&&!player.playing?this.run.show(now(),heldKeys()):null}};

/* ---------- LED-Streifen ---------- */
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const leds={c:{...LED,...JSON.parse(pref('led')||'{}')},last:null,sent:0,
  save(){pref('led',JSON.stringify(this.c))},
  tick(show){const c=this.c,test=$('led').open;if(!c.host||!c.count||!(c.on||test))return;const t=now();if(t-this.sent<24)return;const lit=new Map(),R=rgb(c.right),L=rgb(c.left),col=n=>(n.hand??(n.n>=look.split?0:1))?L:R;
    if(test){const[lo,hi]=KEYS[c.keys];lit.set(lo,L);lit.set(60,[255,255,255]);lit.set(hi,R)}
    else if(show){for(const n of show.need)lit.set(n.n,col(n));for(const n of show.wrong)lit.set(n,[255,0,0])}
    else if(player.playing){const p=player.at();for(const n of player.notes){if(n.t>p)break;if(n.end>p&&(n.end-p>40||n.end-n.t<80))lit.set(n.n,col(n))}}
    else for(const n of live.down.values())lit.set(n.n,col(n));
    const b=ledFrame(lit,c),k=b.join();if(k===this.last&&t-this.sent<700)return;this.last=k;this.sent=t;for(const p of packets(b))host.led.send(c.host,c.port,p)}};

/* ---------- Live-Spiel und Aufnahme ---------- */
const live={notes:[],down:new Map(),pedal:false};
const rec={state:null,t0:0,events:[],id:null,created:0,timer:0};
function handle(data,ms,src){
  const e=[0,...data];if(e[1]>=0xf0||e.length<3)return;const k=src+((e[1]&15)*128+e[2]);
  if(isOn(e)||isOff(e)){const o=live.down.get(k);if(o){o.end=ms;live.down.delete(k)}}
  if(isOn(e)){const n={n:e[2],v:e[3],t:ms,end:null};live.down.set(k,n);live.notes.push(n);view.hit(n);learn.note(n.n,ms)}
  if(isPedal(e))live.pedal=e[3]>=64;
  if(!rec.state)return;
  if(rec.state==='armed'){if(!isOn(e))return;
    rec.state='on';rec.t0=ms;rec.id=crypto.randomUUID();rec.created=Date.now();capture.begin(ms);
    if(live.pedal)rec.events.push([0,0xb0|(e[1]&15),64,127]);
    rec.timer=setInterval(()=>save(snapshot(now()-rec.t0)),5000);ui()} // Zwischenstand der Noten, falls etwas abstürzt
  e[0]=Math.max(0,Math.round((ms-rec.t0)*10)/10);rec.events.push(e)}
function snapshot(end){const d=new Date(rec.created),ev=rec.events.map(e=>[...e]).sort((a,b)=>a[0]-b[0]),open=new Map();
  for(const e of ev){const k=(e[1]&15)*128+e[2];if(isOn(e))open.set(k,e);else if(isOff(e))open.delete(k)}
  for(const e of open.values())ev.push([Math.max(end,e[0]+50),0x80|e[1]&15,e[2],0]);
  return {id:rec.id,created:rec.created,...finish(ev),name:'Aufnahme '+d.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})+', '+d.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})}}
function startRec(){player.load(null);live.notes=[...live.down.values()];rec.state='armed';rec.events=[];hideToast();ui()}
async function stopRec(){clearInterval(rec.timer);const had=rec.state==='on',r=had?snapshot(now()-rec.t0):null;
  if(!had){rec.state=null;ui();return toast('Es wurde keine Note gespielt, deshalb gibt es keine Aufnahme.')}
  rec.state='save';ui();const a=await capture.end();rec.state=null;
  if(a?.failed)toast('Der Originalton konnte nicht gespeichert werden. Die Noten sind gesichert.');else if(a)r.audio=a;
  if(r.audio?.silent){delete r.audio;toast('Am gewählten Audio-Eingang kam kein Ton an. Die Noten sind gesichert, der Originalton fehlt.','Eingang prüfen',()=>$('setbtn').onclick())}
  if(r.audio){$('sound').value='original';pref('klang','original')}
  recordings.unshift(r);player.load(r);ui();await save(r)}

/* ---------- MIDI-Geräte ---------- */
let midi=null,current=null;
async function connect(){try{midi=await navigator.requestMIDIAccess()}catch(e){console.warn('MIDI',e);return toast('Der Zugriff auf MIDI hat nicht geklappt ('+e.name+').','Erneut versuchen',connect)}midi.onstatechange=ports;ports()}
function ports(){
  const ins=[...midi.inputs.values()].filter(p=>p.state==='connected'),want=ins.find(p=>p.id===current?.id)||ins.find(p=>p.name===pref('eingang'))||ins.find(p=>!/through|loop/i.test(p.name))||ins[0]||null;
  $('input').replaceChildren(...(ins.length?ins.map(p=>new Option(p.name||'MIDI-Gerät',p.id,false,p===want)):[new Option('Kein Gerät gefunden','')]));$('input').disabled=!ins.length;
  if(want!==current)use(want).then(autoInput);sounds();ui()}
async function use(p){
  if(current){current.onmidimessage=null;const t=now();for(const[k,n]of[...live.down])if(k.startsWith('midi')){if(rec.state==='on')rec.events.push([Math.round(t-rec.t0),0x80|+k.slice(4)>>7,n.n,0]);n.end=t;live.down.delete(k)}
    if(rec.state&&!p)toast('Die Verbindung zum E-Piano ist unterbrochen. Die Aufnahme läuft weiter, sobald es wieder da ist.')}
  current=p;if(!p)return;p.onmidimessage=m=>handle(m.data,m.timeStamp||now(),'midi');
  try{await p.open()}catch{toast('„'+p.name+'“ ist belegt. Schließe andere Musikprogramme und starte neu.')}}
function sounds(){const s=$('sound'),v=s.value||pref('klang')||'original',outs=midi?[...midi.outputs.values()].filter(p=>p.state==='connected'):[];
  const has=!player.rec||player.rec.audio,o=new Option(has?'Originalton':'Originalton (fehlt)','original');
  s.replaceChildren(o,...Object.entries(INSTRUMENTS).map(([k,i])=>new Option(i.name,k)),...outs.map(p=>new Option('Über '+p.name,'out:'+p.id)),new Option('Kein Ton','off'));
  s.value=v;if(!s.value)s.value='original';midiOut.port=outs.find(p=>'out:'+p.id===s.value)||null}

/* ---------- Originalton-Eingang ---------- */
let monitor=null,devs=[];
async function inputs(){ // Liste aller Eingänge mit Pegel, nur solange der Dialog offen ist
  monitor?.stop();const m=monitor=new Monitor();devs=await capture.list().catch(()=>[]);if(monitor!==m)return;
  const row=(id,label)=>{const l=document.createElement('label'),r=document.createElement('input'),s=document.createElement('span'),d=document.createElement('div');r.type='radio';r.name='ein';r.value=id;r.checked=capture.device===id;s.textContent=s.title=label;l.append(r,s);if(id){d.append(document.createElement('i'));l.append(d)}l.dataset.id=id;return l};
  $('audioin').replaceChildren(...devs.map((d,i)=>row(d.deviceId,d.label||'Eingang '+(i+1))),row('','Keinen Originalton aufnehmen'));
  $('inhelp').textContent=devs.length?'Schlägt nichts aus? Über das USB-Kabel kommen oft nur Noten und kein Ton. Dann brauchst du ein Audiokabel vom Kopfhörerausgang des Klaviers zum Mikrofon- oder Line-Eingang des PCs, oder ein Mikrofon.':'Windows meldet keinen Audio-Eingang. Schließe ein Mikrofon oder ein Audiokabel vom Kopfhörerausgang des Klaviers an und öffne dieses Fenster neu.';
  await m.start(devs)}
function meters(){let best=null,top=.02;for(const l of $('audioin').children){const id=l.dataset.id;if(!id)continue;const m=monitor.read(id);if(!m)continue;
    if(m.error){l.lastElementChild.replaceWith(Object.assign(document.createElement('small'),{textContent:m.error}));l.dataset.id='';continue}
    l.querySelector('i').style.width=Math.min(100,Math.max(0,(20*Math.log10(m.level+1e-6)+60)/60*100))+'%';if(m.max>top){top=m.max;best=l}}
  for(const l of $('audioin').children)l.classList.toggle('best',l===best)}
async function setInput(id){try{await capture.open(id);capture.name=(await capture.list()).find(d=>d.deviceId===id)?.label||'';pref('toneingang',id)}
  catch{capture.close();toast('Der Audio-Eingang lässt sich nicht öffnen. Prüfe in den Windows-Einstellungen unter „Datenschutz und Sicherheit“ den Mikrofonzugriff.')}
  for(const r of $('audioin').querySelectorAll('input'))r.checked=r.value===capture.device;ui()}
// Bietet das E-Piano selbst Ton über USB an, wird es beim ersten Mal von selbst gewählt.
async function autoInput(){if(pref('toneingang')||capture.stream||!current)return;const w=(current.name||'').toLowerCase().split(/[^a-z0-9]+/).filter(x=>x.length>3&&!/^(midi|port|digital|piano|device|audio|keyboard|through)$/.test(x));
  if(pref('toneingang')===null){const d=(await capture.list().catch(()=>[])).find(d=>w.some(x=>d.label.toLowerCase().includes(x)));if(d)await setInput(d.deviceId)}}
capture.onlost=()=>{toast('Der Audio-Eingang wurde getrennt. Ab jetzt werden nur noch die Noten aufgenommen.');ui()};

/* ---------- Aussehen ---------- */
const view=new Renderer(),cv=$('cv'),g=cv.getContext('2d',{alpha:false});let look=LOOK,lookName='Klassisch',W=0,H=0,D=1;
try{const s=JSON.parse(pref('aussehen'));if(s?.look){look={...LOOK,...s.look,fx:{...LOOK.fx,...s.look.fx}};lookName=s.name}}catch{}
view.look=look;
new ResizeObserver(()=>{const r=cv.getBoundingClientRect();D=devicePixelRatio||1;W=Math.round(r.width*D);H=Math.round(r.height*D);if(W&&H){cv.width=W;cv.height=H;paint(0)}}).observe(cv);
function setLook(l,name=''){look=view.look=l;lookName=name;pref('aussehen',JSON.stringify({look,name}));lookUi();sheet.want()}
const KEEP=['sheet','sheetSize','sheetDark','hands','fingers','h1','h2','handAlpha'],themed=name=>({...preset(name),...Object.fromEntries(KEEP.map(k=>[k,look[k]]))});
function lookUi(){
  for(const el of document.querySelectorAll('[data-k]')){const v=look[el.dataset.k];if(el.type==='checkbox')el.checked=v;else el.value=v}
  for(const el of document.querySelectorAll('[data-fx]'))el.checked=look.fx[el.dataset.fx];
  const c=look.colors,show={c1:c!=='rainbow',c2:!['rainbow','single'].includes(c),split:c==='hands',b1:look.bg!=='image',b2:look.bg==='gradient',image:look.bg==='image',dim:look.bg==='image'};
  for(const el of document.querySelectorAll('[data-if]'))el.hidden=!show[el.dataset.if];
  const[a,b]={hands:['Rechte Hand','Linke Hand'],velocity:['Leise','Laut'],black:['Weiße Tasten','Schwarze Tasten']}[c]||['Farbe',''];$('c1name').textContent=a;$('c2name').textContent=b;$('b1name').textContent=look.bg==='gradient'?'Oben':'Farbe';
  $('sheetbtn').setAttribute('aria-pressed',look.sheet);$('handsbtn').setAttribute('aria-pressed',look.hands);$('fingbtn').setAttribute('aria-pressed',look.fingers);for(const b of $('presets').children)b.classList.toggle('sel',b.dataset.name===lookName)}
function buildLook(){
  $('look').querySelector('[data-k=split]').replaceChildren(...[48,50,52,53,55,57,59,60,62,64,65,67,69,72].map(n=>new Option(['C','','D','','E','F','','G','','A','','H'][n%12]+(Math.floor(n/12)-1),n)));
  const N=[[60,0,900],[64,300,1300],[67,900,1700],[61,1300,2200],[65,1500,2600],[70,300,1000]].map(([n,t,end])=>({n,v:85,t,end})).sort((a,b)=>a.t-b.t);
  for(const name of Object.keys(PRESETS)){const b=document.createElement('button'),c=document.createElement('canvas'),s=document.createElement('span');c.width=176;c.height=84;const r=new Renderer();r.look={...preset(name),split:64};r.size(176,120,[57,72]);const cg=c.getContext('2d');r.hit(N[0]);for(let i=0;i<8;i++)r.draw(cg,{notes:N,t:250,dt:.02});
    s.textContent=name;b.dataset.name=name;b.append(c,s);b.onclick=()=>setLook(themed(name),name);$('presets').append(b)}
  $('look').addEventListener('input',e=>{const el=e.target,k=el.dataset.k;if(k){const v=el.type==='checkbox'?el.checked:el.type==='range'||'num'in el.dataset?+el.value:el.value;setLook({...look,[k]:v},KEEP.includes(k)?lookName:'');if(k==='bg'&&v==='image'&&!view.image)$('imgfile').click()}
    else if(el.dataset.fx)setLook({...look,fx:{...look.fx,[el.dataset.fx]:el.checked}})});
  $('pick').onclick=()=>$('imgfile').click();
  $('imgfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{view.image=await createImageBitmap(f);await store('kv','readwrite',s=>s.put(f,'bild'));setLook({...look,bg:'image'})}catch{toast('Dieses Bild kann nicht gelesen werden.')}};
  store('kv','readonly',s=>s.get('bild')).then(async f=>{if(f)view.image=await createImageBitmap(f)}).catch(()=>{});lookUi()}

/* ---------- Zeichnen ---------- */
let lastFrame=now(),dragging=false,range=[21,108],rangeKey;
function split(){if(player.rec&&(!player.hands||player.split!==look.split)){player.split=look.split;player.hands=new Hands(plan(player.notes,look.split));if(learn.on){learn.run=null;learn.restart()}}}
function paint(dt){if(!W)return;split();learn.tick(dt);const show=learn.show();leds.tick(show);
  const key=(player.rec?.id||'')+look.range;if(key!==rangeKey){rangeKey=key;range=rangeOf(player.notes,look.range)}
  view.size(W,H,range);const held=[...live.down.values()];
  if(player.rec){const t=player.at();if(player.playing)while(player.hitIdx<player.notes.length&&player.notes[player.hitIdx].t<=t){const n=player.notes[player.hitIdx++];if(t-n.t<300)view.hit(n)}
    view.draw(g,{notes:player.notes,t,dt,held,running:player.playing||t>0,score:sheet.now(),hands:player.hands,learn:show})}
  else{const t=now();live.notes=live.notes.filter(n=>!n.end||n.end>t-look.seconds*1000-200);view.draw(g,{notes:live.notes,t,dt,rising:true,held})}}
const fmt=ms=>{const s=Math.floor(Math.max(0,ms)/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
function frame(){const t=now(),dt=Math.min(.05,(t-lastFrame)/1000);lastFrame=t;if(!exporting)paint(dt);let p=live.pedal;
  if(player.rec){const at=player.at();$('time').textContent=fmt(Math.min(at,player.rec.duration))+' / '+fmt(player.rec.duration);if(!dragging)$('seek').value=at;for(const e of player.rec.events){if(e[0]>at)break;if(isPedal(e))p=e[3]>=64||live.pedal}}
  else $('time').textContent=rec.state==='on'?fmt(now()-rec.t0):'0:00';
  $('pedal').classList.toggle('on',p);
  if($('settings').open&&monitor)meters();
  requestAnimationFrame(frame)}

/* ---------- Notenblatt ---------- */
const sheet={score:null,key:'',busy:'',
  id(r){return r.id+JSON.stringify(r.sheet||{})+look.split+look.fingers+(r.xml?1:0)},
  now(){return look.sheet&&this.score&&player.rec&&this.key===this.id(player.rec)?this.score:null},
  async want(){this.ui();const r=player.rec;if(!look.sheet||!r)return;const k=this.id(r);if(this.key===k||this.busy===k)return;this.busy=k;
    try{const s=await buildScore(r,look.split,look.fingers);if(this.busy===k){this.score=s;this.key=k}}catch(e){console.warn(e);if(this.busy===k)toast('Zu diesem Stück konnte kein Notenblatt erstellt werden.')}
    if(this.busy===k){this.busy='';this.ui()}},
  ui(){const r=player.rec;$('piece').hidden=!r||!!r.xml;if(!r||r.xml)return;const s=r.sheet||{},m=s.meter||r.grid?.meter||'4/4',sel=$('smeter');if(![...sel.options].some(o=>o.value===m))sel.add(new Option(m));sel.value=m;
    const n=m==='6/8'?2:+m.split('/')[0];$('spickup').replaceChildren(...Array.from({length:n},(_,i)=>new Option(i?i+(i===1?' Schlag':' Schläge'):'Keiner',i)));$('spickup').value=s.pickup||0;$('spickup').disabled=!!r.grid&&!s.bpm&&this.score?.auto===false;
    $('sgrid').value=s.grid||16;if(document.activeElement!==$('sbpm'))$('sbpm').value=s.bpm||'';const q=this.key===this.id(r)&&this.score;
    $('pieceinfo').textContent=q?(s.bpm?'':'Erkanntes Tempo: '+q.bpm+'. ')+'Passen die Noten nicht, stell Tempo, Taktart oder Auftakt selbst ein.':''},
  set(o){const r=player.rec;r.sheet={...r.sheet,...o};save(r);this.want()}};
$('sbpm').onchange=e=>{const v=Math.round(+e.target.value);sheet.set({bpm:v>=30&&v<=240?v:0});if(!v)e.target.value=''};
$('smeter').onchange=e=>sheet.set({meter:e.target.value,pickup:0});$('spickup').onchange=e=>sheet.set({pickup:+e.target.value});$('sgrid').onchange=e=>sheet.set({grid:+e.target.value});
$('handsbtn').onclick=()=>setLook({...look,hands:!look.hands},lookName);$('fingbtn').onclick=()=>setLook({...look,fingers:!look.fingers},lookName);
$('sheetbtn').onclick=()=>setLook({...look,sheet:!look.sheet},lookName);
$('pdf').onclick=async()=>{const r=player.rec;$('expmenu').hidePopover();player.pause();toast('Das Notenblatt wird gesetzt.');
  try{const f=await host.pdf(r.name.replace(/[\\/:*?"<>|]/g,'-'),await pages(r,look.split,look.fingers));hideToast();if(f)toast('Notenblatt gespeichert.','Im Ordner zeigen',()=>host.show(f))}catch(e){console.warn(e);toast('Das PDF konnte nicht erstellt werden.')}};

/* ---------- Import ---------- */
function add(name,data){const r={id:crypto.randomUUID(),name,created:Date.now(),...data};recordings.unshift(r);player.load(r);ui();save(r);return r}
async function importFiles(files){if(rec.state||exporting)return;
  for(const f of files){const base=f.name.replace(/\.[^.]+$/,'');
    try{if(/\.midi?$/i.test(f.name))add(base,readMid(await f.arrayBuffer()));
      else if(/\.(musicxml|xml|mxl)$/i.test(f.name)){const{title,score,...d}=readMusicXml(await f.arrayBuffer());add(title||base,{...d,xml:score.xml})}
      else if(/\.(pdf|png|jpe?g|tiff?)$/i.test(f.name))await omr(f,base);
      else toast('„'+f.name+'“ wird nicht unterstützt. Möglich sind MIDI, MusicXML, PDF und Bilder.')}
    catch(e){console.warn(e);toast('In „'+f.name+'“ wurden keine lesbaren Noten gefunden.')}}}
async function omr(f,base){const d=$('omr');
  $('omrtext').textContent='„'+f.name+'“ wird erkannt. Das kann einige Minuten dauern.';d.showModal();
  let r;try{r=await host.omr.run(f.name,new Uint8Array(await f.arrayBuffer()))}finally{d.close()}
  if(r.error==='abbruch')return;
  if(r.error==='fehlt')return toast('Die Notenerkennung fehlt. Installiere den Klavier-Recorder neu.');
  let n=0;for(const x of r.files||[])try{const{title,score,...data}=readMusicXml(x.data);add((title||base)+(r.files.length>1?' ('+(n+1)+')':''),{...data,xml:score.xml});n++}catch(e){console.warn(e)}
  const sk=r.skipped||[];toast(n?'Noten erkannt. Prüfe das Ergebnis, denn die Erkennung macht Fehler.'+(sk.length?' Ohne erkannte Noten: Seite '+sk.join(', ')+'.':''):'Auf „'+f.name+'“ wurden keine Noten erkannt. Ein gerader, scharfer Scan mit 300 dpi hilft meistens.')}

/* ---------- Video-Export ---------- */
let exporting=null;
function exportSound(){const m=mode();return m==='off'?null:m.startsWith('out:')?(player.rec.audio?'original':'piano'):m}
function exportInfo(){const s=exportSound(),slow=s==='original'&&player.speed!==1;
  $('xinfo').textContent='Das Video sieht aus wie die Vorschau und dauert '+fmt((player.rec.duration/(slow?1:player.speed))+4000)+' min. Ton: '+(s==='original'?'Originalton':s?INSTRUMENTS[s].name:'keiner')+'.'+(slow?' Mit Originalton wird immer in 100 % Tempo exportiert.':'')}
async function runExport(){
  const r=player.rec,sound=exportSound(),short=+$('xres').value,[a,b]=$('xformat').value.split(':').map(Number),even=x=>Math.round(x/2)*2;
  const width=even(a>=b?short*a/b:short),height=even(a>=b?short:short*b/a),fps=+$('xfps').value;
  const file=await host.video.open(r.name.replace(/[\\/:*?"<>|]/g,'-'));if(!file)return;
  exporting=new AbortController();const pc=$('xprev'),pg=pc.getContext('2d');pc.width=even(360*width/height);pc.height=360;$('expform').hidden=true;$('exprun').hidden=false;const score=look.sheet?await buildScore(r,look.split,look.fingers).catch(()=>null):null,t0=now();
  try{const used=await exportVideo({rec:r,look:{...look,fx:{...look.fx}},image:view.image,score,sound,speed:sound==='original'?1:player.speed,width,height,fps,file,signal:exporting.signal,
      progress(p,text,c){$('xprog').value=p;const left=p>.03?(now()-t0)/p*(1-p):0;$('xtext').textContent=text+(left?', noch etwa '+fmt(left+999)+' min':'');if(c)pg.drawImage(c,0,0,pc.width,pc.height)}});
    const path=await host.video.finish(file.id);window.lastExport=used;$('exp').close();toast('Video gespeichert.','Im Ordner zeigen',()=>host.show(path))}
  catch(e){await host.video.cancel(file.id);$('exp').close();if(e.name!=='AbortError'){console.error(e);toast('Der Export ist fehlgeschlagen: '+e.message)}}
  finally{exporting=null;$('expform').hidden=false;$('exprun').hidden=true;view.reset()}}

/* ---------- Updates ---------- */
let upd='idle',askedByHand=false;
host.update.on(s=>{const b=$('update');b.disabled=false;b.classList.remove('new');upd=s.state;
  if(s.state==='neu'){b.textContent='Update auf '+s.version+' laden';b.classList.add('new')}
  else if(s.state==='laden'){b.textContent='Update wird geladen, '+s.percent+' %';b.disabled=true}
  else if(s.state==='fertig'){b.textContent='Neu starten und aktualisieren';b.classList.add('new')}
  else{b.textContent='Nach Updates suchen';if(askedByHand)toast(s.state==='aktuell'?'Du hast die neueste Version.':'Die Suche nach Updates hat nicht geklappt. Prüfe die Internetverbindung.')}
  if(s.state!=='laden')askedByHand=false});
$('update').onclick=()=>{askedByHand=true;if(upd==='neu'){$('update').disabled=true;host.update.load()}else if(upd==='fertig'){if(rec.state||exporting)toast('Beende zuerst die Aufnahme oder den Export.');else host.update.install()}else{$('update').disabled=true;$('update').textContent='Suche läuft';host.update.check()}};
host.version().then(v=>$('version').textContent='Version '+v);

/* ---------- Oberfläche ---------- */
let recordings=[],toastTimer;
function hideToast(){if($('toast').matches(':popover-open'))$('toast').hidePopover()}
function toast(text,label,fn){const t=$('toast'),b=t.lastElementChild;hideToast();t.firstElementChild.textContent=text;b.textContent=label||'OK';b.onclick=()=>{hideToast();fn?.()};t.showPopover();clearTimeout(toastTimer);toastTimer=setTimeout(hideToast,10000)}
function hint(a,b){const h=$('hint');h.replaceChildren();if(a){const s=document.createElement('small');s.textContent=b;h.append(a,s)}}
function ui(){const r=player.rec,busy=!!rec.state;
  $('rec').textContent=rec.state==='save'?'Wird gespeichert':busy?'Aufnahme beenden':'Aufnehmen';$('rec').classList.toggle('on',busy);$('rec').disabled=rec.state==='save';
  for(const id of['play','seek','name'])$(id).disabled=!r;for(const id of['import','demo','src'])$(id).disabled=busy;$('audioin').inert=busy;
  $('play').textContent=player.playing?'Pause':learn.on?'Vorspielen':'Abspielen';$('learn').disabled=!r||busy;$('learn').setAttribute('aria-pressed',learn.on);$('lhand').hidden=$('lstat').hidden=!learn.on;
  $('ledstate').textContent=leds.c.host&&leds.c.on?'Eingerichtet, '+leds.c.count+' LEDs.':'Zeigt beim Üben und Abspielen direkt am Klavier, welche Taste dran ist.';$('expbtn').hidden=!r;sheet.want();$('seek').max=r?Math.ceil(r.duration):1;
  if(document.activeElement!==$('name')||!r)$('name').value=r?r.name:busy?'Neue Aufnahme':'';
  $('dot').classList.toggle('ok',!!current);$('devtext').textContent=current?current.name:'Kein E-Piano';
  $('midihelp').textContent=current?'Verbunden. Gespielte Tasten leuchten auf der Klaviatur auf.':'Schalte das E-Piano ein und verbinde es per USB. Es erscheint dann von selbst.';
  const src=$('src');src.classList.toggle('on',!!capture.stream);src.title=src.lastElementChild.textContent='Originalton: '+(capture.stream?capture.name||'an':'aus, einrichten');$('shiftrow').hidden=!r?.audio;if(r?.audio){$('shift').value=r.audio.shift;$('shiftout').textContent=(r.audio.shift>0?'+':'')+r.audio.shift+' ms'}
  if(rec.state==='armed')hint('Spiel los','Die Aufnahme beginnt mit deiner ersten Note'+(capture.stream?', der Originalton läuft mit.':'.'));
  else if(r||busy)hint();else if(current)hint('Bereit','Klicke auf „Aufnehmen“ und spiel etwas.');else hint('Verbinde dein E-Piano per USB','Zum Ausprobieren kannst du die Tasten auch mit der Maus spielen.');
  sounds();$('empty').hidden=recordings.length>0;$('list').hidden=!recordings.length;
  $('list').replaceChildren(...recordings.map(x=>{const li=document.createElement('li'),o=document.createElement('button'),d=document.createElement('button'),b=document.createElement('b'),s=document.createElement('span'),c=x.events.filter(isOn).length;
    li.className=x===r?'sel':'';o.className='open';d.className='del';b.textContent=x.name;s.textContent=fmt(x.duration)+' min, '+(c===1?'1 Note':c+' Noten')+(x.audio?', mit Ton':'');o.append(b,s);
    d.textContent='×';d.setAttribute('aria-label',x.name+' löschen');d.title='Löschen';o.disabled=d.disabled=busy;o.onclick=()=>{player.load(x);ui()};d.onclick=()=>remove(x);li.append(o,d);return li}))}
function remove(x){const i=recordings.indexOf(x);recordings.splice(i,1);if(player.rec===x)player.load(null);store('recordings','readwrite',s=>s.delete(x.id)).catch(()=>{});ui();
  toast('„'+x.name+'“ gelöscht.','Rückgängig',()=>{recordings.splice(i,0,x);save(x);ui()})}
$('rec').onclick=()=>{if(rec.state)return stopRec();
  if(pref('toneingang')===null){$('setbtn').onclick();$('ask').hidden=false;return} // erst klären, woher der Ton kommt
  startRec()};
$('learn').onclick=()=>learn.toggle();$('lhand').onchange=e=>{learn.hand=e.target.value===''?null:+e.target.value;learn.restart();learn.sound()};
function ledUi(){const c=leds.c;$('ledhost').value=c.host;$('ledset').hidden=!c.count;$('ledon').checked=c.on;$('ledkeys').value=c.keys;$('ledfirst').value=c.first;$('ledlast').value=c.last;$('ledfirst').max=$('ledlast').max=c.count-1;$('ledright').value=c.right;$('ledleft').value=c.left;$('ledbright').value=c.bright}
async function ledConnect(h){h=h.trim().replace(/^https?:\/\//i,'').replace(/\/.*$/,'');if(!h)return;$('ledmsg').textContent='Verbindung wird geprüft.';$('ledconnect').disabled=true;const i=await host.led.info(h);$('ledconnect').disabled=false;
  if(!i){$('ledmsg').textContent='Unter dieser Adresse antwortet kein WLED-Controller. Prüfe, ob er eingeschaltet und im selben WLAN ist.';return}
  const c=leds.c;if(c.count!==i.count){c.first=Math.min(1,i.count-1);c.last=Math.min(i.count-1,i.count>=170?174:i.count>=100?i.count-1:73)}Object.assign(c,{host:i.host,count:i.count,port:i.port,on:true});leds.last=null;leds.save();$('ledmsg').textContent='Verbunden mit „'+i.name+'“, '+i.count+' LEDs.';ledUi();ui()}
$('ledbtn').onclick=()=>{$('settings').close();$('ledmsg').textContent='';ledUi();$('led').showModal()};$('ledconnect').onclick=()=>ledConnect($('ledhost').value);$('ledhost').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ledConnect(e.target.value)}};
$('ledfind').onclick=async()=>{$('ledfind').disabled=true;$('ledmsg').textContent='Suche im WLAN läuft.';const l=await host.led.find().catch(()=>[]);$('ledfind').disabled=false;if(l.length)return ledConnect(l[0].host);$('ledmsg').textContent='Kein Controller gefunden. Trage die Adresse ein, die in der WLED-App steht.'};
$('ledset').oninput=()=>{const c=leds.c,num=(id,v)=>{const x=$(id).valueAsNumber;return Number.isInteger(x)&&x>=0&&x<c.count?x:v};Object.assign(c,{on:$('ledon').checked,keys:+$('ledkeys').value,first:num('ledfirst',c.first),last:num('ledlast',c.last),right:$('ledright').value,left:$('ledleft').value,bright:+$('ledbright').value});leds.save();ui()};
$('play').onclick=()=>player.playing?player.pause():player.play();
$('seek').oninput=e=>{dragging=true;player.seek(+e.target.value);dragging=false};
$('speed').onchange=e=>player.setSpeed(+e.target.value);
$('sound').onchange=e=>{const p=player.playing,v=e.target.value;player.pause();$('sound').value=v;pref('klang',v);sounds();if(p)player.play();if(v==='original'&&player.rec&&!player.rec.audio)toast('Zu diesem Stück gibt es keinen Originalton, deshalb spielt der Konzertflügel.')};
$('input').onchange=e=>{const p=midi.inputs.get(e.target.value);pref('eingang',p.name);use(p);ui()};
$('audioin').onchange=e=>setInput(e.target.value);$('src').onclick=()=>$('setbtn').onclick();
$('shift').oninput=e=>{const r=player.rec;r.audio.shift=+e.target.value;$('shiftout').textContent=(r.audio.shift>0?'+':'')+r.audio.shift+' ms'};$('shift').onchange=()=>save(player.rec);
$('setbtn').onclick=async()=>{if(!midi)connect();$('settings').showModal();
  $('ask').hidden=true;try{(await navigator.mediaDevices.getUserMedia({audio:true})).getTracks().forEach(t=>t.stop())}catch{} // erst danach nennt Windows die Gerätenamen
  if($('settings').open)inputs()};
$('settings').onclose=()=>{monitor?.stop();monitor=null;if(pref('toneingang')===null)pref('toneingang','')};
$('name').onchange=e=>{const r=player.rec;if(!r)return;r.name=e.target.value.trim()||r.name;e.target.value=r.name;save(r);ui()};
$('name').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
$('midi').onclick=()=>{$('expmenu').hidePopover();const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([writeMid(player.rec)],{type:'audio/midi'}));a.download=player.rec.name.replace(/[\\/:*?"<>|]/g,'-')+'.mid';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)};
$('import').onclick=()=>$('file').click();$('file').onchange=e=>{const f=[...e.target.files];e.target.value='';importFiles(f)};
$('demo').onclick=()=>add('Beispiel: Ode an die Freude',demo());
$('video').onclick=()=>{$('expmenu').hidePopover();player.pause();exportInfo();$('exp').showModal()};$('xgo').onclick=runExport;$('xstop').onclick=()=>exporting?.abort();$('exp').oncancel=e=>{if(exporting)e.preventDefault()};
$('omrcancel').onclick=()=>{host.omr.cancel();$('omr').close()};$('omr').oncancel=()=>host.omr.cancel();
$('side').onclick=()=>document.body.classList.toggle('wide');
const toggleLook=()=>{const h=$('look').hidden=!$('look').hidden;$('lookbtn').setAttribute('aria-expanded',!h)};$('lookbtn').onclick=$('lookclose').onclick=toggleLook;
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
let ctl;document.onfullscreenchange=()=>{const f=!!document.fullscreenElement;$('full').textContent=f?'Vollbild beenden':'Vollbild';document.body.classList.toggle('full',f)};
addEventListener('pointermove',()=>{document.body.classList.add('ctl');clearTimeout(ctl);ctl=setTimeout(()=>{if(!$('bar').matches(':hover,:focus-within'))document.body.classList.remove('ctl')},2500)});
addEventListener('click',e=>{if(e.detail)e.target.closest?.('button')?.blur()});
addEventListener('change',e=>{if(e.target.matches('select'))e.target.blur()});
addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||e.target.matches('button,select,#name,#look input')||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Space'){e.preventDefault();if(e.repeat)return;rec.state?rec.state!=='save'&&stopRec():player.rec&&$('play').onclick()}
  else if(player.rec&&/^Arrow(Left|Right)$/.test(e.key)){e.preventDefault();player.seek(player.at()+(e.key==='ArrowLeft'?-5000:5000))}});
addEventListener('beforeunload',e=>{if(rec.state==='on'||rec.state==='save'||exporting)e.preventDefault()});
let dragDepth=0;addEventListener('dragenter',e=>{e.preventDefault();dragDepth++;$('drop').hidden=false});addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;$('drop').hidden=true}});addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('drop').hidden=true;importFiles([...e.dataTransfer.files])});
let mouse=null;
const hitKey=e=>{const x=e.offsetX*D,y=e.offsetY*D-view.y;if(y<0||y>view.kh)return null;let f=null;view.keys.forEach((k,n)=>{if(x>=k.x&&x<k.x+k.w&&(k.b?y<view.kh*.63:f===null||!view.keys[f].b))f=n});return f};
const mouseTo=n=>{if(n===mouse)return;for(const[k,d]of[[mouse,[0x80,mouse,0]],[n,[0x90,n,80]]])if(k!==null){handle(d,now(),'maus');mouseInst.p?.send([0,...d],ctx.currentTime)}mouse=n};
cv.onpointerdown=async e=>{const n=hitKey(e);if(n===null)return;cv.setPointerCapture(e.pointerId);const ready=mouseInst.p;if(!ready)mouseInst.use().catch(()=>{});mouseTo(n)};
cv.onpointermove=e=>{if(mouse!==null)mouseTo(hitKey(e)??mouse)};cv.onpointerup=cv.onpointercancel=()=>mouseTo(null);

window.kr={learn,leds,sheet,player,capture,rec,live,view,handle,importFiles,orig,inst,get recordings(){return recordings},get look(){return look},setLook,preset,exportVideo}; // für die automatischen Tests
(async()=>{buildLook();sounds();ui();requestAnimationFrame(frame);
  try{const l=await store('recordings','readonly',s=>s.getAll());recordings=[...recordings,...l.filter(x=>!recordings.some(r=>r.id===x.id))].sort((a,b)=>b.created-a.created)}catch{toast('Die gespeicherten Aufnahmen konnten nicht gelesen werden.')}
  ui();connect();const id=pref('toneingang');if(id)setInput(id);host.update.check()})();
