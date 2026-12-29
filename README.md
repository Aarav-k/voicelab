# VoiceLab — acoustic studio

A free, browser-local voice analyzer and an optional local voice-generation engine. No account, analytics, or uploads are required for analysis. VoiceLab measures acoustic features, not a unique speaker identity and not an AI model's hidden parameters.

## Browser analyzer

Open the public GitHub Pages link once published, or from a checkout run `python -m http.server 8765` and visit http://localhost:8765.
- A/B analysis of up to 3 minutes of local audio, using the browser's available audio decoders.
- Median/mean/p10/p90 fundamental frequency, pitch range and variability in semitones, YIN confidence, short-time RMS, peak, clipping, dynamic range, audible activity, pause timings, spectral centroid/roll-off/high-band energy, periodicity and approximate LPC resonance peaks.
- Optional transcript for words per minute; this is not ASR.
- Independently adjust pitch and tempo, low/high shelves and gain. Listen, download WAV and analyze the result. Suggestions are acoustic-only, not identity matching.
- Export JSON including contours and detected pauses.

Limitations: background music, room noise, overlapping speakers, microphone, content and language influence estimates. Periodicity does not equal a clinical harmonics-to-noise measure. Resonance peaks are not reliable vowel-specific formants. Pitch changes also change timbre; extreme time stretching may produce artifacts. Use clean, comparable speech and listen to the results.

## Optional authorized voice generation (local only)

OpenVoice V2 transfers tone color; it does not automatically transfer acting. The performed-reading mode carries your own delivery, emphasis and pauses into the authorized target timbre. Script mode uses MeloTTS English. The original upstream model weights remain unchanged. We improve the pipeline by selecting multiple non-overlapping reference passages, conservative trim/filter/gain and correct source embeddings; baseline mode skips cleanup for controlled comparisons. The upstream watermark stays on.

Use only voices you own or have permission to reproduce. Disclose synthetic audio when appropriate; do not impersonate someone or misrepresent their consent. GitHub Pages hosts only the static analyzer. Model generation requires your computer; no public shared compute is included.

### Install (Linux / WSL; Python 3.9 preferred)

```sh
python3.9 -m venv .venv
source .venv/bin/activate
# Install a suitable matching CPU build of PyTorch and torchaudio.
pip install torch==2.4.1 torchaudio==2.4.1 --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements-engine.txt
python -m unidic download
```

Install FFmpeg and the system dependencies recommended by [OpenVoice](https://github.com/myshell-ai/OpenVoice/blob/main/docs/USAGE.md) and [MeloTTS](https://github.com/myshell-ai/MeloTTS). Run `python fetch_checkpoints.py` to download the pinned, official [V2 checkpoint files](https://huggingface.co/myshell-ai/OpenVoiceV2) into `checkpoints_v2/`; the script verifies the converter SHA-256. Start the engine:

```sh
uvicorn server:app --host 127.0.0.1 --port 8765
```

Visit http://127.0.0.1:8765. Upload a 10–30 second clean authorized reference in A. Either enter a script or put your own performed reading in B. Confirm your authorization. CPU generation can take time; first run downloads model dependencies. For GPU, configure compatible PyTorch and `VOICE_DEVICE=cuda:0`.

A/B testing: endpoint `/api/generate` supports `baseline=true` (no reference cleanup), and fixed seed 42. Compare identical text/reference and levels. Measure intelligibility, pitch/range, pauses, clipped samples, runtime, and blind listener naturalness; improvements are not established until these tests pass.

## Verification

```sh
node test.js
python engine-test.py
```

Browser integration test (requires Playwright and a Chromium executable): `node browser-test.js`. Tests use synthetic tones, not third-party audio. Model weight inference must be tested on an installed checkpoint before calling the engine production-ready.

## Sources

- [OpenVoice](https://github.com/myshell-ai/OpenVoice), MIT, [official V2 example](https://github.com/myshell-ai/OpenVoice/blob/main/demo_part3.ipynb).
- [MeloTTS](https://github.com/myshell-ai/MeloTTS), MIT.
- [YIN pitch estimation](https://doi.org/10.1121/1.1458024), original method, independently implemented here.
