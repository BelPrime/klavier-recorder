// Nur unter Windows: installiert dist/ (alte Version) und aktualisiert über den Knopf auf die veröffentlichte Version.
import {_electron as electron} from 'playwright-core';import {execFileSync} from 'node:child_process';import path from 'node:path';
const want=process.argv[2],exe=path.join(process.env.LOCALAPPDATA,'Programs','klavier-recorder','Klavier-Recorder.exe');
const version=()=>{try{return execFileSync('powershell',['-NoProfile','-Command',`(Get-Item '${exe}').VersionInfo.ProductVersion`]).toString().trim()}catch{return'?'}};
execFileSync('dist/Klavier-Recorder-Setup.exe',['/S']);console.log('installiert',version());
const app=await electron.launch({executablePath:exe}),p=await app.firstWindow();
const says=t=>p.waitForFunction(t=>document.querySelector('#update').textContent.includes(t),t,{timeout:180000});
await says('Update auf '+want);await p.click('#update');console.log('Update gefunden');
await says('Neu starten');console.log('Update geladen');await p.click('#update').catch(()=>{});
for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,3000));if(version().startsWith(want)){console.log('aktualisiert auf',version());process.exit(0)}}
console.error('nicht aktualisiert, Version ist',version());process.exit(1);
