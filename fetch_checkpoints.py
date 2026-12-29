"""Fetch only official pinned MIT OpenVoice V2 model assets."""
from pathlib import Path
from urllib.request import urlopen
from hashlib import sha256
import shutil
ROOT=Path(__file__).resolve().parent/"checkpoints_v2"
REVISION="fd981100305a0e4291f93a9ad169c6d9f7bed54a"
BASE=f"https://huggingface.co/myshell-ai/OpenVoiceV2/resolve/{REVISION}/"
PATHS=["converter/config.json","converter/checkpoint.pth"]+["base_speakers/ses/"+x+".pth" for x in ["en-au","en-br","en-default","en-india","en-newest","en-us"]]
CHECKSUM="9652c27e92b6b2a91632590ac9962ef7ae2b712e5c5b7f4c34ec55ee2b37ab9e"
def main():
 for name in PATHS:
    target=ROOT/name;target.parent.mkdir(parents=True,exist_ok=True)
    if target.is_file() and (name!="converter/checkpoint.pth" or sha256(target.read_bytes()).hexdigest()==CHECKSUM):continue
    tmp=target.with_suffix(target.suffix+".part")
    with urlopen(BASE+name,timeout=180) as src,tmp.open("wb") as dest:shutil.copyfileobj(src,dest)
    if name=="converter/checkpoint.pth" and sha256(tmp.read_bytes()).hexdigest()!=CHECKSUM:raise RuntimeError("Checkpoint checksum mismatch.")
    tmp.replace(target);print(name,flush=True)
if __name__=="__main__":main()
