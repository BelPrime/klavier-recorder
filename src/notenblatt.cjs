'use strict';
// Audiveris verwirft Notensysteme, die viel kürzer sind als die übrigen, etwa einen einzelnen letzten Takt.
// Hier werden deren Notenlinien nach rechts verlängert. Das ergibt nur einen zusätzlichen leeren Takt.
const zlib=require('node:zlib');

// px: Uint8Array, 1 = schwarz. Liefert Systeme aus fünf gleichmäßigen, waagerechten Linien.
function staves({w,h,px}){
  const lines=[];
  for(let y=0;y<h;y++){let best=0,bl=0,s=-1,gap=0;const o=y*w;
    for(let x=0;x<=w;x++){if(x<w&&px[o+x]){if(s<0)s=x;gap=0}else if(s>=0&&(++gap>2||x===w)){const n=x-gap+1-s;if(n>best){best=n;bl=s}s=-1;gap=0}}
    if(best<60)continue;const l=lines.at(-1);
    if(l&&l.y1===y-1&&Math.abs(l.a-bl)<30){l.y1=y;if(best>l.b-l.a){l.a=bl;l.b=bl+best}}else lines.push({y0:y,y1:y,a:bl,b:bl+best})}
  const out=[],mid=l=>(l.y0+l.y1)/2,thin=lines.filter(l=>l.y1-l.y0<9);
  for(let i=0;i<thin.length;i++){const f=thin[i];
    for(let j=i+1;j<thin.length&&mid(thin[j])-mid(f)<60;j++){const d=mid(thin[j])-mid(f);if(d<7)continue;const g=[f,thin[j]];
      for(let n=2;n<5;n++){const m=thin.find(l=>Math.abs(mid(l)-mid(f)-n*d)<=Math.max(1.5,d*.12)&&Math.abs(l.a-f.a)<d*1.5&&Math.abs(l.b-f.b)<d*1.5);if(!m)break;g.push(m)}
      if(g.length<5||Math.abs(g[1].a-f.a)>d*1.5||Math.abs(g[1].b-f.b)>d*1.5)continue;
      const a=Math.min(...g.map(l=>l.a)),b=Math.max(...g.map(l=>l.b));if(b-a<d*5)continue;
      out.push({a,b,d,top:f.y0,bottom:g[4].y1,lines:g});i=thin.indexOf(g[4]);break}}
  return out}

// Ändert die Seiten direkt und gibt zurück, wie viele Notenzeilen verlängert wurden.
function extendShort(pages){
  const found=pages.map(staves),full=Math.max(0,...found.flat().map(s=>s.b-s.a));let n=0;
  pages.forEach((p,i)=>{const {w,px}=p,ref=Math.max(full,w*.6);
    for(const s of found[i]){if(s.b-s.a>=ref*.55)continue;const end=Math.min(w-Math.round(s.d),Math.round(s.a+ref));
      let busy=0;for(let y=s.top;y<=s.bottom;y++)for(let x=s.b+Math.round(s.d*.5);x<end;x++)busy+=px[y*w+x];
      if(busy>s.d*2)continue; // rechts daneben steht noch etwas
      for(const l of s.lines)for(let y=l.y0;y<=l.y1;y++)px.fill(1,y*w+l.b-2,y*w+end);
      for(let y=s.top;y<=s.bottom;y++)px.fill(1,y*w+end-3,y*w+end);n++}});
  return n}

function toPdf(pages){ // ein Schwarz-Weiß-Bild pro Seite bei 300 dpi, der Auflösung von Audiveris
  const parts=[],pos=[];let len=0;const put=b=>{b=Buffer.isBuffer(b)?b:Buffer.from(b,'latin1');parts.push(b);len+=b.length},obj=(i,head,data)=>{pos[i]=len;put(`${i} 0 obj\n${head}\n`);if(data){put('stream\n');put(data);put('\nendstream\n')}put('endobj\n')};
  put('%PDF-1.4\n');obj(1,'<</Type/Catalog/Pages 2 0 R>>');obj(2,`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_,i)=>3+i*3+' 0 R').join(' ')}]>>`);
  pages.forEach(({w,h,px},i)=>{const k=3+i*3,W=(w*.24).toFixed(3),H=(h*.24).toFixed(3),row=w+7>>3,bits=Buffer.alloc(row*h,255);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(px[y*w+x])bits[y*row+(x>>3)]&=~(128>>(x&7));
    const img=zlib.deflateSync(bits),c=Buffer.from(`${W} 0 0 ${H} 0 0 cm /I Do`);
    obj(k,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents ${k+1} 0 R/Resources<</XObject<</I ${k+2} 0 R>>>>>>`);obj(k+1,`<</Length ${c.length}>>`,c);
    obj(k+2,`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/BitsPerComponent 1/ColorSpace/DeviceGray/Filter/FlateDecode/Length ${img.length}>>`,img)});
  const x=len;put(`xref\n0 ${pos.length}\n0000000000 65535 f \n${pos.slice(1).map(p=>String(p).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<</Size ${pos.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return Buffer.concat(parts)}
module.exports={staves,extendShort,toPdf};
