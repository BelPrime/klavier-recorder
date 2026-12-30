// Klangerzeugung. Dieselben Klassen laufen live und beim Video-Export (OfflineAudioContext).
import {isOn,isOff,isPedal} from './midi.js';
export const INSTRUMENTS={
  piano:{name:'Konzertflügel',layers:[['piano4',45],['piano8',85],['piano12',128]],gain:.55,release:.12,curve:1.5},
  trumpet:{name:'Trompete',layers:[['trumpet',128]],gain:.34,release:.07,curve:1.1,loop:true},
  organ:{name:'Orgel',layers:[['organ',128]],gain:.3,release:.09,curve:.25,loop:true},
  violin:{name:'Geige',layers:[['violin',128]],gain:.36,release:.16,curve:1.1,loop:true,attack:.02},
  harp:{name:'Harfe',layers:[['harp',128]],gain:.6,release:.5,curve:1.3}};

let index;const cache=new Map();
export function loadInstrument(id){
  if(!cache.has(id)){const p=load(id);cache.set(id,p);p.catch(()=>cache.delete(id))}return cache.get(id)}
async function load(id){
  index??=await(await fetch('dist/samples/index.json')).json();
  const def=INSTRUMENTS[id],dec=new OfflineAudioContext(2,1,48000);
  const layers=await Promise.all(def.layers.map(async([name,max])=>{
    const list=await Promise.all(index[name].map(async n=>prepare(n,await dec.decodeAudioData(await(await fetch(`dist/samples/${name}/${n}.mp3`)).arrayBuffer()),def.loop)));
    if(def.loop)for(const s of list)s.gain=1/s.level; // einzeln gesampelte Töne angleichen
    else{const l=list.map(s=>s.level).sort((a,b)=>a-b)[list.length>>1];for(const s of list)s.gain=1/l}
    return {max,list}}));
  return {...def,id,layers}}
function prepare(n,buf,loop){
  const rate=buf.sampleRate,d=buf.getChannelData(0);let peak=0;for(let i=0;i<d.length;i++){const a=Math.abs(d[i]);if(a>peak)peak=a}
  let on=0;while(on<d.length&&Math.abs(d[on])<peak*.03)on++;
  const s={n,buf,offset:Math.max(0,on/rate-.003),level:peak||1};
  if(loop){ // Schleife mit Überblendung aus dem ausgehaltenen Teil
    let end=d.length-1;const block=rate/20|0,rms=i=>{let x=0;for(let j=i;j<i+block&&j<d.length;j++)x+=d[j]*d[j];return Math.sqrt(x/block)};
    const mid=rms(d.length*.35|0);while(end>d.length*.4&&rms(end-block)<mid*.7)end-=block;
    end-=block;const start=Math.max(on+rate*.4,end*.35)|0,x=Math.min((end-start)/2,start-on,rate*.35)|0;
    if(x>500){for(let c=0;c<buf.numberOfChannels;c++){const b=buf.getChannelData(c);for(let i=0;i<x;i++){const p=i/x;b[end-x+i]=b[end-x+i]*Math.cos(p*Math.PI/2)+b[start-x+i]*Math.sin(p*Math.PI/2)}}
      s.loop=[start/rate,end/rate]}
    s.level=Math.max(.02,mid*2.6)}
  return s}

export function makeBus(ctx){
  const bus=ctx.createGain(),comp=ctx.createDynamicsCompressor(),rev=ctx.createConvolver(),wet=ctx.createGain(),out=ctx.createGain();
  comp.threshold.value=-10;comp.ratio.value=5;comp.attack.value=.003;comp.release.value=.2;wet.gain.value=.16;out.gain.value=.85;
  const len=ctx.sampleRate*1.9|0,ir=ctx.createBuffer(2,len,ctx.sampleRate);let r=1234567; // fester Startwert, damit jeder Export gleich klingt
  for(let c=0;c<2;c++){const b=ir.getChannelData(c);let lp=0;for(let i=0;i<len;i++){r=r*16807%2147483647;const x=(r/1073741823-1)*Math.exp(-i/len*6.5);lp+=(x-lp)*(.75-.6*i/len);b[i]=lp}}
  rev.buffer=ir;bus.connect(comp);bus.connect(rev).connect(wet).connect(comp);comp.connect(out).connect(ctx.destination);return bus}

export class Player{ // Zeiten in Sekunden auf der Uhr des Kontexts
  constructor(ctx,dest,inst){Object.assign(this,{ctx,dest,inst,voices:new Map(),held:new Set(),ped:false})}
  send(e,t){t=Math.max(this.ctx.currentTime,t);
    if(isOn(e))this.on(e[2],e[3],t);else if(isOff(e)){this.held.delete(e[2]);if(!this.ped)this.kill(e[2],t)}
    else if(isPedal(e)){this.ped=e[3]>=64;if(!this.ped)for(const n of [...this.voices.keys()])if(!this.held.has(n))this.kill(n,t)}}
  on(n,v,t){this.kill(n,t);const I=this.inst,list=I.layers.find(l=>v<l.max).list,s=list.reduce((a,b)=>Math.abs(b.n-n)<Math.abs(a.n-n)?b:a);
    const src=this.ctx.createBufferSource(),g=this.ctx.createGain(),vol=I.gain*(v/127)**I.curve*s.gain,at=I.attack||.002;
    src.buffer=s.buf;src.playbackRate.value=2**((n-s.n)/12);if(s.loop){src.loop=true;[src.loopStart,src.loopEnd]=s.loop}
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+at);src.connect(g).connect(this.dest);src.start(t,s.offset);
    const voice={src,g,t:t+at};this.voices.set(n,voice);this.held.add(n);src.onended=()=>{g.disconnect();if(this.voices.get(n)===voice)this.voices.delete(n)}}
  kill(n,t){const v=this.voices.get(n);if(!v)return;t=Math.max(t,v.t);const r=this.inst.release;v.g.gain.setTargetAtTime(0,t,r);v.src.stop(t+r*8);this.voices.delete(n)}
  stop(){this.ped=false;this.held.clear();const t=this.ctx.currentTime;for(const n of [...this.voices.keys()]){const v=this.voices.get(n);v.g.gain.cancelScheduledValues(t);v.g.gain.setTargetAtTime(0,t,.04);v.src.stop(Math.max(t,v.t)+.3);this.voices.delete(n)}}}

export async function renderAudio({rec,sound,speed,lead,seconds}){ // liefert einen AudioBuffer für den Export
  const ctx=new OfflineAudioContext(2,Math.ceil(seconds*48000),48000);
  if(sound==='original'){const b=await ctx.decodeAudioData(await rec.audio.blob.arrayBuffer()),s=ctx.createBufferSource(),o=rec.audio.offset+(rec.audio.shift||0)/1000-lead;
    s.buffer=b;s.connect(ctx.destination);o>=0?s.start(0,o):s.start(-o)}
  else{const p=new Player(ctx,makeBus(ctx),await loadInstrument(sound));for(const e of rec.events)p.send(e,lead+e[0]/1000/speed)}
  return ctx.startRendering()}
