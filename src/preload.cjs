const {contextBridge,ipcRenderer:r}=require('electron');
contextBridge.exposeInMainWorld('host',{
  version:()=>r.invoke('version'),
  update:{check:()=>r.invoke('update:check'),load:()=>r.invoke('update:load'),install:()=>r.invoke('update:install'),on:fn=>r.on('update',(e,s)=>fn(s))},
  video:{open:n=>r.invoke('video:open',n),write:(id,d,p)=>r.invoke('video:write',id,d,p),finish:id=>r.invoke('video:finish',id),cancel:id=>r.invoke('video:cancel',id)},
  omr:{run:(n,b)=>r.invoke('omr:run',n,b),cancel:()=>r.invoke('omr:cancel')},
  pdf:(n,p)=>r.invoke('pdf',n,p),
  led:{info:h=>r.invoke('led:info',h),find:()=>r.invoke('led:find'),send:(h,p,d)=>r.send('led:send',h,p,d)},
  show:f=>r.invoke('show',f)});
