"""Local VoiceLab engine. OpenVoice V2 weights unchanged, optional MeloTTS source.
VoiceLab never sends uploaded audio to a remote inference service."""
from __future__ import annotations
import os, io, time, wave, subprocess, tempfile, threading, shutil
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parent
CHECKPOINTS=Path(os.environ.get("VOICE_CHECKPOINTS",ROOT/"checkpoints_v2"))
DEVICE=os.environ.get("VOICE_DEVICE","cpu")
_LOCK=threading.Lock();_converter=None;_melo=None
MAX_SECONDS=180

def load_converter():
    global _converter
    if _converter is None:
        if not (CHECKPOINTS/"converter"/"checkpoint.pth").is_file(): raise RuntimeError("Download the official OpenVoice V2 checkpoints into checkpoints_v2 first.")
        import torch
        from openvoice.api import ToneColorConverter
        torch.set_num_threads(max(1,min(6,os.cpu_count() or 2)))
        _converter=ToneColorConverter(str(CHECKPOINTS/"converter"/"config.json"),device=DEVICE)
        _converter.load_ckpt(str(CHECKPOINTS/"converter"/"checkpoint.pth"))
    return _converter

def ffmpeg_wav(source:Path,dest:Path,duration:float=MAX_SECONDS,clean:bool=False):
    command=["ffmpeg","-nostdin","-v","error","-y","-i",str(source),"-vn","-t",str(duration),"-ar","22050","-ac","1","-c:a","pcm_s16le"]
    if clean: command+=["-af","highpass=f=55"]
    subprocess.run(command+[str(dest)],check=True,timeout=120)

def load_wav(path:Path):
    with wave.open(str(path),"rb") as f:
        if f.getnchannels()!=1 or f.getsampwidth()!=2: raise ValueError("Expected mono PCM WAV")
        return np.frombuffer(f.readframes(f.getnframes()),dtype="<i2").astype(np.float32)/32768,f.getframerate()

def save_wav(path:Path,samples,sr):
    with wave.open(str(path),"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr)
        w.writeframes(np.clip(samples*32767,-32768,32767).astype("<i2").tobytes())

def select_reference(samples, sr, clean=True):
    """Select energetic, non-clipped 4–10s passages. Not speaker diarization or SNR."""
    if len(samples)<sr*3: raise ValueError("Reference must contain at least 3 seconds of clear speech.")
    block=max(1,int(sr*.02)); n=len(samples)//block
    frames=samples[:n*block].reshape(n,block)
    levels=20*np.log10(np.maximum(np.sqrt(np.mean(frames*frames,axis=1)),1e-8))
    threshold=max(-65,min(-22,float(np.percentile(levels,90))-35))
    active=levels>threshold
    if active.sum()*block/sr<2.0: raise ValueError("Too little audible reference speech. Use 10–30 seconds of clean speech.")
    if not clean: return [samples]
    start=max(0,int(np.flatnonzero(active)[0]*block)-int(.18*sr))
    end=min(len(samples),int((np.flatnonzero(active)[-1]+1)*block)+int(.18*sr))
    trimmed=samples[start:end]
    if len(trimmed)<3*sr: raise ValueError("Reference has too little usable audio.")
    if len(trimmed)<=11*sr: candidates=[trimmed]
    else:
        # Pick up to 3 non-overlapping windows with high activity and low clipping.
        width=8*sr; step=4*sr
        starts=range(0,max(1,len(trimmed)-width+1),step)
        candidates=[]
        for st in starts:
            x=trimmed[st:st+width]
            energy=np.sqrt(np.mean(x*x))
            local=x[:len(x)//block*block].reshape(-1,block)
            activity=np.mean(20*np.log10(np.maximum(np.sqrt(np.mean(local*local,axis=1)),1e-8))>threshold)
            clipped=np.mean(np.abs(x)>=.998)
            score=activity-20*clipped+min(.15,energy)
            candidates.append((score,st,x))
        candidates.sort(key=lambda a:a[0],reverse=True)
        chosen=[]
        for score,st,x in candidates:
            if all(abs(st-other)>width*.85 for other,_ in chosen):
                chosen.append((st,x))
            if len(chosen)==3:break
        candidates=[x for _,x in sorted(chosen,key=lambda v:v[0])]
    # Conservative level staging; no default denoising or destructive effects.
    result=[]
    for x in candidates:
        peak=np.max(np.abs(x)); rms=np.sqrt(np.mean(x*x))
        if rms<1e-5:continue
        gain=min(.90/max(peak,1e-8),.12/max(rms,1e-8),3)
        result.append(x*gain)
    if not result: raise ValueError("No usable reference segment.")
    return result

def generate(reference:Path, output:Path, *, text="",performance:Path|None=None,speed=1.0,clean=True,seed=42):
    """Use the original V2 converter; baseline mode enables A/B tests."""
    global _melo
    if not .75<=speed<=1.25: raise ValueError("Speed must be 0.75–1.25.")
    if performance is None and not 1<=len(text.strip())<=1600: raise ValueError("Enter 1–1600 characters of script.")
    with _LOCK,tempfile.TemporaryDirectory(prefix="voicelab-") as tmp:
        import torch
        torch.manual_seed(seed);np.random.seed(seed)
        t=time.perf_counter();tmp=Path(tmp)
        converter=load_converter()
        ref=tmp/"reference.wav";ffmpeg_wav(reference,ref,duration=60,clean=clean)
        arr,sr=load_wav(ref);refs=[]
        for i,chunk in enumerate(select_reference(arr,sr,clean)):
            path=tmp/f"ref-{i}.wav";save_wav(path,chunk,sr);refs.append(str(path))
        tgt=converter.extract_se(refs)
        src=tmp/"source.wav"
        if performance is not None:
            ffmpeg_wav(performance,src,duration=60,clean=False)
            x,sr=load_wav(src)
            if len(x)<sr: raise ValueError("Performed reading must be at least one second.")
            # Convert the performed timbre; preserve its delivery and calculate its own source embedding.
            src_se=converter.extract_se(str(src))
        else:
            if _melo is None:
                from melo.api import TTS
                _melo=TTS(language="EN_NEWEST",device=DEVICE)
            speakers=_melo.hps.data.spk2id
            matches=[k for k in speakers if (CHECKPOINTS/"base_speakers"/"ses"/(k.lower().replace("_","-")+".pth")).is_file()]
            if not matches: raise RuntimeError("No matching official MeloTTS speaker embedding in the checkpoints.")
            key=next((k for k in matches if k.lower().replace("_","-") in ("en-us","en-newest")),matches[0])
            src_se=torch.load(str(CHECKPOINTS/"base_speakers"/"ses"/(key.lower().replace("_","-")+".pth")),map_location=DEVICE)
            _melo.tts_to_file(text,speakers[key],str(src),speed=speed)
        converter.convert(audio_src_path=str(src),src_se=src_se,tgt_se=tgt,output_path=str(output),message="@MyShell")
        # Preserve the official watermark. No remastering by default after conversion.
        with wave.open(str(output),"rb") as w: seconds=w.getnframes()/w.getframerate()
        return {"seconds":seconds,"wall_seconds":time.perf_counter()-t,"reference_segments":len(refs),"model":"OpenVoice V2 (original weights)","mode":"performance" if performance else "tts"}
