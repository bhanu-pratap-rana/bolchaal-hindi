# Third-party assets and their licences

Rule (CLAUDE.md): never copy code from AGPL or GPL projects into the app, and never use a non-commercial model or dataset in a launch profile. `tools/validate_content.py --profile launch-…` fails if a launch voice is marked non-commercial in `content/voices.json`.

| Asset | Used for | Licence | Commercial use | Ships to learners? | Source |
| --- | --- | --- | --- | --- | --- |
| Anek Devanagari and its Latin (Ek Type), subset and cut to the widths and weights in use | Every text in the app | SIL Open Font License 1.1 (`web/src/fonts/OFL-Anek-Devanagari.txt`) | Yes | Yes (self-hosted woff2) | github.com/EkType/Anek |
| Google Sans, Latin and Devanagari (`web/src/app/fonts/`) | Every text in the new app (`app.html`) | SIL Open Font License 1.1 (`web/src/app/fonts/OFL-Google-Sans.txt`) | Yes | Yes (self-hosted woff2) | github.com/googlefonts/googlesans |
| Course badge (`web/src/img/badge*.webp`, and the app icons cut from it) | Logo | Supplied by the project owner; not redrawn. Rights stay with the owner | Owner to confirm | Yes | Owner's artwork |
| Paper grain (`web/src/img/grain.png`) | Faint print texture | Project work (generated noise) | Yes | Yes | Made for this project |
| Piper voice `hi_IN-pratham-medium` | Demo voice male_1 | CC BY-NC-SA 4.0 (trained on AI4Bharat data) | **No** | No (earlier preview only) | huggingface.co/rhasspy/piper-voices |
| Piper voice `hi_IN-priyamvada-medium` | Demo voices female_1, female_2 (pitch-shifted) | CC BY-NC-SA 4.0 | **No** | No (earlier preview only) | huggingface.co/rhasspy/piper-voices |
| Piper voice `hi_IN-rohan-medium` | Demo voice male_2 | IIT Madras IndicTTS licence (unverified wording; check before commercial use) | Unverified | No (earlier preview only) | huggingface.co/rhasspy/piper-voices |
| Kokoro-82M (hexgrad), via kokoro-onnx | Natural-voice profile `natural-kokoro` (hm_omega, hm_psi, hf_alpha, hf_beta) | Apache-2.0 (model card; Hindi voices' training data not documented, verify before launch) | Yes | Not yet (under listening test) | github.com/thewh1teagle/kokoro-onnx releases |
| espeak-ng (via kokoro-onnx) | Build-time Hindi phonemes for Kokoro | GPL-3.0 (build tool only) | Build tool only; not copied into the app | No | github.com/espeak-ng/espeak-ng |
| piper-tts (Python package) | Build-time speech synthesis | GPL-3.0 | Build tool only; not copied into the app | No | pypi.org/project/piper-tts |
| AI4Bharat Indic Parler-TTS (voices Aman, Rani, Rohit, Divya) | Earlier course voices (`launch-parler`), generated 2026-11-27, replaced by Maya 2 Native in December 2026 | Apache-2.0, as recorded in `content/voices.json` from the model card; not re-verified. The model is gated on Hugging Face (`tools/tts/parler_tts.py`) | Per that record; see TODO below | No longer; earlier versions in the git history hold that audio | huggingface.co/ai4bharat/indic-parler-tts |
| Maya 2 Native (Maya Research; voices Akshat, Ritvik, Shaunak, Tanushree, Ishwari) | Course voices (`launch-maya`), generated at build time. The model card says the voice names are synthetic personas | Apache-2.0, weights and code (`LICENSE` in both repositories) | Yes | Yes, as generated audio | huggingface.co/maya-research/maya2-native, github.com/MayaResearch/maya2-native |
| Mimi audio codec (Kyutai) | Turns Maya's output into sound at build time | CC-BY-4.0: **attribution required**, see below | Yes, with attribution | Only through the generated audio | huggingface.co/kyutai/mimi |
| Qwen3-1.7B-Base (Alibaba Cloud, Qwen team) | Base model Maya 2 Native was trained from | Apache-2.0 | Yes | No | huggingface.co/Qwen/Qwen3-1.7B-Base |
| Whisper large-v3-turbo (OpenAI) | Build-time check of every clip, and word times | MIT | Yes | No | huggingface.co/openai/whisper-large-v3-turbo |
| praat-parselmouth | Build-time pitch measurement | GPL-3.0 (build tool only) | Build tool only; not copied into the app | No | pypi.org/project/praat-parselmouth |
| pyloudnorm | Build-time loudness measurement | MIT | Yes | No | pypi.org/project/pyloudnorm |
| Azure AI Speech | Fallback launch voices (`launch-azure`) | Microsoft service terms | Yes, per terms | Not yet used | learn.microsoft.com |
| ffmpeg | Build-time audio encoding | LGPL/GPL (build tool) | Build tool only | No | ffmpeg.org |
| python-docx | Build-time DOCX extraction | MIT | Yes | No | pypi.org/project/python-docx |
| Playwright | Tests | Apache-2.0 | Yes | No | playwright.dev |
| Course text (बोलचाल की हिंदी: संवादात्मक पाठ) | Lesson content | Kendriya Hindi Sansthan course material | **Get written permission before a public launch** | Yes | Course DOCX (not committed) |
| Z-Image-Turbo (Tongyi-MAI), GGUF version by unsloth | Still picture of the fictional waiter | Apache-2.0 (licence tag on both model pages, read 2026-12-27) | Yes | Only the generated picture | huggingface.co/Tongyi-MAI/Z-Image-Turbo, huggingface.co/unsloth/Z-Image-Turbo-GGUF |
| Wan 2.2 I2V A14B (Wan-AI), GGUF version by QuantStack, with Wan2.2-Lightning (lightx2v) | Waiter video loops | Apache-2.0 (licence tag on all three model pages, read 2026-12-27) | Yes | Only the generated video | huggingface.co/Wan-AI/Wan2.2-I2V-A14B-Diffusers, huggingface.co/QuantStack/Wan2.2-I2V-A14B-GGUF, huggingface.co/lightx2v/Wan2.2-Lightning |
| Sculta 0.5.1 | Turns the project's own model files into 3D meshes | GPL-3.0-or-later (build tool only) | Build tool only; not copied into the app or the repository | No | npmjs.com/package/sculta-3d |
| Auto-rickshaw scene, models, movement and renderer (`tools/scene3d/`) | 3D driver video | Project work | Yes | Only the rendered video | Made for this project |

The course audio is built with the `launch-maya` profile (`content/voices.json`; Maya 2 Native via `tools/tts/maya_tts.py`); `profile` in `media/manifest.json` says which one made the files now in `media/`. The Parler, Piper and Kokoro rows apply only while audio from those profiles is in `media/`.

**Attribution for the audio:** "Voices generated with Maya 2 Native by Maya Research (Apache-2.0), using the Mimi codec by Kyutai ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The voices are synthetic." The same credit is on the app's About page.

Before a public or commercial launch, confirm permission to publish the course text.

Owner TODO (only while Parler audio is used): confirm Parler model licence and speaker terms (the model card and the Hugging Face gating terms for `ai4bharat/indic-parler-tts`, including any terms on the named speakers Aman, Rani, Rohit and Divya). This file does not assert them.

## Photographs (`web/src/photos/`)

The day 1 photo is from Flickr; all the others are from Wikimedia Commons. The same data is in `content/photos.json`, which the app uses for the credits it shows. Every file was changed: cropped, resized and converted to WebP, most also colour-adjusted. Photos under a CC BY-SA licence stay under that licence in their changed form; the licence covers the photo, not the app's code.

| File | Subject | Author | Licence | Source |
| --- | --- | --- | --- | --- |
| `d01.webp`, `d01-s.webp` | Travellers with luggage in the terminal, Mumbai airport ("Mumbai airport") | Alex Graves | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Flickr](https://www.flickr.com/photos/87244355@N00/376781004) |
| `d02.webp`, `d02-s.webp` | Travellers walking to the gates, Terminal 3, Delhi airport (Hindi and English gate sign) | Biswarup Ganguly | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Terminal_3_Interior_-_Indira_Gandhi_International_Airport_-_New_Delhi_2016-08-08_9235.JPG) |
| `d03.webp`, `d03-s.webp` | Passengers at platforms 14 and 15, Howrah station, Kolkata | Ravi Dwivedi | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Platform_14_and_15_of_Howrah_Railway_Station,_India.jpg) |
| `d04.webp`, `d04-s.webp` | Red city bus on a tree-lined road, Bengaluru | Ramesh NG from Bangalore, INDIA | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:A_BMTC_bus_Public_Transport_Bangalore_Karnataka_India_2014.jpg) |
| `d05.webp`, `d05-s.webp` | Delhi Metro Yellow Line train at the platform, Hindi exit sign | WillaMissionary | [Public domain](https://commons.wikimedia.org/wiki/File:DelhiMetroYellowLine2.JPG) | [Commons](https://commons.wikimedia.org/wiki/File:DelhiMetroYellowLine2.JPG) |
| `d06.webp`, `d06-s.webp` | Hotel room with a travel bag, Mamallapuram, Tamil Nadu | tshrinivasan | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Hotel_room_at_GRT_Temple_Bay_Resorts,_Mahabalipuram.jpeg) |
| `d07.webp`, `d07-s.webp` | Chefs making a giant naan in a restaurant kitchen, Delhi | plusgood | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:RTW2009-1088Delhi_(4325216633).jpg) |
| `d08.webp`, `d08-s.webp` | Yellow and green auto-rickshaws in Ahmedabad | Bernard Gagnon | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Auto_rickshaws_in_Ahmedabad.jpg) |
| `d09.webp`, `d09-s.webp` | Stall with sindoor cones and necklaces, Omkareshwar, Madhya Pradesh | Bernard Gagnon | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Omkareshwar_-_Sindoor.jpg) |
| `d10.webp`, `d10-s.webp` | Pharmacy counter open to the street, Gangtok, Sikkim | flowcomm | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Pharmacy,_Gangtok,_India_(8083933798).jpg) |
| `d11.webp`, `d11-s.webp` | Police station with Hindi signboard, Dadri, Uttar Pradesh | Captainbrahmin | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Kotwali_Dadri.jpg) |
| `d12.webp`, `d12-s.webp` | Ambulance with Hindi lettering outside AIIMS Bhopal | Suyash Dwivedi | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:AIIMS_Bhopal_Ambulance.jpg) |
| `d13.webp`, `d13-s.webp` | Bazaar street by Bhadra Fort, Ahmedabad | Ninara | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Historic_City_of_Ahmedabad_(52688850567).jpg) |
| `d14.webp`, `d14-s.webp` | Hawa Mahal and the street in front of it, Jaipur | Jakub Hałun | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:20191218_Pa%C5%82ac_Wiatr%C3%B3w_w_Jaipurze_1129_9124.jpg) |
| `d15.webp`, `d15-s.webp` | Two glasses of chai and samosas at dusk | Nilanjan Sasmal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Chai_Samosa.jpg) |
| `d16.webp`, `d16-s.webp` | Flower rangoli on the ground | McKay Savage from London, UK | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:India_-_Sights_%26_Culture_-_flower_rangoli_(3976618110).jpg) |
| `d17.webp`, `d17-s.webp` | Red tourist boat on Lake Pichola, Udaipur | Jakub Hałun | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:20191207_%C5%81%C3%B3d%C5%BA_turystyczna_na_Jeziorze_Pichola_1406_7139.jpg) |
| `d18.webp`, `d18-s.webp` | Fruit stall, Tiruchirappalli, Tamil Nadu | Rainer Halama | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Market_Stand_Tiruchirappalli-Fruits-WUS-04036.jpg) |
| `d19.webp`, `d19-s.webp` | Rangoli and lit lamps at the front door of a home, Hyderabad | Abhinaba Basu | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Diwali_Decorations_Kolam_Rangoli_Hyderabad_India.jpg) |
| `d20.webp`, `d20-s.webp` | Painted Diwali lamps being lit | Arnav | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Diwali_Celebration_04_(cropped).jpg) |
| `hero-1.webp`, `hero-1-s.webp` | Flower market seen from above, Bengaluru | Nishanth Jois | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Flower_market,_Bengaluru_(5407330828).jpg) |
| `hero-2.webp`, `hero-2-s.webp` | Travellers crossing the footbridge at sunrise, New Delhi railway station | Sai Subhang Boorlagadda | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:New_delhi_railway_station.jpg) |
| `hero-3.webp`, `hero-3-s.webp` | Birds over Albert Hall Museum, Jaipur | chetan | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Albert_Hall_(Museum).JPG) |

## Team portraits

`web/src/img/team/dhanji.webp`, `akash.webp` and `bhanu.webp` were supplied by the project team for the team section. They are not under an open licence: do not reuse them elsewhere. The backgrounds of the first two were replaced and all three were cropped; the faces are unchanged.
