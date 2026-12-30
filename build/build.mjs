// Bündelt die Oberfläche und kopiert die Instrumentenklänge nach app/dist.
import {build} from 'esbuild';import fs from 'node:fs';import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'),out=path.join(root,'app/dist');
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
await build({entryPoints:[root+'/app/js/main.js'],bundle:true,format:'iife',target:'chrome140',outfile:out+'/app.js',minify:true,legalComments:'linked',logLevel:'warning'});
await build({entryPoints:[root+'/app/js/score-worker.js'],bundle:true,format:'iife',target:'chrome140',outfile:out+'/score-worker.js',legalComments:'linked',logLevel:'error',external:['node:*','module','fs','path','url','crypto','ws'],define:{'import.meta.url':'""'}});
fs.copyFileSync(root+'/app/js/capture-worklet.js',out+'/capture-worklet.js');
const SHARP={'C#':1,'D#':3,'F#':6,'G#':8,'A#':10,Cs:1,Ds:3,Fs:6,Gs:8,As:10,C:0,D:2,E:4,F:5,G:7,A:9,B:11},index={};
const take=(name,dir)=>{index[name]=[];fs.mkdirSync(`${out}/samples/${name}`,{recursive:true});
  for(const f of fs.readdirSync(dir)){const m=f.match(/^([A-G][s#]?)(\d)(v\d+)?\.mp3$/);if(!m)continue;
    const n=SHARP[m[1]]+12*(+m[2]+1);fs.copyFileSync(path.join(dir,f),`${out}/samples/${name}/${n}.mp3`);index[name].push(n)}
  index[name].sort((a,b)=>a-b);if(!index[name].length)throw Error('Keine Klänge für '+name)};
for(const v of [4,8,12])take('piano'+v,`${root}/node_modules/@audio-samples/piano-mp3-velocity${v}/audio`);
for(const i of ['trumpet','organ','violin','harp'])take(i,`${root}/node_modules/tonejs-instrument-${i}-mp3`);
fs.writeFileSync(out+'/samples/index.json',JSON.stringify(index));
