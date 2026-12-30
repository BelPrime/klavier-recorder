// Verteilt Noten auf die Hände und schlägt Finger vor (1 = Daumen, 5 = kleiner Finger).
// Spannweiten je Fingerpaar in Halbtönen nach Parncutt u. a. (1997): praktisch, bequem, entspannt.
const SPAN={12:[-5,-3,1,5,8,10],13:[-4,-2,3,7,10,12],14:[-3,-1,5,9,12,14],15:[-1,1,7,11,13,15],23:[1,1,1,2,3,5],24:[1,1,3,4,5,7],25:[2,2,5,6,8,10],34:[1,1,1,2,2,4],35:[1,1,3,4,5,7],45:[1,1,1,2,3,5]};
const black=n=>[1,3,6,8,10].includes(((n%12)+12)%12);
const over=(d,s)=>d<s[0]?12+3*(s[0]-d):d>s[5]?12+3*(d-s[5]):d<s[1]?4+2*(s[1]-d):d>s[4]?4+2*(d-s[4]):d<s[2]?s[2]-d:d>s[3]?d-s[3]:0;

export function assignHands(notes,split=60){ // notes nach Zeit sortiert; setzt n.hand (0 rechts, 1 links)
  const tracks=new Set(notes.map(n=>n.track));if(tracks.size===2&&!tracks.has(undefined)){for(const n of notes)n.hand=n.track%2;return}
  let last=[split+9,split-10];
  for(let a=0;a<notes.length;){let b=a+1;while(b<notes.length&&notes[b].t-notes[a].t<=35)b++;
    const ns=notes.slice(a,b).sort((x,y)=>x.n-y.n);a=b;let best=1e9,cut=0;
    for(let c=0;c<=ns.length;c++){let k=0;ns.forEach((n,i)=>{const h=i<c?1:0;k+=Math.abs(n.n-last[h])+.5*Math.max(0,h?n.n-split:split-n.n)});
      if(c>1)k+=5*Math.max(0,ns[c-1].n-ns[0].n-12);if(c<ns.length)k+=5*Math.max(0,ns.at(-1).n-ns[c].n-12);if(k<best){best=k;cut=c}}
    ns.forEach((n,i)=>n.hand=i<cut?1:0);
    for(const h of[0,1]){const x=ns.filter(n=>n.hand===h);if(x.length)last[h]=last[h]*.75+x.reduce((s,n)=>s+n.n,0)/x.length*.25}}}

const COMBOS=[,1,2,3,4,5].map((_,k)=>{const out=[];const go=(a,f)=>{if(a.length===k)return out.push(a);for(let i=f;i<=5;i++)go([...a,i],i+1)};if(k)go([],1);return out});
export function assignFingers(notes){ // setzt n.finger
  for(const hand of[0,1]){const own=notes.filter(n=>n.hand===hand),sign=hand?-1:1,groups=[];
    for(let a=0;a<own.length;){let b=a+1;while(b<own.length&&own[b].t-own[a].t<=35)b++;const t=own[a].t,fresh=[],seen=new Set();for(const n of own.slice(a,b))if(!seen.has(n.n)){seen.add(n.n);fresh.push(n)}
      // gehaltene Töne behalten ihren Finger
      const held=(groups.at(-1)?.notes||[]).filter(n=>n.end>t+90&&!seen.has(n.n)),all=[...fresh.sort((x,y)=>y.v-x.v).slice(0,5),...held].slice(0,5).sort((x,y)=>sign*(x.n-y.n));groups.push({t,notes:all,fresh:new Set(fresh)});a=b}
    let prev=null;const trace=[];
    for(let i=0;i<groups.length;i++){const g=groups[i],p=groups[i-1],opts=COMBOS[g.notes.length],cost=[],from=[];
      const gap=p?g.t-p.t:1e9,ease=gap>1600?.15:gap>800?.5:1;
      for(let o=0;o<opts.length;o++){const f=opts[o];let c=0;
        for(let j=0;j<f.length;j++){const b=black(g.notes[j].n);if(b&&f[j]===1)c+=f.length>1?.8:1.8;if(b&&f[j]===5)c+=.8;if(f[j]===4)c+=f.length>2?.6:.2;
          for(let q=j+1;q<f.length;q++)c+=over(sign*(g.notes[q].n-g.notes[j].n),SPAN[f[j]*10+f[q]])*(q===j+1?1:.5)}
        let best=0,bi=-1;
        if(p){best=Infinity;const po=COMBOS[p.notes.length];
          for(let r=0;r<po.length;r++){let k=prev[r];if(k>=best)continue;const pf=po[r];let s=0,m=0;
            for(let x=0;x<pf.length;x++)for(let y=0;y<f.length;y++){const A=p.notes[x],B=g.notes[y],d=sign*(B.n-A.n);
              if(A===B){if(pf[x]!==f[y])k+=60;continue}
              if(pf.length+f.length>4&&Math.abs(x/(pf.length-1||1)-y/(f.length-1||1))>.6)continue; // bei Akkorden nur benachbarte Finger vergleichen
              if(pf[x]===f[y])s+=d===0?0:A.end>B.t+90?40:pf.length>1&&f.length>1?.5+Math.min(3,Math.abs(d)*.12):4+Math.min(5,Math.abs(d)*.35);
              else{const up=f[y]>pf[x],dd=up?d:-d,lo=Math.min(pf[x],f[y]),hi=Math.max(pf[x],f[y]);let z=over(dd,SPAN[lo*10+hi]);z+=.04*Math.abs(dd-(SPAN[lo*10+hi][2]+SPAN[lo*10+hi][3])/2);if(d===0)z=1.4;
                else if(dd<0){z+=lo===1?2.2+(hi===5?3:hi===4?.3:0)+(black((up?A:B).n)?2:0):6}
                s+=Math.min(z,A.end>B.t+90?99:(lo===1&&dd<0&&hi<5?3.4:5.5)+Math.abs(d)*.3)}m++}
            k+=(m?s/m:0)*ease*(p.notes.length*f.length>1?1.3:1);if(k<best){best=k;bi=r}}}
        cost[o]=c+best;from[o]=bi}
      const min=Math.min(...cost);prev=cost.map(c=>c-min);trace.push(from)}
    if(!groups.length)continue;let o=prev.indexOf(Math.min(...prev));
    for(let i=groups.length-1;i>=0;i--){const g=groups[i];COMBOS[g.notes.length][o].forEach((f,j)=>{if(g.fresh.has(g.notes[j]))g.notes[j].finger=f});o=trace[i][o]}}
  return notes}
export function plan(notes,split){assignHands(notes,split);return assignFingers(notes)}
