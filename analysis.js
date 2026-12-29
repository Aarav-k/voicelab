/* VoiceLab acoustic analysis, browser + Node, original implementation. */
(function(root){
"use strict";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const q=(a,p)=>{if(!a.length)return null;let x=[...a].sort((x,y)=>x-y),i=(x.length-1)*p,k=Math.floor(i);return x[k]*(1-(i-k))+(x[Math.min(k+1,x.length-1)])*(i-k)};
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const db=x=>20*Math.log10(Math.max(x,1e-9));
function resample(x,sr,target){if(sr===target)return x;let n=Math.floor(x.length*target/sr),o=new Float32Array(n),ratio=sr/target;
 for(let i=0;i<n;i++){let a=i*ratio,b=(i+1)*ratio,v=0,w=0;
 if(ratio>=1){for(let j=Math.floor(a);j<Math.ceil(b);j++){let f=Math.min(b,j+1)-Math.max(a,j);if(j<x.length&&f>0){v+=x[j]*f;w+=f}}o[i]=w?v/w:0}
 else {let j=Math.floor(a),t=a-j;o[i]=(x[j]||0)*(1-t)+(x[Math.min(j+1,x.length-1)]||0)*t}}
 return o}
function yin(x,sr=8000){
 let n=x.length,lo=Math.floor(sr/550),hi=Math.min(Math.floor(sr/55),Math.floor(n/2)-1),d=new Float64Array(hi+2),sum=0;
 let mu=0;for(let a of x)mu+=a;mu/=n;
 let energy=0;for(let a of x)energy+=(a-mu)**2;if(energy/n<1e-8)return null;
 for(let lag=1;lag<=hi+1;lag++){let v=0;for(let j=0;j<n-hi-1;j++){let a=x[j]-x[j+lag];v+=a*a}sum+=v;d[lag]=sum>0?v*lag/sum:1}
 let best=-1; for(let l=lo;l<=hi;l++){if(d[l]<.16){while(l<hi&&d[l+1]<d[l])l++;best=l;break}}
 if(best<0){best=lo;for(let l=lo+1;l<=hi;l++)if(d[l]<d[best])best=l;if(d[best]>.28)return null}
 let a=d[best-1],b=d[best],c=d[best+1],den=a-2*b+c,lag=best+(Math.abs(den)>1e-9?clamp(.5*(a-c)/den,-.5,.5):0);
 let p=0,s1=0,s2=0;for(let j=0;j<n-best;j++){let u=x[j]-mu,v=x[j+best]-mu;p+=u*v;s1+=u*u;s2+=v*v}
 let corr=clamp(p/Math.sqrt(Math.max(s1*s2,1e-15)),.001,.999);
 return {hz:sr/lag,confidence:1-b,hnr:10*Math.log10(corr/(1-corr))};
}
function spectrum(samples,sr){const N=512,r=new Float64Array(N),im=new Float64Array(N);
 for(let i=0;i<N;i++)r[i]=(samples[i]||0)*(.5-.5*Math.cos(2*Math.PI*i/(N-1)));
 for(let i=1,j=0;i<N;i++){let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){let z=r[i];r[i]=r[j];r[j]=z}}
 for(let len=2;len<=N;len*=2){for(let k=0;k<len/2;k++){let c=Math.cos(-2*Math.PI*k/len),s=Math.sin(-2*Math.PI*k/len);for(let i=k;i<N;i+=len){let j=i+len/2,tr=r[j]*c-im[j]*s,ti=r[j]*s+im[j]*c;r[j]=r[i]-tr;im[j]=im[i]-ti;r[i]+=tr;im[i]+=ti}}}
 let power=0,weighted=0,high=0,low=0,arr=[];
 for(let i=1;i<N/2;i++){let f=i*sr/N,p=r[i]*r[i]+im[i]*im[i];arr.push(p);power+=p;weighted+=p*f;if(f>=2500)high+=p;if(f<500)low+=p}
 let cum=0,roll=null;for(let i=0;i<arr.length;i++){cum+=arr[i];if(cum>=.85*power){roll=(i+1)*sr/N;break}}
 return {centroid:weighted/Math.max(power,1e-12),rolloff:roll,high:100*high/Math.max(power,1e-12),tilt:10*Math.log10((high+1e-12)/(low+1e-12))};
}
function lpcResonances(x,sr){const order=12,N=x.length,a=new Float64Array(order+1),r=new Float64Array(order+1),z=new Float64Array(N);a[0]=1;
 for(let i=0;i<N;i++)z[i]=(x[i]-.96*(i?x[i-1]:0))*(.54-.46*Math.cos(2*Math.PI*i/(N-1)));
 for(let k=0;k<=order;k++){for(let j=k;j<N;j++)r[k]+=z[j]*z[j-k]}let e=r[0];if(e<1e-8)return [];
 for(let k=1;k<=order;k++){let v=r[k];for(let j=1;j<k;j++)v+=a[j]*r[k-j];let c=-v/e;if(Math.abs(c)>=.999)return [];let prev=a.slice();for(let j=1;j<k;j++)a[j]=prev[j]+c*prev[k-j];a[k]=c;e*=1-c*c;if(e<1e-12)return []}
 let mag=[],freq=[];for(let f=180;f<=3600;f+=20){let re=1,im=0;for(let j=1;j<=order;j++){re+=a[j]*Math.cos(2*Math.PI*j*f/sr);im-=a[j]*Math.sin(2*Math.PI*j*f/sr)}mag.push(-10*Math.log10(re*re+im*im));freq.push(f)}
 let peaks=[];for(let i=1;i<mag.length-1;i++)if(mag[i]>mag[i-1]&&mag[i]>=mag[i+1]&&(!peaks.length||freq[i]-peaks[peaks.length-1]>170))peaks.push(freq[i]);return peaks.slice(0,3)
}
function analyze(input,sr,progress=()=>{}){
 if(!input||input.length<sr*.2)throw Error("Use a recording at least 0.2 seconds long.");
 let duration=input.length/sr,peak=0,clip=0,pow=0;for(let a of input){peak=Math.max(peak,Math.abs(a));if(Math.abs(a)>=.999)clip++;pow+=a*a}
 let x=resample(input,sr,8000),s=resample(input,sr,16000),N=400,H=160,frames=[],levels=[];
 for(let i=0;i+N<=x.length;i+=H){let p=0;for(let j=i;j<i+N;j++)p+=x[j]*x[j];let level=db(Math.sqrt(p/N));frames.push({t:i/8000+.025,level,pitch:null,confidence:null});levels.push(level)}
 let floor=q(levels,.10),threshold=clamp(q(levels,.90)-35,-65,-22);
 const voiced=[],hnr=[],cent=[],roll=[],hi=[],tilt=[],forms=[[],[],[]];
 let good=0,pauseStart=null,pauses=[],active=0;
 for(let i=0;i<frames.length;i++){let f=frames[i],audible=f.level>threshold;
  if(audible){active++;if(pauseStart!==null){if(f.t-pauseStart>=.22)pauses.push({start:pauseStart,end:f.t,duration:f.t-pauseStart});pauseStart=null}
   let p=yin(x.subarray(i*H,i*H+N));if(p){f.pitch=p.hz;f.confidence=p.confidence;voiced.push(p.hz);hnr.push(p.hnr);good++}
   if(i%3===0){let sp=spectrum(s.subarray(i*H*2,i*H*2+512),16000);cent.push(sp.centroid);roll.push(sp.rolloff);hi.push(sp.high);tilt.push(sp.tilt)}
   if(p&&i%10===0){let fr=lpcResonances(s.subarray(i*H*2,i*H*2+Math.min(640,s.length-i*H*2)),16000);fr.forEach((v,k)=>forms[k].push(v))}
  } else if(pauseStart===null)pauseStart=f.t;
  if(i%200===0)progress(i/frames.length);
 }
 if(pauseStart!==null&&duration-pauseStart>=.22)pauses.push({start:pauseStart,end:duration,duration:duration-pauseStart});
 let mid=q(voiced,.5),lo=q(voiced,.1),high=q(voiced,.9),st=mid?voiced.map(v=>12*Math.log2(v/mid)):[],stMean=mean(st),std=st.length?Math.sqrt(mean(st.map(v=>(v-stMean)**2))):null;
 let ps=pauses.reduce((n,p)=>n+p.duration,0),activeLev=frames.filter(f=>f.level>threshold).map(f=>f.level);
 progress(1);
 return {duration,sampleRate:sr,peakDb:db(peak),rmsDb:db(Math.sqrt(pow/input.length)),clippedPct:100*clip/input.length,
 pitchMedian:mid,pitchP10:lo,pitchP90:high,pitchMean:mean(voiced),pitchRange:lo&&high?12*Math.log2(high/lo):null,pitchStd:std,
 voicedPct:100*good/Math.max(active,1),activityPct:100*active/Math.max(frames.length,1),confidence:good?mean(frames.filter(f=>f.pitch).map(f=>f.confidence)):null,
 dynamicRange:activeLev.length?q(activeLev,.9)-q(activeLev,.1):null,quietLevel:floor,activityThreshold:threshold,
 pauseCount:pauses.length,pauseSeconds:ps,medianPause:q(pauses.map(p=>p.duration),.5),hnr:mean(hnr),centroid:q(cent,.5),rolloff:q(roll,.5),highPct:q(hi,.5),spectralTilt:q(tilt,.5),resonances:forms.map(v=>v.length>=3?q(v,.5):null),frames,pauses}
}
const api={analyze,yin,resample,q}; if(typeof module==='object')module.exports=api;else root.VoiceAnalysis=api;
})(typeof self==='undefined'?globalThis:self);
