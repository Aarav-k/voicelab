const {analyze,yin}=require('./analysis.js'), assert=require('node:assert/strict');
function tone(hz,secs=1,sr=16000){return Float32Array.from({length:Math.round(secs*sr)},(_,i)=>.25*Math.sin(i*2*Math.PI*hz/sr)+.07*Math.sin(i*4*Math.PI*hz/sr))}
for(let f of [75,100,150,220,330,440]){let a=analyze(tone(f),16000);assert(Math.abs(a.pitchMedian-f)<f*.025,JSON.stringify([f,a.pitchMedian]));assert(a.confidence>.8);console.log(f,'Hz =>',a.pitchMedian.toFixed(2))}
let a=analyze(new Float32Array(16000),16000);assert.equal(a.pitchMedian,null);assert.equal(a.activityPct,0);
let joined=new Float32Array(16000*3);joined.set(tone(120),0);joined.set(tone(180),32000);a=analyze(joined,16000);assert(a.pauseSeconds>.85&&a.pauseSeconds<1.15);assert(a.pitchP10<125&&a.pitchP90>175);assert(a.pitchRange>6);console.log('Pause and pitch variability passed');
const {shiftTempo,wav}=require('./processing.js');
let source=tone(150,2),shift=shiftTempo(source,16000,3,1);
let a2=analyze(shift,16000);assert(Math.abs(a2.pitchMedian-150*2**(.25))<8,JSON.stringify(a2.pitchMedian));assert(Math.abs(shift.length-source.length)<2);
let speed=shiftTempo(source,16000,0,1.25);let a3=analyze(speed,16000);assert(Math.abs(a3.pitchMedian-150)<5);assert.equal(speed.length,25600);assert.equal(new DataView(wav(speed,16000)).getUint32(40,true),speed.length*2);console.log('Independent pitch, tempo and WAV encoding passed');
