'use strict';
const {app,BrowserWindow,ipcMain,dialog,protocol,net,session,shell}=require('electron');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{pathToFileURL}=require('node:url'),{spawn}=require('node:child_process');
const {autoUpdater}=require('electron-updater');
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
  try{fs.writeFileSync(src,bytes);omrStopped=false;
    await new Promise((ok,no)=>{omrProc=spawn(OMR,['-batch','-transcribe','-export','-output',dir,'--',src],{windowsHide:true,stdio:'ignore'});omrProc.on('error',no);omrProc.on('exit',ok)});
    if(omrStopped)return {error:'abbruch'};
    const files=fs.readdirSync(dir,{recursive:true}).map(String).filter(f=>/\.(mxl|musicxml|xml)$/i.test(f)).sort((a,b)=>a.localeCompare(b,'de',{numeric:true}));
    return files.length?{files:files.map(f=>({name:path.basename(f),data:fs.readFileSync(path.join(dir,f))}))}:{error:'nichts'};
  }catch(err){return {error:String(err.message)}}finally{omrProc=null;fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:500},()=>{})}});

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
