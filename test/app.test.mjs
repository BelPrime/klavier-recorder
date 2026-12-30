// Startet das echte Programm und prüft Aufnahme, Klang, Import und Video-Export.
import {_electron as electron} from 'playwright-core';import assert from 'node:assert';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import http from 'node:http';import dgram from 'node:dgram';import {zipSync,strToU8} from 'fflate';
const root=path.resolve(import.meta.dirname,'..'),out=path.join(root,'test/out');fs.mkdirSync(out,{recursive:true});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kr-')),video=path.join(out,'export.mp4');fs.rmSync(video,{force:true});
const exe=process.env.KR_EXE;
const launch=()=>electron.launch({executablePath:exe||undefined,args:[...(exe?[]:[root]),...(process.platform==='linux'?['--no-sandbox']:[]),'--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required'],env:{...process.env,KR_PROFIL:tmp,KR_VIDEO:video,KR_PDF:out+'/noten.pdf'}});
let app=await launch(),p=await app.firstWindow();const errs=[];const watch=p=>{p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()))};watch(p);p.setDefaultTimeout(15000);
const shot=n=>p.screenshot({path:path.join(out,n+'.png')}),ok=m=>console.log('ok  '+m);
try{
  await p.waitForFunction(()=>window.kr);await p.waitForTimeout(500);await shot('1-start');
  console.log('Version',await p.evaluate(()=>host.version()));
  const m=await p.evaluate(()=>navigator.requestMIDIAccess().then(m=>'frei, Eingänge: '+m.inputs.size,e=>e.name));
  if(process.platform==='win32')assert.match(m,/^frei/);else assert.notEqual(m,'NotAllowedError');ok('MIDI-Zugriff '+m); // unter Linux fehlt oft nur das MIDI-System
  // Aufnahme mit Originalton
  await p.click('#rec');assert(await p.isVisible('#ask'));assert.equal(await p.evaluate(()=>kr.rec.state||null),null);await p.waitForFunction(()=>document.querySelectorAll('#audioin input').length>1);
  await p.waitForSelector('#audioin label.best');ok('Erste Aufnahme fragt nach dem Originalton, Pegel schlägt aus');await p.click('#audioin label.best');await p.waitForFunction(()=>kr.capture.ring.length>20);await p.waitForTimeout(600);await shot('2-einstellungen');await p.click('#settings .main');assert.match(await p.textContent('#src'),/^\s*Originalton: .*Fake/);
  await p.click('#rec');
  await p.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),k=(...d)=>kr.handle(d,performance.now(),'midi');k(0x90,60,80);await w(600);k(0xb0,64,127);k(0x80,60,0);k(0x90,66,110);await w(900);k(0x80,66,0);k(0xb0,64,0);k(0x90,72,60);await w(700)});
  await shot('3-aufnahme');await p.click('#rec');await p.waitForFunction(()=>kr.player.rec);
  const r=await p.evaluate(async()=>{const r=kr.player.rec,b=await new OfflineAudioContext(2,1,48000).decodeAudioData(await r.audio.blob.arrayBuffer());return{n:kr.player.notes.length,d:r.duration,len:b.duration,off:r.audio.offset}});
  assert.equal(r.n,3);assert(r.len>r.d/1000+.3&&r.len<r.d/1000+1.5,JSON.stringify(r));assert(r.off>0&&r.off<1.2);ok('Aufnahme mit Originalton '+JSON.stringify(r));
  await p.click('#play');await p.waitForTimeout(3300);
  const s=await p.evaluate(()=>({playing:kr.player.playing,paused:kr.orig.el.paused,drift:kr.orig.el.currentTime*1000-kr.orig.zero()*1000-kr.player.at()}));assert(s.playing&&!s.paused&&Math.abs(s.drift)<40,JSON.stringify(s));ok('Originalton läuft synchron, Abweichung '+s.drift.toFixed(1)+' ms');await p.click('#play');
  assert(await p.evaluate(()=>kr.orig.el.paused));
  // Import
  const nt=(st,o,d,x='',staff=1)=>`<note><pitch><step>${st}</step><octave>${o}</octave></pitch><duration>${d}</duration>${x}<staff>${staff}</staff></note>`;
  const xml=`<?xml version="1.0"?><score-partwise><work><work-title>Testblatt</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>2</divisions></attributes><direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type><sound tempo="120"/></direction><direction><direction-type><dynamics><p/></dynamics></direction-type></direction>
  ${nt('C',4,4)}<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><staff>1</staff></note>${nt('G',4,4,'<tie type="start"/>')}<backup><duration>8</duration></backup>${nt('C',3,8,'',2)}</measure>
  <measure number="2"><barline location="left"><ending number="1" type="start"/></barline>${nt('G',4,8,'<tie type="stop"/>')}<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline></measure>
  <measure number="3"><barline location="left"><ending number="2" type="start"/></barline><direction><sound tempo="60"/></direction><note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>8</duration><staff>1</staff></note><barline location="right"><ending number="2" type="stop"/></barline></measure></part></score-partwise>`;
  fs.writeFileSync(tmp+'/a.musicxml',xml);fs.writeFileSync(tmp+'/b.mxl',zipSync({'META-INF/container.xml':strToU8('<container><rootfiles><rootfile full-path="s.xml"/></rootfiles></container>'),'s.xml':strToU8(xml)}));
  const imp=async f=>{const n=await p.evaluate(()=>kr.recordings.length);await p.setInputFiles('#file',f);await p.waitForFunction(n=>kr.recordings.length>n,n);return p.evaluate(()=>({name:kr.player.rec.name,notes:kr.player.notes.map(n=>[n.n,Math.round(n.t),Math.round(n.end),n.track,n.v])}))};
  const a=await imp(tmp+'/a.musicxml'),want=[[60,0,988,0,48],[64,0,988,0,48],[48,0,1988,1,48],[67,1000,3988,0,48],[60,4000,4988,0,48],[64,4000,4988,0,48],[48,4000,5988,1,48],[67,5000,5988,0,48],[66,6000,9988,0,48]];
  const key=l=>l.map(String).sort();assert.deepEqual(key(a.notes),key(want));assert.equal(a.name,'Testblatt');assert.deepEqual((await imp(tmp+'/b.mxl')).notes,a.notes);ok('MusicXML und MXL mit Wiederholung, Volten, Haltebogen, Tempo');
  await p.evaluate(()=>document.querySelector('#play').click());await p.waitForFunction(()=>kr.player.at()>300);
  assert.equal(await p.evaluate(()=>kr.inst.p?.inst.id),'piano');assert((await p.evaluate(()=>kr.inst.p.voices.size))>0);ok('ohne Originalton spielt der Flügel');await p.click('#play');
  // Notenblatt: Aufnahme, MusicXML und MIDI
  const onLine=()=>p.waitForFunction(()=>kr.sheet.now(),null,{timeout:30000}).then(()=>p.evaluate(()=>{const s=kr.sheet.score,seen=new Set();let max=0;for(const m of s.marks){if(m.at===null||seen.has(m.at))continue;seen.add(m.at);const same=s.marks.filter(x=>x.at===m.at).map(x=>Math.abs(x.box.x+x.box.w/2-s.xAt(m.at)));max=Math.max(max,Math.min(...same))}return{noten:s.marks.length,takte:s.bars.length,abweichung:+max.toFixed(2)}}));
  await p.click('#sheetbtn');const s1=await onLine();assert(s1.noten>=9&&s1.abweichung<1,JSON.stringify(s1));
  await p.evaluate(()=>{const r=kr.recordings.find(x=>x.audio);kr.player.load(r)});await p.evaluate(()=>kr.sheet.want());const s2=await onLine();assert(s2.noten>=3&&s2.abweichung<1,JSON.stringify(s2));
  await p.evaluate(()=>{const e=[],d=480;for(let i=0;i<400*4;i++)e.push([i*d,0x90,60+[0,4,7,12][i%4],80],[i*d+440,0x80,60+[0,4,7,12][i%4],0]);kr.player.load({id:'lang',name:'Lang',events:e,duration:400*4*d})});await p.evaluate(()=>kr.sheet.want());const s3=await onLine();assert(s3.takte===400&&s3.abweichung<1,JSON.stringify(s3));
  await p.evaluate(()=>kr.player.seek(700000));await p.waitForTimeout(600);await shot('6-notenzeile-lang');ok('Notenzeile trifft den Strich '+JSON.stringify([s1,s2,s3]));
  await p.evaluate(()=>{const r=kr.recordings.find(x=>x.audio);kr.player.load(r);kr.player.seek(0);return kr.sheet.want()});await onLine();await p.waitForFunction(()=>[...kr.sheet.score.sets.values()].some(s=>s.get(0)?.img));await p.waitForTimeout(100);
  await shot('7-notenzeile-aufnahme');
  await p.evaluate(()=>{kr.player.load(kr.recordings[0]);document.querySelector('#expbtn').click()});await p.click('#pdf');await p.waitForFunction(()=>document.querySelector('#toast span').textContent.includes('Notenblatt gespeichert'));const pdf=fs.readFileSync(out+'/noten.pdf');assert(pdf.subarray(0,4).toString()==='%PDF'&&pdf.length>8000);ok('Noten-PDF '+pdf.length+' Byte');
  // Hände und Fingersatz
  const px=()=>p.evaluate(()=>kr.view.pad);assert.equal(await px(),0);await p.click('#handsbtn');await p.click('#fingbtn');await p.waitForTimeout(300);assert((await px())>20);
  const fi=await p.evaluate(()=>kr.player.notes.every(n=>n.finger>=1&&n.finger<=5&&(n.hand===0||n.hand===1)));assert(fi);await p.evaluate(()=>kr.sheet.want());await onLine();assert(await p.evaluate(()=>[...kr.sheet.score.marks].length>0));
  await p.evaluate(()=>{kr.player.seek(1500)});await p.waitForTimeout(500);await shot('8-haende');await p.click('#expbtn');await p.evaluate(()=>{document.querySelector('#toast span').textContent=''});await p.click('#pdf');await p.waitForFunction(()=>document.querySelector('#toast span').textContent.includes('Notenblatt gespeichert'));assert(fs.readFileSync(out+'/noten.pdf').length>8000);ok('Hände, Fingersatz und PDF mit Fingersatz');
  // Lernmodus und LED-Streifen mit nachgebautem WLED-Controller
  const udp=dgram.createSocket('udp4').unref();let strip=null;udp.on('message',m=>strip=m);await new Promise(r=>udp.bind(0,'127.0.0.1',r));
  const web=http.createServer((q,a)=>a.end(q.url==='/json/info'?JSON.stringify({name:'Testleiste',udpport:udp.address().port,leds:{count:288}}):'{}'));await new Promise(r=>web.listen(0,'127.0.0.1',r));web.unref();
  const lit=()=>{const o={};if(strip)for(let i=0;i<288;i++){const c=[...strip.subarray(4+i*3,7+i*3)];if(c.some(x=>x))o[i]=c.join()}return o},until=async(f,w)=>{for(let i=0;i<60;i++){if(f())return;await new Promise(r=>setTimeout(r,50))}assert.fail(w+' '+JSON.stringify(lit()))};
  await p.click('#setbtn');await p.click('#ledbtn');await p.fill('#ledhost','127.0.0.1:1');await p.click('#ledconnect');await p.waitForFunction(()=>document.querySelector('#ledmsg').textContent.includes('antwortet kein'));
  await p.fill('#ledhost','http://127.0.0.1:'+web.address().port+'/');await p.click('#ledconnect');await p.waitForSelector('#ledset:not([hidden])');await until(()=>lit()[1]&&lit()[174]&&lit()[79],'Einrichtung');await p.waitForTimeout(150);await shot('9-led');await p.click('#led .main');
  await p.evaluate(()=>{const e=[];for(const[t,n,d]of[[0,60,400],[0,48,900],[500,64,400],[1000,64,400]])e.push([t,0x90|(n<55?1:0),n,80],[t+d,0x80|(n<55?1:0),n,0]);e.sort((a,b)=>a[0]-b[0]);kr.player.load({id:'ueb',name:'Üben',events:e,duration:1500})});
  const taste=(n,on)=>p.evaluate(([n,on])=>kr.handle([on?0x90:0x80,n,on?80:0],performance.now(),'midi'),[n,on]),st=()=>p.evaluate(()=>({i:kr.learn.run.idx,f:kr.learn.run.errors,pos:kr.player.pos}));
  await p.click('#learn');await p.waitForFunction(()=>kr.player.pos===0,null,{timeout:9000});await p.waitForTimeout(400);assert.equal((await st()).pos,0);await until(()=>Object.values(lit()).includes('0,128,56')&&Object.values(lit()).includes('0,56,128'),'beide Hände');
  await taste(61,1);await until(()=>Object.values(lit()).includes('128,0,0'),'falsche Taste');await shot('10-ueben');await taste(61,0);await taste(60,1);await p.waitForTimeout(100);assert.equal((await st()).i,0);await taste(48,1);assert.deepEqual((await st()).i,1);await taste(60,0);await taste(48,0);
  await p.waitForFunction(()=>kr.player.pos===500);await taste(64,1);await taste(64,0);await p.waitForFunction(()=>kr.player.pos===1000);await taste(64,1);await taste(64,0);await p.waitForFunction(()=>document.querySelector('#toast span').textContent.includes('Geschafft! 67 %'));
  await p.click('#toast button');await p.selectOption('#lhand','0');await p.waitForFunction(()=>kr.learn.run.hand===0&&kr.player.pos===0,null,{timeout:9000});await taste(60,1);await taste(60,0);assert.equal((await st()).i,1);assert(await p.evaluate(()=>kr.inst.p?.voices.size>0));
  await p.click('#learn');await p.evaluate(()=>{kr.leds.c.on=false});udp.close();web.close();ok('Lernmodus wartet auf die richtigen Tasten, LED-Streifen zeigt sie an');
  // Aussehen
  await p.click('#lookbtn');await p.evaluate(()=>{document.querySelector('#list li:last-child .open').click()});
  await p.evaluate(()=>{const l=kr.recordings;kr.player.load(l.find(x=>x.name==='Testblatt'))});
  for(const n of ['Neon','Glut','Eis','Regenbogen','Papier']){await p.click(`#presets [data-name=${n}]`);await p.evaluate(()=>{kr.player.seek(-300);kr.player.play()});await p.waitForTimeout(900);await shot('look-'+n);await p.evaluate(()=>kr.player.pause())}
  await p.click('#presets [data-name=Neon]');await p.selectOption('[data-k=range]','played');
  // Video
  await p.selectOption('#sound','violin');await p.evaluate(()=>kr.player.load(kr.recordings[0]));await p.click('#expbtn');await p.click('#video');await p.selectOption('#xres',process.env.KR_RES||'720');await shot('4-export');const t=Date.now();await p.click('#xgo');await p.waitForTimeout(1500);await shot('5-export');
  await p.waitForFunction(()=>window.lastExport||(document.querySelector('#toast span').textContent.includes('fehlgeschlagen')&&'x'),null,{timeout:150000});
  const u=await p.evaluate(()=>window.lastExport||{error:document.querySelector('#toast span').textContent});assert(u.vcodec,JSON.stringify(u));ok(`Video ${JSON.stringify(u)} in ${((Date.now()-t)/1000).toFixed(1)} s, ${(fs.statSync(video).size/1e6).toFixed(1)} MB`);
  if(process.platform==='win32'){assert.equal(u.vcodec,'avc')}
  // Notenblatt als PDF; unter Linux nur mit KR_AUDIVERIS
  let songs=3;if(exe||process.env.KR_AUDIVERIS){
    await p.setInputFiles('#file',root+'/test/notenblatt.pdf');await p.waitForSelector('#omr[open]');await p.waitForTimeout(3000);await p.click('#omrcancel');await p.waitForTimeout(1500);assert.equal(await p.evaluate(()=>kr.recordings.length),3);ok('PDF-Erkennung abgebrochen');
    const t=Date.now();await p.setInputFiles('#file',root+'/test/notenblatt.pdf');await p.waitForFunction(()=>kr.recordings.length===4||document.querySelector('#toast span').textContent.includes('keine Noten'),null,{timeout:150000});
    const hand=h=>p.evaluate(h=>kr.player.notes.filter(n=>n.track===h).map(n=>n.n).join(),h);
    assert.equal(await hand(0),'64,64,65,67,67,65,64,62,60,60,62,64,64,62,62,60,64,64,65,67,67,65,64,62,60,60,62,64,62,60,60,60');assert.equal(await hand(1),'48,52,43,43,48,52,43,43,48,52,43,43,48,52,43,43');songs=4;ok(`Noten aus PDF gelesen in ${((Date.now()-t)/1000).toFixed(0)} s`)
    // drei Seiten: volle Seite, einzelner kurzer Takt, Seite ohne Noten
    await p.setInputFiles('#file',root+'/test/mehrseitig.pdf');await p.waitForFunction(()=>kr.recordings.length===5||document.querySelector('#toast span').textContent.includes('keine Noten'),null,{timeout:150000});songs=5;
    assert.equal(await hand(0),'64,64,65,67,67,65,64,62,60,60,62,64,64,62,62,60,64,64,65,67,67,65,64,62,60,60,62,64,62,60,60,60,72,67');assert.equal(await hand(1),'48,52,43,43,48,52,43,43,48,52,43,43,48,52,43,43,48');
    assert.match(await p.evaluate(()=>document.querySelector('#toast span').textContent),/Seite 3/);ok('kurze letzte Zeile gelesen, Seite ohne Noten übersprungen')}
  // Neustart: alles noch da
  await app.close();app=await launch();p=await app.firstWindow();watch(p);await p.waitForFunction(n=>window.kr?.recordings.length===n,songs);assert.equal(await p.evaluate(()=>kr.recordings.filter(r=>r.audio?.blob.size>1000).length),1);assert.equal(await p.evaluate(()=>kr.look.c1),'#ff4fa3');ok('Aufnahmen und Aussehen überstehen einen Neustart');
  assert.deepEqual(errs,[]);console.log('Alles bestanden');
}catch(e){console.error(e,errs);await shot('fehler').catch(()=>{});process.exitCode=1}finally{await app.close().catch(()=>{});fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5})}
