# Natural voices: generate the course audio once

The site plays pre-made audio from `media/`. The course voices are **Maya 2 Native** (profile `launch-maya`, Apache-2.0, built-in synthetic voices, runs offline). The older Indic Parler-TTS way is kept at the end.

## The cast

| Slot | Voice | Used for | Pace (syllables/s) | Usual pitch |
| --- | --- | --- | --- | --- |
| `male_1` | Akshat | the learner as a man, some other men | 5.2 | 124 Hz |
| `male_2` | Shaunak | most staff, drivers, shopkeepers | 5.7 | 135 Hz |
| `male_3` | Ritvik | third man in a scene (d09 colleague, d19 family) | 6.5 | 177 Hz |
| `female_1` | Tanushree | the learner as a woman, some other women, all vocabulary words | 5.1 | 226 Hz |
| `female_2` | Ishwari | second woman in a scene | 5.5 | 253 Hz |

How they were chosen (2026-12-25): nine Hindi conversational voices read 28 sentences and 20 single words, two takes each, and were measured. These are measurements, not a listening test: **a Hindi speaker must still listen before publishing.**
- Abhay (4.0) and Nivedita (4.5) speak too slowly for the 4.8 to 5.6 target, Sreekar (6.4) too fast.
- Akshat and Shaunak talk together most often. They are close in pitch (1.5 semitones) but far apart in timbre (17 on a scale where two clips of one voice differ by 6). Ritvik is higher (177 Hz) and was the first choice, but he really speaks at 6.5 syllables/s, which is fast for learners: his first measurement (5.6) included silence and a stray sound at the end of each take. He now has only 8 line versions.
- Tanushree was among the clearest on single words (the right word was chosen 56 times in 60) and says them without dragging.
- Change a voice by editing `voice`, `label` and `f0` (its usual pitch, used to catch odd takes) in `content/voices.json`.

## Build (Apple Silicon Mac, 16 GB or more free disk, 24 GB memory recommended)

```bash
# one-time setup: Python 3.12, ffmpeg, the Maya code and four sets of weights
brew install python@3.12 ffmpeg git
python3.12 -m venv .venv-maya && source .venv-maya/bin/activate
pip install torch==2.8.0 torchaudio==2.8.0 transformers==5.6.2 numpy scipy soundfile praat-parselmouth pyloudnorm
git clone https://github.com/MayaResearch/maya2-native ~/models/maya2-native-code
hf download maya-research/maya2-native --local-dir ~/models/maya2-native
hf download kyutai/mimi --local-dir ~/models/mimi
hf download openai/whisper-large-v3-turbo --local-dir ~/models/whisper-large-v3-turbo

export MAYA_CODE=~/models/maya2-native-code MAYA_WEIGHTS=~/models/maya2-native
export MIMI_WEIGHTS=~/models/mimi WHISPER_WEIGHTS=~/models/whisper-large-v3-turbo

# the whole course; run the same command again after any stop and it continues
caffeinate -i python tools/build_audio.py --profile launch-maya

# then
python tools/audio_qc.py                                   # what to listen to first
python3 tools/validate_content.py --profile launch-maya
python3 tools/build_web.py --only all
```
`--lesson d07` builds one day. `MEDIA_DIR=/some/folder` builds next to the live `media/` for comparison. Finished takes are kept in `.cache/maya` (32-bit WAV, about 1.5 GB for the course); keep that folder until the voices are accepted. The first line printed says `running on mps` when the GPU is used.

## What the build does

1. **Takes.** Two takes of each line and up to four of each single word, 24 at a time. Batching does not change the result: hidden states of a mixed batch match the reference decoder run one line at a time, up to 16-bit rounding.
2. **Check** (`tools/maya/listen.py`, `tools/tts/quality.py`). Whisper large-v3-turbo writes down what it hears; spellings that sound the same and numbers do not count as errors. A missing word, an extra word or another gender/number ending (सकता/सकती) fails even in a long line. Also checked: pace, length, a cut-off ending, pauses, noise, clipping, stopping by itself, and pitch far from the voice's usual. A single word that Whisper spells oddly passes only if it still sounds close and Whisper picks the right word out of the 24 most similar words of the course.
3. **Retry.** Lines without a passing take get new seeds, up to 8 takes. The best take is used either way; lines that still fail are in `media/review.json` with the reasons.
4. **Join** (`tools/stitch.py`). Silence is trimmed, edges fade (8 ms and 30 ms), every clip is set to -18 LUFS with peaks held at -1.5 dBFS, and gaps between lines are 0.35 to 0.8 s: short after a brief reply, longer after a question or a long line, always the same for the same lines.
5. **Word times.** `media/manifest.json` has `words` next to `cues` in each variant: one entry per line, holding `[start, end]` in the scene file for each whitespace-separated word of the displayed Hindi, or `null` where the alignment is not trusted.
6. **Files.** 24 kHz mono MP3, constant bitrate: 64 kbit/s, stepping down only for a scene that would pass the 1,165,000-byte limit.

## Measured on day 1 (2026-12-25, MacBook M5, both learner versions, 25 vocabulary words)

d01 has 91 clips and d09 has 184. A build takes about 4 to 6 s per finished clip including loading the models. The whole course has 2,241 clips; expect about 3 to 4 hours. Lines: median pace 5.3 to 5.8 syllables/s (Ritvik 6.5), 89 of 91 clips of d01 and 180 of 184 of d09 passed (the others are in `review.json`; most are only slightly fast), clips within 1.5 LU of each other, word times for every line version. No voice says a lone जी अवश्य। in a way Whisper recognises: listen to it.

Ritvik, Ishwari and Vrinda often stay silent after the line and then start another sound for under 0.1 s. `drop_blip` in `tools/stitch.py` removes it.

 Word times were checked on joined single words with known edges: starts are off by about 60 ms (median) in running speech and 0 to 20 ms next to a pause.

## Older option: Indic Parler-TTS

### On your Mac (Apple Silicon, 16 GB RAM or more)

Uses the Mac's GPU through PyTorch's MPS backend. Not yet tested on a Mac: the first run will show whether every step works on MPS (the fallback setting below covers missing operations).

```bash
# one-time setup
brew install python@3.12 ffmpeg git
git clone https://github.com/bhanu-pratap-rana/bolchaal-hindi && cd bolchaal-hindi
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r tools/requirements.txt
pip install torch soundfile git+https://github.com/huggingface/parler-tts.git
pip install -U "protobuf>=5.26" sentencepiece   # the tokenizer needs a newer protobuf than parler-tts pulls in

# accept the model's terms at https://huggingface.co/ai4bharat/indic-parler-tts, then
huggingface-cli login            # paste a read token from huggingface.co/settings/tokens

export PYTORCH_ENABLE_MPS_FALLBACK=1

# 1) listening test: four short files, one per voice; check each voice's gender
python3 tools/voice_samples.py --profile launch-parler      # writes samples/launch-parler-*.wav, then: open samples

# 2) the whole course (resumable: rerun after any stop and finished clips are reused)
caffeinate -i python3 tools/build_audio.py --profile launch-parler

# 3) check, then send it to GitHub on a branch
python3 tools/audio_qc.py
python3 tools/validate_content.py --profile launch-parler
git checkout -b voices-parler && git add media content/voices.json
git commit -m "Natural voices: whole course generated with Indic Parler-TTS" && git push -u origin voices-parler
```
`caffeinate -i` keeps the Mac awake while it runs; keep it plugged in. The first line printed says `Parler-TTS running on mps` when the GPU is used.

If a voice in the listening test is the wrong gender, swap the `speaker`, `label` and the name in `description` between slots in `content/voices.json` (profile `launch-parler`) and run the test again.

### On Google Colab (free GPU)

Open `tools/colab_parler.ipynb` in Colab (https://colab.research.google.com/github/bhanu-pratap-rana/bolchaal-hindi/blob/main/tools/colab_parler.ipynb), choose a T4 GPU and run the cells in order. It saves clips to Google Drive so a disconnect doesn't lose work, and pushes the result to the `voices-parler` branch.

### After either option
Tell Claude (or run it yourself): merge `voices-parler`, run `python3 tools/build_web.py --only all` and the tests, and the live site switches to the new voices. The teacher should then listen to every scene in both learner versions; `tools/audio_qc.py` lists the lines to listen to first.
