// LED-Streifen über den Tasten: rechnet Tasten in LEDs um und baut Pakete für WLED (UDP-Echtzeit, Protokoll DNRGB).
import {keyX} from './hands.js';
export const KEYS={88:[21,108],76:[28,103],73:[28,100],61:[36,96]};
export const DEFAULT={on:false,host:'',count:0,port:21324,keys:88,first:1,last:174,right:'#00ff70',left:'#0070ff',bright:.5};
const black=n=>[1,3,6,8,10].includes(n%12);
// LEDs über einer Taste; first und last sind die LEDs über der tiefsten und der höchsten Taste
export function ledsFor(n,c){const[lo,hi]=KEYS[c.keys];if(n<lo||n>hi)return[];const a=keyX(lo),per=(c.last-c.first)/(keyX(hi)-a),mid=c.first+(keyX(n)-a)*per,w=Math.abs(per)*(black(n)?.27:.42),out=[];
  for(let i=Math.ceil(mid-w);i<=mid+w;i++)out.push(i);if(!out.length)out.push(Math.round(mid));return out.filter(i=>i>=0&&i<c.count)}
export function frame(lit,c){const b=new Uint8Array(c.count*3);for(const[n,col]of lit)for(const i of ledsFor(n,c))for(let k=0;k<3;k++)b[i*3+k]=Math.round(col[k]*c.bright);return b}
export function packets(b){const out=[];for(let s=0;s<b.length/3;s+=489){const d=b.subarray(s*3,(s+489)*3),p=new Uint8Array(4+d.length);p.set([4,2,s>>8,s&255]);p.set(d,4);out.push(p)}return out} // nach 2 s ohne Paket zeigt WLED wieder sein eigenes Bild
