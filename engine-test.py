import numpy as np
from engine import select_reference
sr=22050
def tone(n,amp=.12):return np.sin(np.arange(n)*2*np.pi*175/sr).astype(np.float32)*amp
# Reference selection rejects silent/too-short clips, keeps well-leveled excerpts.
for sample in [np.zeros(sr*10),np.zeros(sr)]:
 try:select_reference(sample,sr);raise AssertionError("bad clip accepted")
 except ValueError: pass
x=np.concatenate([np.zeros(sr),tone(sr*18),np.zeros(sr)])
result=select_reference(x,sr)
assert 1<=len(result)<=3 and all(len(x)>=sr*4 for x in result)
assert all(np.max(np.abs(x))<=.91 for x in result)
assert np.array_equal(select_reference(x,sr,False)[0],x)
print("Reference selection, silence rejection, duration and peak checks passed.")
