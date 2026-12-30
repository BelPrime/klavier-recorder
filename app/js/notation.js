// Macht aus gespielten Noten eine Notenschrift (MusicXML): Schläge finden, runden, auf Hände und Stimmen verteilen.
import {toNotes} from './midi.js';
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];

/* ---------- Schläge finden ---------- */
export function trackBeats(notes,bpm){ // liefert Zeiten der Schläge in ms, der erste liegt bei der ersten Note oder davor
  const F=10,len=Math.ceil((notes.at(-1).t+2000)/F),e=new Float64Array(len);
  for(const n of notes){const w=(.5+n.v/127)*(n.n<55?1.25:1),c=n.t/F;for(let i=Math.max(0,Math.floor(c-8));i<Math.min(len,c+9);i++)e[i]+=w*Math.exp(-.5*((i-c)/2.5)**2)}
  let m=0,s=0;for(const x of e)m+=x;m/=len;for(const x of e)s+=(x-m)**2;s=Math.sqrt(s/len)||1;for(let i=0;i<len;i++)e[i]=Math.min(e[i]/s,8);
  let per=bpm?6000/bpm:0;
  if(!per){const ac=l=>{let a=0;for(let i=l;i<len;i++)a+=e[i]*e[i-l];return a/(len-l*.5)},A=l=>l<len?Math.max(ac(l-1),ac(l),l+1<len?ac(l+1):0):0;let best=-1;
    for(let l=30;l<=110;l++){const v=(A(l)+.5*A(2*l)+.3*A(4*l))*Math.exp(-.5*(Math.log2(l/56)/.75)**2);if(v>best){best=v;per=l}}}
  const L=new Float64Array(len).fill(per),D=new Float64Array(len),P=new Int32Array(len).fill(-1),lo=Math.max(1,Math.round(per/2)),hi=Math.round(per*2);
  for(let i=0;i<len;i++){let b=0;for(let j=lo;j<=hi&&j<=i;j++){const v=D[i-j]-(bpm?300:150)*Math.log(j/L[i-j])**2-6*Math.log(j/per)**2;if(v>b){b=v;P[i]=i-j}}D[i]=e[i]+b;if(P[i]>=0)L[i]=L[P[i]]*.65+(i-P[i])*.35} // L: örtliches Tempo, folgt leichtem Schwanken
  let i=Math.min(len-1,Math.round(notes.at(-1).t/F)+3);for(let j=i;j>Math.max(0,i-per);j--)if(D[j]>D[i])i=j;
  const beats=[];for(;i>=0;i=P[i])beats.unshift(i*F);
  // auf die echten Anschläge einrasten
  let k=0;for(let b=0;b<beats.length;b++){while(k<notes.length&&notes[k].t<beats[b]-45)k++;const near=[];for(let j=k;j<notes.length&&notes[j].t<=beats[b]+45;j++)near.push(notes[j].t);if(near.length)beats[b]=near.reduce((a,c)=>a+c)/near.length}
  const step=per*F,first=notes[0].t;while(beats.length&&beats[0]>first+step*.3)beats.unshift(beats[0]-step);while(beats.length>1&&beats[1]<=first+step*.1)beats.shift();
  if(!beats.length)beats.push(first);const end=notes.reduce((a,n)=>Math.max(a,n.end),0)+step;while(beats.at(-1)<end)beats.push(beats.at(-1)+step);return beats}

/* ---------- Tonart und Schreibweise ---------- */
const MAJ=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],MIN=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
export function findKey(notes){const h=new Array(12).fill(0);for(const n of notes)h[n.n%12]+=Math.min(1500,n.end-n.t)+80;
  const corr=(p,r)=>{const mh=h.reduce((a,b)=>a+b)/12,mp=p.reduce((a,b)=>a+b)/12;let a=0,b=0,c=0;for(let i=0;i<12;i++){const x=h[(i+r)%12]-mh,y=p[i]-mp;a+=x*y;b+=x*x;c+=y*y}return a/Math.sqrt(b*c||1)};
  let best={s:-2};for(let r=0;r<12;r++)for(const minor of[false,true]){const s=corr(minor?MIN:MAJ,r);if(s>best.s){let f=((minor?r+3:r)*7)%12;if(f>6)f-=12;best={s,fifths:f,minor}}}return best}
const LETTER=['F','C','G','D','A','E','B'],BASE={F:5,C:0,G:7,D:2,A:9,E:4,B:11},ALT={'-2':'flat-flat','-1':'flat',0:'natural',1:'sharp',2:'double-sharp'};
export function spell(n,key){const lo=key.fifths-(key.minor?2:4);let f=((n%12)*7)%12;while(f<lo)f+=12;while(f>=lo+12)f-=12; // f: Platz im Quintenzirkel, C=0
  const step=LETTER[((f+1)%7+7)%7],alter=Math.floor((f+1)/7);return {step,alter,octave:Math.floor((n-alter-BASE[step])/12)-1}}
const keyAlter=(step,k)=>{const i=LETTER.indexOf(step);return k>0&&i<k?1:k<0&&i>=7+k?-1:0};

/* ---------- Verteilung auf die Hände ---------- */
function hands(groups,split){ // groups: Anschläge zur gleichen Zeit, nach Zeit sortiert
  let last=[split+9,split-10];
  for(const g of groups){const ns=[...g].sort((a,b)=>a.n-b.n);let best=1e9,cut=0;
    for(let c=0;c<=ns.length;c++){let k=0;ns.forEach((n,i)=>{const h=i<c?1:0;k+=Math.abs(n.n-last[h])+.5*Math.max(0,h?n.n-split:split-n.n)});
      if(c>1)k+=5*Math.max(0,ns[c-1].n-ns[0].n-12);if(c<ns.length)k+=5*Math.max(0,ns.at(-1).n-ns[c].n-12);if(k<best){best=k;cut=c}}
    ns.forEach((n,i)=>n.hand=i<cut?1:0);
    for(const h of[0,1]){const x=ns.filter(n=>n.hand===h);if(x.length)last[h]=last[h]*.75+x.reduce((a,n)=>a+n.n,0)/x.length*.25}}}

/* ---------- Umwandlung ---------- */
// opt: bpm (0 = automatisch), meter '4/4', grid 8|16, pickup Schläge vor dem ersten Taktstrich, split
export function transcribe(rec,opt={}){
  const notes=toNotes(rec.events,rec.duration).map(n=>({...n})).sort((a,b)=>a.t-b.t||a.n-b.n);
  let[num,den]=(opt.meter||rec.grid?.meter||'4/4').split('/').map(Number);
  const U=den===8&&num%3===0?18:12,unit=48/den,M=num*unit,per=M/U; // 12 Einheiten = 1 Viertel, U = Einheiten je Schlag
  let toB,toMs,auto; // ms -> Schläge und zurück
  const table=(ms)=>{const find=(a,v)=>{let l=0,h=a.length-2;while(l<h){const c=l+h+1>>1;a[c]<=v?l=c:h=c-1}return Math.max(0,l)};
    toB=t=>{const i=find(ms,t);return i+(t-ms[i])/(ms[i+1]-ms[i])};toMs=b=>{const i=Math.max(0,Math.min(ms.length-2,Math.floor(b)));return ms[i]+(b-i)*(ms[i+1]-ms[i])};return ms};
  let beats,start=0;
  if(rec.grid&&!opt.bpm){ // MIDI-Datei mit eigenem Raster, sofern die Noten auch darauf liegen
    const g=rec.grid.map,qms=q=>{let i=0;while(i<g.length-1&&g[i+1][1]<=q)i++;return g[i][0]+(q-g[i][1])*g[i][2]},end=notes.reduce((a,n)=>Math.max(a,n.end),0);
    const f=g[0][1],s=Math.floor(f*12/M+1e-6)*M/12;beats=[];for(let q=s;;q+=U/12){beats.push(qms(q));if(beats.at(-1)>end+2000||beats.length>50000)break}
    table(beats);let err=0;for(const n of notes){const b=toB(n.t)*(U/3),c=toB(n.t)*3;err+=Math.min(Math.abs(b-Math.round(b))*3/U,Math.abs(c-Math.round(c))/3)}
    if(err/notes.length>.045)beats=null}
  if(!beats){auto=true;beats=table(trackBeats(notes,opt.bpm));const p=(opt.pickup||0)%per;start=p?-(per-p)*U:0}
  const S=U===18?(opt.grid===8?3:6):(opt.grid===8?2:4),byBeat=new Map(),kind=new Map();
  for(const n of notes){n.b=toB(n.t);const k=Math.floor(n.b+.5/S);(byBeat.get(k)||byBeat.set(k,[]).get(k)).push(n.b-k)}
  if(U===12)for(const[k,f]of byBeat){let a=0,b=0,off=0;for(const x of f){a+=Math.abs(x*S-Math.round(x*S))/S;b+=Math.abs(x*3-Math.round(x*3))/3;const r=Math.round(x*3)%3;if(r&&Math.abs(x-Math.round(x*3)/3)<.09)off++}if(off&&b*1.6+.03<a)kind.set(k,3)}
  const snap=b=>{const k=Math.floor(b+.5/S),s=kind.get(k)||S;return k*U+Math.round((b-k)*s)*U/s};
  const seen=new Set(),q=[];
  for(const n of notes){n.p=snap(n.b);const k=n.p+'/'+n.n;if(seen.has(k))continue;seen.add(k);let e=snap(toB(n.end));const min=U/(kind.get(Math.floor(n.p/U))||S);const up=Math.ceil(e/U)*U;if(up-e<=U/4&&up-n.p>=U)e=up;n.e=Math.max(e,n.p+min);q.push(n)}
  if(q.length&&start===0){const s=Math.floor(q[0].p/M)*M;if(s>0)start=s}
  q.sort((a,b)=>a.p-b.p||a.n-b.n);const groups=[];for(const n of q){if(groups.at(-1)?.[0].p===n.p)groups.at(-1).push(n);else groups.push([n])}
  const tracks=new Set(q.map(n=>n.track));if(tracks.size===2)for(const n of q)n.hand=n.track%2;else hands(groups,opt.split||60);
  const key=findKey(q),end=q.reduce((a,n)=>Math.max(a,n.e),0),count=Math.max(1,Math.ceil((end-start)/M));
  // je Hand bis zu zwei Stimmen aus Akkorden
  const voices=[0,1].map(h=>{const g=[];for(const n of q)if(n.hand===h){if(g.at(-1)?.p===n.p)g.at(-1).notes.push(n);else g.push({p:n.p,notes:[n]})}
    const v=[[],[]];let busy=-1e9;
    g.forEach((c,i)=>{const next=g[i+1]?.p??Infinity,far=c.notes.filter(n=>n.e>=next+U/2&&n.e-n.p>=U),rest=c.notes.filter(n=>!far.includes(n));
      if(far.length&&c.p>=busy&&(rest.length||(g[i+1]&&g[i+1].notes.every(n=>n.e<=far[0].e)))){let e=Math.min(...far.map(n=>n.e));e=Math.max(e-e%(U/2),next);v[1].push({p:c.p,e,notes:far});busy=e;if(rest.length)v[0].push({p:c.p,notes:rest})}
      else v[0].push({p:c.p,notes:c.notes})});
    v[0].forEach((c,i)=>{const next=v[0][i+1]?.p??Infinity,e=Math.max(...c.notes.map(n=>n.e));c.e=Math.min(e,next);
      if(next<Infinity&&c.e<next&&(next-c.e<=U/2||(c.e-c.p)*2>=next-c.p&&next-c.p<=2*U))c.e=next; // kleine Lücken nicht als Pausen schreiben
      if(next===Infinity)c.e=Math.max(c.e,c.p+U-((c.p%U)+U)%U)});
    return v});
  return write({rec,voices,key,num,den,M,U,start,count,kind,toMs:u=>toMs(u/U),auto,bpm:Math.round(60000/median(beats.slice(1).map((b,i)=>b-beats[i])))})}

const TYPE={48:['whole',0],36:['half',1],24:['half',0],18:['quarter',1],12:['quarter',0],9:['eighth',1],6:['eighth',0],3:['16th',0],8:['quarter',0,3],4:['eighth',0,3]};
function pieces(p,d,{M,U,kind,abs},rest){const out=[];
  while(d>0){const o=p%U,tri=kind.get(Math.floor((abs+p)/U))===3;let c;
    if(tri&&(o||d<U))c=Math.min(d,U-o);
    else if(o)c=!rest&&U===12&&o===6&&d>=12&&p+12<=M&&kind.get(Math.floor((abs+p)/U)+1)!==3&&d%12===0?12:[U,12,9,6,3].find(v=>v<=d&&v<=U-o&&(v!==9||o===3||o===9));
    else{const list=U===18?[36,18,12,6,3]:rest?[48,24,12,6,3]:[48,36,24,18,12,9,6,3];
      c=list.find(v=>v<=d&&p+v<=M&&!(v>=24&&rest&&p%24)&&!(v===48&&p)&&!(v===36&&p%36&&p!==12)&&!(v===24&&p%12)&&!(v===18&&U===12&&kind.get((abs+p)/U+1)===3))}
    c||=Math.min(d,U-o);out.push({p,d:c,tri:tri&&c<U});p+=c;d-=c}
  return out}
const esc=s=>String(s).replace(/[<>&"]/g,c=>`&#${c.charCodeAt(0)};`);
function write({rec,voices,key,num,den,M,U,start,count,kind,toMs,auto,bpm}){
  const marks=[],played=[];let x=`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>${esc(rec.name||'')}</work-title></work><part-list><score-part id="P1"><part-name></part-name></score-part></part-list><part id="P1">`,id=0;
  for(let m=0;m<count;m++){const abs=start+m*M;played.push({m,t0:toMs(abs),t1:toMs(abs+M)});x+=`<measure number="${m+1}">`;
    if(!m)x+=`<attributes><divisions>12</divisions><key><fifths>${key.fifths}</fifths><mode>${key.minor?'minor':'major'}</mode></key><time><beats>${num}</beats><beat-type>${den}</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>${U===18?'<beat-unit-dot/>':''}<per-minute>${bpm}</per-minute></metronome></direction-type><staff>1</staff></direction>`;
    let first=true;
    for(const h of[0,1]){const acc=new Map();
      for(const v of[0,1]){const list=voices[h][v].filter(c=>c.p<abs+M&&c.e>abs);if(v&&!list.length)continue;
        if(!first)x+=`<backup><duration>${M}</duration></backup>`;first=false;const tok=[];let at=0;
        const gap=to=>{if(to>at){if(v)tok.push({p:at,d:to-at,skip:true});else for(const r of pieces(at,to-at,{M,U,kind,abs},true))tok.push({...r,rest:true})}at=to};
        for(const c of list){const a=Math.max(0,c.p-abs),b=Math.min(M,c.e-abs);if(b<=a)continue;gap(a);const ps=pieces(a,b-a,{M,U,kind,abs});
          ps.forEach((r,i)=>tok.push({...r,c,from:i>0||c.p<abs,to:i<ps.length-1||c.e>abs+M}));at=b}
        if(!list.length){x+=`<note><rest measure="yes"/><duration>${M}</duration><voice>${h*4+v+1}</voice><staff>${h+1}</staff></note>`;continue}
        gap(M);
        // Balken und Triolen schlagweise
        const span=U===12&&num===4&&den===4?24:U;
        for(let b=0;b<M;b+=U){const g=tok.filter(t=>t.p>=b&&t.p+t.d<=b+U&&t.tri);if(g.length>1){g[0].tup='start';g.at(-1).tup='stop'}}
        let run=[];const close=()=>{if(run.length>1)run.forEach((t,i)=>t.beam=i?i<run.length-1?'continue':'end':'begin');run=[]};
        for(const t of tok){const short=t.c&&(t.d<12&&t.d!==8);if(!short){close();continue}const s=run.length&&run.every(r=>r.d===6&&!r.tri)&&t.d===6&&!t.tri?span:U;if(run.length&&Math.floor(run[0].p/s)!==Math.floor(t.p/s))close();run.push(t)}close();
        for(const t of tok){if(t.skip){x+=`<forward><duration>${t.d}</duration><voice>${h*4+v+1}</voice><staff>${h+1}</staff></forward>`;continue}
          const[type,dot]=t.tri?TYPE[t.d]||TYPE[4]:TYPE[t.d]||['quarter',0],tail=`<voice>${h*4+v+1}</voice><type>${type}</type>${dot?'<dot/>':''}`,mod=t.tri?'<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>':'';
          const tup=t.tup?`<tuplet type="${t.tup}" bracket="${t.beam?'no':'yes'}"/>`:'';
          if(t.rest){x+=`<note><rest/><duration>${t.d}</duration>${tail}${mod}<staff>${h+1}</staff>${tup?`<notations>${tup}</notations>`:''}</note>`;continue}
          t.c.notes.forEach((n,i)=>{const s=spell(n.n,key),k=s.step+s.octave,cur=acc.has(k)?acc.get(k):keyAlter(s.step,key.fifths),show=!t.from&&cur!==s.alter;if(show)acc.set(k,s.alter);const nid='k'+id++;
            x+=`<note id="${nid}">${i?'<chord/>':''}<pitch><step>${s.step}</step>${s.alter?`<alter>${s.alter}</alter>`:''}<octave>${s.octave}</octave></pitch><duration>${t.d}</duration>${t.from?'<tie type="stop"/>':''}${t.to?'<tie type="start"/>':''}${tail}${show?`<accidental>${ALT[s.alter]}</accidental>`:''}${mod}<staff>${h+1}</staff>${t.beam?`<beam number="1">${t.beam}</beam>`:''}${t.from||t.to||(tup&&!i)?`<notations>${t.from?'<tied type="stop"/>':''}${t.to?'<tied type="start"/>':''}${i?'':tup}</notations>`:''}</note>`;
            const a=toMs(abs+t.p),b=toMs(abs+t.p+t.d);marks.push({id:nid,m,at:a,t:t.from?a:n.t,end:t.to?b:Math.max(n.t+60,Math.min(n.end,b)),n:n.n,v:n.v,track:n.track})})}}}
    x+='</measure>'}
  return {xml:x+'</part></score-partwise>',marks,played,auto,bpm}}
