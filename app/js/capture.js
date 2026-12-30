// Nimmt den echten Klavierton über einen Audio-Eingang auf und richtet ihn an der ersten Note aus.
import {Output,WebMOutputFormat,BufferTarget,AudioBufferSource} from 'mediabunny';
export const capture={device:'',level:0,ctx:null,stream:null,ring:[],session:null,clock:Infinity,
  async list(){return(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId!=='communications')},
  async open(id){this.close();this.device=id;if(!id)return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:id==='default'?undefined:{exact:id},channelCount:{ideal:2},echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    if(this.device!==id)return stream.getTracks().forEach(t=>t.stop());
    this.stream=stream;const ctx=this.ctx=new AudioContext({sampleRate:48000,latencyHint:'interactive'});await ctx.audioWorklet.addModule('dist/capture-worklet.js');if(this.ctx!==ctx)return;
    const node=new AudioWorkletNode(ctx,'capture',{numberOfOutputs:1});ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination);
    stream.getAudioTracks()[0].onended=()=>{if(this.stream===stream)this.onlost?.()};
    node.port.onmessage=m=>this.chunk(m.data);await ctx.resume()},
  close(){this.stream?.getTracks().forEach(t=>t.stop());this.ctx?.close();Object.assign(this,{stream:null,ctx:null,ring:[],clock:Infinity,level:0,device:''})},
  chunk(c){const end=c.t+c.l.length/48000;this.clock=Math.min(this.clock,performance.now()-end*1000); // Uhr des Tons gegen die MIDI-Uhr
    let p=0;for(let i=0;i<c.l.length;i++)p=Math.max(p,Math.abs(c.l[i]),Math.abs(c.r[i]));this.level=Math.max(p,this.level*.8);
    this.ring.push(c);const keep=this.session?null:3;if(this.session)this.feed();else while(this.ring.length&&this.ring[0].t<end-keep)this.ring.shift()},
  begin(t0){ // t0: Zeitpunkt der ersten Note (performance.now)
    if(!this.ctx||!this.ring.length)return;const start=(t0-this.clock)/1000;
    while(this.ring.length>1&&this.ring[1].t<=start-.6)this.ring.shift();
    const out=new Output({format:new WebMOutputFormat(),target:new BufferTarget()}),src=new AudioBufferSource({codec:'opus',bitrate:192000});out.addAudioTrack(src);
    const s=this.session={out,src,offset:start-this.ring[0].t,head:[],headLen:0,failed:null,queue:null};s.queue=out.start().catch(e=>{s.failed=e})},
  feed(all){const s=this.session,n=this.ring.reduce((a,c)=>a+c.l.length,0);if(!n||(!all&&n<48000))return;
    const buf=new AudioBuffer({length:n,numberOfChannels:2,sampleRate:48000});let o=0;for(const c of this.ring){buf.copyToChannel(c.l,0,o);buf.copyToChannel(c.r,1,o);o+=c.l.length;if(s.headLen<48000*2){s.head.push(c.l);s.headLen+=c.l.length}}
    this.ring=[];s.queue=s.queue.then(()=>s.failed||s.src.add(buf)).catch(e=>{s.failed=e})},
  async end(){const s=this.session;if(!s)return null;this.feed(true);this.session=null;await s.queue;
    try{if(s.failed)throw s.failed;await s.out.finalize()}catch{return {failed:true}}
    return {blob:new Blob([s.out.target.buffer],{type:'audio/webm'}),offset:align(s),shift:0}},
  async drop(){const s=this.session;this.session=null;if(s){await s.queue;await s.out.cancel().catch(()=>{})}}};
export function align({head,headLen,offset}){ // sucht den hörbaren Anschlag um die erste Note herum
  const x=new Float32Array(headLen);let o=0;for(const h of head){x.set(h,o);o+=h.length}
  const hop=96,e=[];for(let i=0;i+hop<=x.length;i+=hop){let s=0;for(let j=0;j<hop;j++)s+=x[i+j]**2;e.push(Math.sqrt(s/hop))}
  const at=t=>Math.max(0,Math.min(e.length,Math.round(t*500))),pre=e.slice(at(offset-.5),at(offset-.08)).sort((a,b)=>a-b),win=e.slice(at(offset-.08),at(offset+.4));
  const peak=Math.max(0,...win),floor=pre.length?pre[pre.length*.9|0]:0;if(peak<.004||peak<floor*4)return offset;
  const i=win.findIndex(v=>v>Math.max(floor*3,peak*.12));return i<0?offset:(at(offset-.08)+i)/500}
