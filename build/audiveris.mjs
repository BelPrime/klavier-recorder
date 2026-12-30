// Lädt Audiveris (AGPL-3.0) und entpackt es unverändert nach ./audiveris. electron-builder legt den Ordner neben das Programm. Nur Windows.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
const V='5.11.0',SHA='ac221b0d39a90e32b7f43dbf9f5d5a45ff8b5424076af21b65278955688dac71',out=path.resolve(import.meta.dirname,'../audiveris');
const get=async u=>{const r=await fetch(u);if(!r.ok)throw Error(u+': '+r.status);return Buffer.from(await r.arrayBuffer())};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'audiveris-')),msi=path.join(tmp,'a.msi'),dir=path.join(tmp,'x');
const data=await get(`https://github.com/Audiveris/audiveris/releases/download/${V}/Audiveris-${V}-windows-x86_64.msi`);
if(createHash('sha256').update(data).digest('hex')!==SHA)throw Error('Prüfsumme von Audiveris stimmt nicht');
fs.writeFileSync(msi,data);execFileSync('msiexec',['/a',msi,'/qn','TARGETDIR='+dir]);
const exe=fs.readdirSync(dir,{recursive:true}).map(String).find(f=>path.basename(f)==='Audiveris.exe');if(!exe)throw Error('Audiveris.exe fehlt im Paket');
fs.rmSync(out,{recursive:true,force:true});fs.cpSync(path.dirname(path.join(dir,exe)),out,{recursive:true});
fs.writeFileSync(out+'/LICENSE.txt',await get(`https://raw.githubusercontent.com/Audiveris/audiveris/${V}/LICENSE`));
fs.writeFileSync(out+'/QUELLCODE.txt',`Audiveris ${V}, unverändert, GNU AGPL Version 3 (LICENSE.txt)\nQuellcode: https://github.com/Audiveris/audiveris/tree/${V}\n`);
fs.rmSync(tmp,{recursive:true,force:true});console.log('Audiveris',V,'liegt in',out);
