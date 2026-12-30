'use strict';
const {app,BrowserWindow,ipcMain,dialog,protocol,net,session,shell,nativeImage}=require('electron');
const path=require('node:path'),fs=require('node:fs'),dgram=require('node:dgram'),os=require('node:os'),{pathToFileURL}=require('node:url'),{spawn}=require('node:child_process');
const {autoUpdater}=require('electron-updater'),{unzipSync,strFromU8}=require('fflate'),{extendShort,toPdf}=require('./notenblatt.cjs');
const ROOT=path.join(__dirname,'..','app'),HOME='app://klavier/index.html';
if(process.env.KR_PROFIL)app.setPath('userData',process.env.KR_PROFIL); // eigenes Profil für automatische Tests
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
if(!app.requestSingleInstanceLock())app.quit();
let win;
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});

app.whenReady().then(()=>{
  protocol.handle('app',req=>{
    const file=path.normalize(path.join(ROOT,decodeURIComponent(new URL(req.url).pathname)));
    return file.startsWith(ROOT+path.sep)?net.fetch(pathToFileURL(file).href):new Response('',{status:403})});
  // Chromium fragt für jeden MIDI-Zugriff „midiSysex“ ab, auch ohne SysEx.
  const ok=new Set(['midi','midiSysex','media','fullscreen','speaker-selection']),own=u=>String(u||'').startsWith('app://klavier');
  session.defaultSession.setPermissionRequestHandler((wc,perm,cb)=>cb(ok.has(perm)&&own(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc,perm,origin)=>ok.has(perm)&&own(origin));
  win=new BrowserWindow({width:1440,height:900,minWidth:900,minHeight:600,backgroundColor:'#10181c',autoHideMenuBar:true,show:false,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}});
  win.setMenu(null);win.once('ready-to-show',()=>win.show());
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  // Offene Aufnahme oder laufender Export: vor dem Schließen nachfragen.
  win.webContents.on('will-prevent-unload',e=>{if(dialog.showMessageBoxSync(win,{type:'warning',buttons:['Weiterarbeiten','Trotzdem schließen'],defaultId:0,cancelId:0,
    message:'Es läuft noch eine Aufnahme oder ein Video-Export.',detail:'Beim Schließen geht der Rest verloren.'})===1)e.preventDefault()});
  win.on('closed',()=>{for(const v of videos.values())discard(v);stopOmr()});
  win.loadURL(HOME);
});
app.on('window-all-closed',()=>app.quit());

/* ---------- Video-Datei schreiben ---------- */
const videos=new Map();let nextId=1;
function discard(v){try{fs.closeSync(v.fd)}catch{}try{fs.unlinkSync(v.tmp)}catch{}videos.delete(v.id)}
ipcMain.handle('video:open',async(e,name)=>{
  let file=process.env.KR_VIDEO;
  if(!file){const r=await dialog.showSaveDialog(win,{title:'Video speichern',defaultPath:path.join(app.getPath('videos'),name+'.mp4'),filters:[{name:'MP4-Video',extensions:['mp4']}]});if(r.canceled)return null;file=r.filePath}
  const v={id:nextId++,file,tmp:file+'.unfertig'};v.fd=fs.openSync(v.tmp,'w');videos.set(v.id,v);return {id:v.id,file}});
ipcMain.handle('video:write',(e,id,data,pos)=>new Promise((ok,no)=>{const v=videos.get(id);if(!v)return no(Error('Export beendet'));
  fs.write(v.fd,data,0,data.length,pos,(err,n)=>err||n!==data.length?no(err||Error('Datei unvollständig')):ok())}));
ipcMain.handle('video:finish',(e,id)=>{const v=videos.get(id);fs.closeSync(v.fd);fs.renameSync(v.tmp,v.file);videos.delete(id);return v.file});
ipcMain.handle('video:cancel',(e,id)=>{const v=videos.get(id);if(v)discard(v)});
/* ---------- Notenblatt als PDF ---------- */
ipcMain.handle('pdf',async(e,name,pages)=>{
  let file=process.env.KR_PDF;
  if(!file){const r=await dialog.showSaveDialog(win,{title:'Notenblatt speichern',defaultPath:path.join(app.getPath('documents'),name+'.pdf'),filters:[{name:'PDF',extensions:['pdf']}]});if(r.canceled)return null;file=r.filePath}
  const tmp=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'klavier-pdf-')),'noten.html'),w=new BrowserWindow({show:false,webPreferences:{javascript:false,sandbox:true}});
  try{fs.writeFileSync(tmp,`<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><style>@page{size:A4;margin:0}body{margin:0}div{width:210mm;height:296.8mm;overflow:hidden;break-after:page}div:last-child{break-after:auto}div>svg{width:210mm;height:297mm;display:block}</style>${pages.map(p=>`<div>${p}</div>`).join('')}`);
    await w.loadFile(tmp);fs.writeFileSync(file,await w.webContents.printToPDF({pageSize:'A4',printBackground:true,preferCSSPageSize:true,margins:{top:0,bottom:0,left:0,right:0}}));return file}
  finally{w.destroy();fs.rm(path.dirname(tmp),{recursive:true,force:true},()=>{})}});
ipcMain.handle('show',(e,file)=>shell.showItemInFolder(String(file)));

/* ---------- Notenblätter aus PDF oder Bild (Audiveris, wird mitgeliefert) ---------- */
const OMR=process.env.KR_AUDIVERIS||path.join(process.resourcesPath,'audiveris','Audiveris.exe');
let omrProc=null,omrStopped=false;
function stopOmr(){if(!omrProc)return;omrStopped=true; // der Starter ruft unter Windows einen zweiten Prozess auf, deshalb den ganzen Baum beenden
  if(process.platform==='win32')spawn('taskkill',['/T','/F','/PID',String(omrProc.pid)],{windowsHide:true,stdio:'ignore'});else omrProc.kill()}
ipcMain.handle('omr:cancel',stopOmr);
ipcMain.handle('omr:run',async(e,name,bytes)=>{
  if(!fs.existsSync(OMR))return {error:'fehlt'};
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'klavier-noten-')),src=path.join(dir,'noten'+path.extname(String(name)).toLowerCase().replace(/[^.a-z]/g,''));
  const out=path.join(dir,'aus'),pre=path.join(dir,'vor');
  const run=(...args)=>omrStopped?Promise.resolve():new Promise((ok,no)=>{omrProc=spawn(OMR,['-batch',...args],{windowsHide:true,stdio:'ignore'});omrProc.on('error',no);omrProc.on('exit',ok)});
  const find=(d,re)=>fs.existsSync(d)?fs.readdirSync(d,{recursive:true}).map(String).filter(f=>re.test(f)).sort((a,b)=>a.localeCompare(b,'de',{numeric:true})).map(f=>path.join(d,f)):[];
  try{fs.writeFileSync(src,bytes);omrStopped=false;let input=src;
    // 1. Seiten einlesen und zu kurze Notenzeilen verlängern, die Audiveris sonst weglässt
    await run('-step','BINARY','-output',pre,'--',src);
    const book=find(pre,/\.omr$/i)[0];
    if(book&&!omrStopped)try{const zip=unzipSync(fs.readFileSync(book),{filter:f=>/BINARY\.png$/.test(f.name)});
      const pages=Object.keys(zip).sort((a,b)=>a.localeCompare(b,'de',{numeric:true})).map(k=>{const im=nativeImage.createFromBuffer(Buffer.from(zip[k])),{width:w,height:h}=im.getSize(),b=im.toBitmap(),px=new Uint8Array(w*h);for(let i=0;i<px.length;i++)px[i]=b[i*4]<128?1:0;return {w,h,px}});
      if(pages.length&&pages.every(p=>p.w)&&extendShort(pages)){input=path.join(dir,'noten-lang.pdf');fs.writeFileSync(input,toPdf(pages))}}catch(err){console.warn('Vorbereitung übersprungen:',err.message)}
    // 2. Noten erkennen
    await run('-transcribe','-export','-output',out,'--',input);
    // 3. Eine Seite ohne Noten bricht den Export ab. Dann die übrigen Seiten ausgeben.
    const read=find(out,/\.omr$/i)[0];if(!find(out,/\.mxl$/i).length&&read)await run('-export','-output',out,'--',read);
    if(omrStopped)return {error:'abbruch'};
    let skipped=[];if(read)try{const x=strFromU8(unzipSync(fs.readFileSync(read),{filter:f=>f.name==='book.xml'})['book.xml']);skipped=[...x.matchAll(/<sheet\b[^>]*>/g)].filter(m=>/invalid="true"/.test(m[0])).map(m=>+m[0].match(/number="(\d+)"/)[1])}catch{}
    const files=find(out,/\.(mxl|musicxml|xml)$/i);
    return files.length?{skipped,files:files.map(f=>({name:path.basename(f),data:fs.readFileSync(f)}))}:{error:'nichts'};
  }catch(err){return {error:String(err.message)}}finally{omrProc=null;fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:500},()=>{})}});

/* ---------- LED-Streifen mit WLED ---------- */
const HOST=/^[a-z0-9]([a-z0-9.-]{0,252}[a-z0-9])?(:\d{1,5})?$/i;let udp=null;
function socket(){if(!udp){udp=dgram.createSocket('udp4');udp.on('error',()=>{try{udp.close()}catch{}udp=null});udp.unref()}return udp}
async function ledInfo(host){if(!HOST.test(String(host)))return null;
  try{const r=await fetch('http://'+host+'/json/info',{signal:AbortSignal.timeout(4000),redirect:'error'}),i=await r.json(),count=i?.leds?.count;
    if(!Number.isInteger(count)||count<1||count>5000)return null;return {host:String(host),name:String(i.name||'WLED').slice(0,60),count,port:Number.isInteger(i.udpport)&&i.udpport>0&&i.udpport<65536?i.udpport:21324}}catch{return null}}
ipcMain.handle('led:info',(e,host)=>ledInfo(host));
ipcMain.on('led:send',(e,host,port,data)=>{if(!HOST.test(String(host))||!(port>0&&port<65536)||!(data instanceof Uint8Array)||data.length>1472)return;try{socket().send(data,port,String(host).split(':')[0],()=>{})}catch{}});
// Sucht WLED-Geräte im eigenen Netz (mDNS-Frage nach _wled._tcp.local)
ipcMain.handle('led:find',()=>new Promise(done=>{const s=dgram.createSocket('udp4'),ips=new Set(),q=Buffer.concat([Buffer.from([0,0,0,0,0,1,0,0,0,0,0,0]),...['_wled','_tcp','local'].map(x=>Buffer.concat([Buffer.from([x.length]),Buffer.from(x)])),Buffer.from([0,0,12,0x80,1])]);
  const end=async()=>{try{s.close()}catch{}done((await Promise.all([...ips].slice(0,8).map(ledInfo))).filter(Boolean))};
  s.on('error',end);s.on('message',(m,r)=>{if(m.includes('_wled'))ips.add(r.address)});
  s.bind(0,()=>{const addrs=Object.values(os.networkInterfaces()).flat().filter(a=>a.family==='IPv4'&&!a.internal);const ask=()=>{for(const a of addrs)try{s.setMulticastInterface(a.address);s.send(q,5353,'224.0.0.251',()=>{})}catch{}};ask();setTimeout(ask,700);setTimeout(end,2200)})}));

/* ---------- Updates ---------- */
autoUpdater.autoDownload=false;autoUpdater.autoInstallOnAppQuit=true;
const say=s=>win&&!win.isDestroyed()&&win.webContents.send('update',s);
autoUpdater.on('update-available',i=>say({state:'neu',version:i.version}));
autoUpdater.on('update-not-available',()=>say({state:'aktuell'}));
autoUpdater.on('download-progress',p=>say({state:'laden',percent:Math.round(p.percent)}));
autoUpdater.on('update-downloaded',i=>say({state:'fertig',version:i.version}));
autoUpdater.on('error',()=>say({state:'fehler'}));
ipcMain.handle('version',()=>app.getVersion());
ipcMain.handle('update:check',()=>{if(!app.isPackaged)return say({state:'fehler'});return autoUpdater.checkForUpdates().then(()=>{},()=>{})});
ipcMain.handle('update:load',()=>autoUpdater.downloadUpdate().then(()=>{},()=>{}));
ipcMain.handle('update:install',()=>autoUpdater.quitAndInstall(true,true));
