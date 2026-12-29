(function(root){"use strict";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function shiftTempo(input,sr,st=0,tempo=1){
 if(!Number.isFinite(st)||st<-6||st>6||!Number.isFinite(tempo)||tempo<.75||tempo>1.33)throw Error('Invalid controls');
 if(st===0&&tempo===1)return input.slice();
 const pitch=2**(st/12),n=Math.max(1,Math.round(input.length/pitch)),x=new Float32Array(n);
 for(let i=0;i<n;i++){let p=i*pitch,k=Math.floor(p),a=p-k;x[i]=(input[Math.min(k,input.length-1)]||0)*(1-a)+(input[Math.min(k+1,input.length-1)]||0)*a}
 const size=Math.round(input.length/tempo);if(Math.abs(pitch/tempo-1)<.002){let y=new Float32Array(size);y.set(x.subarray(0,size));return y}
 let y=new Float32Array(size),w=new Float32Array(size),win=Math.max(128,Math.round(sr*.04)),hop=Math.floor(win/2),rad=Math.round(sr*.008),step=Math.max(2,Math.floor(sr/6000)),out=0,ratio=size/x.length;
 while(out<size){let expected=Math.round(out/ratio),s=clamp(expected,0,Math.max(0,x.length-win));
 if(out>0&&s>rad&&s+win+rad<x.length){let best=-Infinity,bs=s;
  for(let c=s-rad;c<=s+rad;c+=step*2){let cross=0,p1=0,p2=0;
   for(let k=0;k<hop&&out+k<size;k+=step*3){let u=w[out+k]>1e-6?y[out+k]/w[out+k]:0,v=x[c+k];cross+=u*v;p1+=u*u;p2+=v*v}
   let score=cross/Math.sqrt(Math.max(1e-12,p1*p2))-.005*Math.abs(c-s)/Math.max(1,rad);if(score>best){best=score;bs=c}
  }s=bs
 }
 for(let j=0;j<win&&out+j<size;j++){let a=.5-.5*Math.cos(2*Math.PI*j/(win-1));if(out===0&&j<hop)a=1;if(out+hop>=size&&j>=hop)a=1;let v=x[s+j]||0;y[out+j]+=a*v;w[out+j]+=a}
 out+=hop;
 }
 for(let i=0;i<size;i++)y[i]=w[i]>1e-6?y[i]/w[i]:0;return y;
}
function wav(samples,sr){let b=new ArrayBuffer(44+samples.length*2),v=new DataView(b);let s=(p,a)=>{for(let i=0;i<a.length;i++)v.setUint8(p+i,a.charCodeAt(i))};
 s(0,'RIFF');v.setUint32(4,b.byteLength-8,true);s(8,'WAVE');s(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);s(36,'data');v.setUint32(40,samples.length*2,true);for(let i=0;i<samples.length;i++)v.setInt16(44+2*i,Math.round(clamp(samples[i],-1,1)*32767),true);return b
}
const api={shiftTempo,wav};if(typeof module==='object')module.exports=api;else root.VoiceProcess=api;
})(typeof self==='undefined'?globalThis:self);
