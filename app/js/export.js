// Rendert eine Aufnahme Bild für Bild als MP4, mit denselben Zeichenroutinen wie die Vorschau.
import {Output,Mp4OutputFormat,StreamTarget,CanvasSource,AudioBufferSource,getFirstEncodableVideoCodec,getFirstEncodableAudioCodec} from 'mediabunny';
import {Renderer,rangeOf} from './visual.js';
import {toNotes} from './midi.js';
import {plan} from './fingering.js';
import {Hands} from './hands.js';
import {renderAudio} from './audio.js';
export const LEAD=2000,TAIL=2000;
export async function exportVideo({rec,look,image,score,sound,speed,width,height,fps,file,signal,progress}){
  const notes=plan(toNotes(rec.events,rec.duration),look.split),hands=look.hands?new Hands(notes):null,seconds=LEAD/1000+rec.duration/1000/speed+TAIL/1000,frames=Math.ceil(seconds*fps);
  const bitrate=Math.round(width*height*fps*(height*width>4e6?.09:.13)),vcodec=await getFirstEncodableVideoCodec(['avc','vp9','av1'],{width,height,bitrate});
  if(!vcodec)throw Error('Dieser Computer kann in der Auflösung kein Video schreiben. Wähle eine kleinere.');
  progress(0,'Ton wird berechnet');const audio=sound?await renderAudio({rec,sound,speed,lead:LEAD/1000,seconds}):null;signal.throwIfAborted();
  const canvas=new OffscreenCanvas(width,height),g=canvas.getContext('2d',{alpha:false}),r=new Renderer();r.look=look;r.image=image;r.size(width,height,rangeOf(notes,look.range));
  const out=new Output({format:new Mp4OutputFormat({fastStart:false}),target:new StreamTarget(new WritableStream({write:c=>window.host.video.write(file.id,c.data,c.position)}),{chunked:true,chunkSize:4*2**20})});
  const vs=new CanvasSource(canvas,{codec:vcodec,bitrate,keyFrameInterval:2});out.addVideoTrack(vs,{frameRate:fps});let as=null,acodec=null;
  if(audio){acodec=await getFirstEncodableAudioCodec(['aac','opus'],{numberOfChannels:2,sampleRate:48000,bitrate:192000});if(!acodec)throw Error('Der Ton konnte nicht kodiert werden.');as=new AudioBufferSource({codec:acodec,bitrate:192000});out.addAudioTrack(as)}
  try{await out.start();let done=0,next=0,last=performance.now();
    const addAudio=async until=>{while(as&&done<audio.length&&done/48000<until){const n=Math.min(48000,audio.length-done),b=new AudioBuffer({length:n,numberOfChannels:2,sampleRate:48000});for(let c=0;c<2;c++)b.copyToChannel(audio.getChannelData(c).subarray(done,done+n),c);await as.add(b);done+=n}};
    for(let i=0;i<frames;i++){signal.throwIfAborted();const t=(i*1000/fps-LEAD)*speed;while(next<notes.length&&notes[next].t<=t)r.hit(notes[next++]);
      if(score)await score.prepare(width,Math.round(height*look.sheetSize),t,look.sheetDark?'#e8efee':'#15191b');r.draw(g,{notes,t,dt:1/fps,score,hands});await addAudio(i/fps+1);await vs.add(i/fps,1/fps);
      if(performance.now()-last>120){last=performance.now();progress(i/frames,'Bild '+(i+1)+' von '+frames,canvas);await new Promise(f=>setTimeout(f))}}
    await addAudio(Infinity);await out.finalize();progress(1,'Fertig');return {vcodec,acodec}}
  catch(e){await out.cancel().catch(()=>{});throw e}}
