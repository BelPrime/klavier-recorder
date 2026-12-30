// Nimmt den echten Klavierton über einen Audio-Eingang auf und richtet ihn an der ersten Note aus.
import {Output,WebMOutputFormat,BufferTarget,AudioBufferSource} from 'mediabunny';
export const capture={device:'',level:0,ctx:null,stream:null,ring:[],session:null,clock:Infinity,peak:0,
  // „default“ und „communications“ sind nur Doppel der echten Geräte
  async list(){const l=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId),r=l.filter(d=>!['default','communications'].includes(d.deviceId));return r.length?r:l},
  async open(id){this.close();this.device=id;if(!id)return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:id==='default'?undefined:{exact:id},channelCount:{ideal:2},echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    if(this.device!==id)return stream.getTracks().forEach(t=>t.stop());
    this.stream=stream;const ctx=this.ctx=new AudioContext({sampleRate:48000,latencyHint:'interactive'});await ctx.audioWorklet.addModule('dist/capture-worklet.js');if(this.ctx!==ctx)return;
    const node=new AudioWorkletNode(ctx,'capture',{numberOfOutputs:1});ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination);
    stream.getAudioTracks()[0].onended=()=>{if(this.stream===stream)this.onlost?.()};
    node.port.onmessage=m=>this.chunk(m.data);await ctx.resume()},
  close(){this.stream?.getTracks().forEach(t=>t.stop());this.ctx?.close();Object.assign(this,{stream:null,ctx:null,ring:[],clock:Infinity,level:0,device:''})},
  chunk(c){const end=c.t+c.l.length/48000;this.clock=Math.min(this.clock,performance.now()-end*1000); // Uhr des Tons gegen die MIDI-Uhr
    let p=0;for(let i=0;i<c.l.length;i++)p=Math.max(p,Math.abs(c.l[i]),Math.abs(c.r[i]));this.level=Math.max(p,this.level*.8);if(this.session)this.peak=Math.max(this.peak,p);
    this.ring.push(c);const keep=this.session?null:3;if(this.session)this.feed();else while(this.ring.length&&this.ring[0].t<end-keep)this.ring.shift()},
  begin(t0){ // t0: Zeitpunkt der ersten Note (performance.now)
    this.peak=0;    if(!this.ctx||!this.ring.length)return;const start=(t0-this.clock)/1000;
    while(this.ring.length>1&&this.ring[1].t<=start-.6)this.ring.shift();
    const out=new Output({format:new WebMOutputFormat(),target:new BufferTarget()}),src=new AudioBufferSource({codec:'opus',bitrate:192000});out.addAudioTrack(src);
    const s=this.session={out,src,offset:start-this.ring[0].t,head:[],headLen:0,failed:null,queue:null};s.queue=out.start().catch(e=>{s.failed=e})},
  feed(all){const s=this.session,n=this.ring.reduce((a,c)=>a+c.l.length,0);if(!n||(!all&&n<48000))return;
    const buf=new AudioBuffer({length:n,numberOfChannels:2,sampleRate:48000});let o=0;for(const c of this.ring){buf.copyToChannel(c.l,0,o);buf.copyToChannel(c.r,1,o);o+=c.l.length;if(s.headLen<48000*2){s.head.push(c.l);s.headLen+=c.l.length}}
    this.ring=[];s.queue=s.queue.then(()=>s.failed||s.src.add(buf)).catch(e=>{s.failed=e})},
  async end(){const s=this.session;if(!s)return null;this.feed(true);this.session=null;await s.queue;
    try{if(s.failed)throw s.failed;await s.out.finalize()}catch{return {failed:true}}
    return {blob:new Blob([s.out.target.buffer],{type:'audio/webm'}),offset:align(s),shift:0,silent:this.peak<.003}},
  async drop(){const s=this.session;this.session=null;if(s){await s.queue;await s.out.cancel().catch(()=>{})}}};
export function align({head,headLen,offset}){ // sucht den hörbaren Anschlag um die erste Note herum
  const x=new Float32Array(headLen);let o=0;for(const h of head){x.set(h,o);o+=h.length}
  const hop=96,e=[];for(let i=0;i+hop<=x.length;i+=hop){let s=0;for(let j=0;j<hop;j++)s+=x[i+j]**2;e.push(Math.sqrt(s/hop))}
  const at=t=>Math.max(0,Math.min(e.length,Math.round(t*500))),pre=e.slice(at(offset-.5),at(offset-.08)).sort((a,b)=>a-b),win=e.slice(at(offset-.08),at(offset+.4));
  const peak=Math.max(0,...win),floor=pre.length?pre[pre.length*.9|0]:0;if(peak<.004||peak<floor*4)return offset;
  const i=win.findIndex(v=>v>Math.max(floor*3,peak*.12));return i<0?offset:(at(offset-.08)+i)/500}

// Zeigt für alle Eingänge gleichzeitig den Pegel, solange der Einstellungsdialog offen ist.
export class Monitor{
  constructor(){this.items=new Map();this.on=true}
  async start(devices){this.ctx=new AudioContext();await Promise.all(devices.map(async d=>{if(/hands-?free|freisprech/i.test(d.label))return this.items.set(d.deviceId,{error:'Bluetooth, ungeeignet'}); // würde Kopfhörer in den Telefonmodus schalten
    try{const st=await navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:d.deviceId},echoCancellation:false,noiseSuppression:false,autoGainControl:false}});if(!this.on)return st.getTracks().forEach(t=>t.stop());
      const a=this.ctx.createAnalyser();a.fftSize=2048;this.ctx.createMediaStreamSource(st).connect(a);this.items.set(d.deviceId,{st,a,buf:new Float32Array(2048),level:0,max:0})}
    catch{this.items.set(d.deviceId,{error:'nicht verfügbar'})}}))}
  read(id){const m=this.items.get(id);if(!m?.a)return m||null;m.a.getFloatTimeDomainData(m.buf);let p=0;for(const x of m.buf)p=Math.max(p,Math.abs(x));m.level=Math.max(p,m.level*.88);m.max=Math.max(m.max*.997,p);return m}
  stop(){this.on=false;for(const m of this.items.values())m.st?.getTracks().forEach(t=>t.stop());this.ctx?.close()}}
