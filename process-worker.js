importScripts('processing.js');
onmessage=e=>{try{const a=e.data,y=VoiceProcess.shiftTempo(a.samples,a.sr,a.pitch,a.tempo);postMessage({samples:y},[y.buffer])}catch(err){postMessage({error:err.message})}};
