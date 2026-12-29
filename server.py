"""Run locally: uvicorn server:app --host 127.0.0.1 --port 8765"""
from pathlib import Path
from typing import Optional
import tempfile,shutil,subprocess,os
from fastapi import FastAPI,File,Form,UploadFile,HTTPException,Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
import engine
app=FastAPI(title="VoiceLab local engine",docs_url=None,redoc_url=None,openapi_url=None)
ROOT=Path(__file__).resolve().parent
MAX_BYTES=32*1024*1024
@app.middleware("http")
async def local_only(request:Request,call_next):
    if request.headers.get("host","").split(":")[0] not in ("127.0.0.1","localhost"):
        return Response(status_code=403)
    if request.method=="POST" and request.headers.get("origin") not in ("http://127.0.0.1:8765","http://localhost:8765",None):
        return Response(status_code=403)
    return await call_next(request)
@app.get("/api/health")
def health():
    present=(engine.CHECKPOINTS/"converter"/"checkpoint.pth").is_file()
    return {"engine":"OpenVoice V2","ready":engine._converter is not None,"checkpointsPresent":present,"device":engine.DEVICE}
def copy_limited(source:UploadFile,path:Path):
    total=0
    with path.open("wb") as f:
        while True:
            chunk=source.file.read(1024*1024)
            if not chunk:break
            total+=len(chunk)
            if total>MAX_BYTES:raise HTTPException(413,"Maximum file size is 32 MiB.")
            f.write(chunk)
@app.post("/api/generate")
def generate(reference:UploadFile=File(...),performance:Optional[UploadFile]=File(None),mode:str=Form("tts"),text:str=Form(""),speed:float=Form(1),consent:bool=Form(False),baseline:bool=Form(False)):
    if not consent:raise HTTPException(400,"Confirm you are authorized to use the reference voice.")
    if mode not in ("tts","performance") or mode=="performance" and performance is None:raise HTTPException(400,"Invalid mode or missing performed reading.")
    try:
        with tempfile.TemporaryDirectory(prefix="voicelab-upload-") as d:
            tmp=Path(d);ref=tmp/"reference";copy_limited(reference,ref);perf=None
            if mode=="performance":
                perf=tmp/"performance";copy_limited(performance,perf)
            out=tmp/"result.wav"
            metrics=engine.generate(ref,out,text=text,performance=perf,speed=speed,clean=not baseline)
            return Response(out.read_bytes(),media_type="audio/wav",headers={"Content-Disposition":"attachment; filename=voicelab-synthetic.wav","X-Generation-Seconds":str(round(metrics["wall_seconds"],2)),"X-VoiceLab-Mode":metrics["mode"]})
    except HTTPException:raise
    except ValueError as e:raise HTTPException(400,str(e))
    except (RuntimeError,ModuleNotFoundError) as e:raise HTTPException(503,str(e))
    except subprocess.CalledProcessError:raise HTTPException(400,"Could not decode audio. Try a clean WAV file.")
# Serve only the web assets, not checkpoints, source files or recordings.
from fastapi.responses import FileResponse
ASSETS={"index.html","style.css","analysis.js","app.js","worker.js","processing.js","process-worker.js"}
@app.get("/")
def index():return FileResponse(ROOT/"index.html")
@app.get("/{asset}")
def asset(asset:str):
    if asset not in ASSETS:raise HTTPException(404)
    return FileResponse(ROOT/asset)
