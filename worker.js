importScripts('analysis.js')
onmessage=e=>{
 try{const {samples,sr}=e.data;const report=VoiceAnalysis.analyze(samples,sr,p=>postMessage({progress:p}));postMessage({report})}catch(e){postMessage({error:e.message})}
};
