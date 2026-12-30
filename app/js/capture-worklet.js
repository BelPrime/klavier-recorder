registerProcessor('capture',class extends AudioWorkletProcessor{
  constructor(){super();this.n=0;this.l=new Float32Array(2048);this.r=new Float32Array(2048);this.t=0}
  process([i]){if(i.length){if(!this.n)this.t=currentTime;this.l.set(i[0],this.n);this.r.set(i[1]||i[0],this.n);this.n+=i[0].length;
    if(this.n>=2048){this.port.postMessage({t:this.t,l:this.l.slice(),r:this.r.slice()});this.n=0}}return true}});
