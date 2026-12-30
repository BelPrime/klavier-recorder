// Lernmodus: Das Stück wartet an jedem Anschlag, bis alle verlangten Tasten gespielt sind.
export class Learn{
  constructor(notes,hand=null){this.hand=hand;this.steps=[];this.other=[]; // hand: 0 rechts, 1 links, null beide
    for(const n of notes){if(hand!==null&&n.hand!==hand){this.other.push(n);continue}
      const s=this.steps.at(-1);if(s&&n.t-s.t<=45){s.need.set(n.n,n)}else this.steps.push({t:n.t,need:new Map([[n.n,n]]),missed:false})}
    this.reset(-Infinity,0)}
  // ab einer Stelle neu beginnen
  reset(pos,ms){this.idx=this.steps.findIndex(s=>s.t>=pos-1);if(this.idx<0)this.idx=this.steps.length;this.from=this.idx;this.hits=new Map();this.wrong=new Map();this.since=ms;this.errors=0;for(const s of this.steps)s.missed=false;
    this.next=this.other.findIndex(n=>n.t>=pos);if(this.next<0)this.next=this.other.length;this.offs=[]}
  get step(){return this.steps[this.idx]||null}
  get done(){return this.idx-this.from}
  get clean(){let k=0;for(let i=this.from;i<this.idx;i++)if(!this.steps[i].missed)k++;return k}
  // gespielte Taste; held: gerade gedrückte Tasten
  note(n,ms,held){const s=this.step;if(!s)return'ende';
    if(!s.need.has(n)){const t=s.t;if(this.other.some(o=>o.n===n&&Math.abs(o.t-t)<1500))return'andere Hand';this.wrong.set(n,ms);this.errors++;s.missed=true;return'falsch'}
    this.hits.set(n,ms);
    for(const k of s.need.keys()){const h=this.hits.get(k);if(h===undefined||(!held.has(k)&&ms-h>700))return'teil'} // Akkorde müssen zusammen klingen
    this.idx++;this.hits=new Map();this.since=ms;return this.step?'weiter':'fertig'}
  // Zeitleiste: läuft im gewählten Tempo bis zum nächsten Anschlag und wartet dort; wer schneller spielt, zieht sie mit
  move(pos,dt,speed,end){const floor=this.idx>this.from?this.steps[this.idx-1].t:-Infinity,limit=this.step?this.step.t:end;
    if(pos<floor)pos=Math.min(floor,pos+Math.max(dt*speed,(floor-pos)*Math.min(1,dt*.014)));else pos+=dt*speed;return Math.min(limit,pos)}
  // Töne der anderen Hand, die bis pos fällig sind
  backing(pos){const out=[];this.offs=this.offs.filter(n=>n.end>pos||(out.push([0,0x80,n.n,0]),false));
    while(this.next<this.other.length&&this.other[this.next].t<=pos){const n=this.other[this.next++];out.push([0,0x90,n.n,n.v]);this.offs.push(n)}return out}
  // Was leuchten soll: offene Tasten, falsche Tasten. Nach jedem Schritt kurz dunkel, damit wiederholte Töne auffallen.
  show(ms,held){for(const[n,t]of this.wrong)if(!held.has(n)&&ms-t>350)this.wrong.delete(n);const need=[];
    if(this.step&&ms-this.since>110)for(const[k,n]of this.step.need){const h=this.hits.get(k);if(h===undefined||(!held.has(k)&&ms-h>700))need.push(n)}return{need,wrong:[...this.wrong.keys()]}}}
