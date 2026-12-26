# बोलचाल की हिंदी · Bolchaal Hindi

Spoken Hindi for travellers and international students. Twenty days of everyday conversations in India — airport, railway, metro, hotel, restaurant, shopping, health, emergencies, festivals — each voiced by distinct **AI-generated** voices, with Hindi, Roman and English line by line.

**Preview site:** https://bhanu-pratap-rana.github.io/bolchaal-hindi/
The lessons were drafted with AI help from the Kendriya Hindi Sansthan course text and are **still under review by students and a Hindi teacher**. Voices are AI-generated demo voices (non-commercial licence).

## What a learner can do
- **Listen:** each line is a printed sheet; its words hang from a headline string and light up, Hindi and Roman together, as they are spoken. Throw a sheet to turn it, hold a phrase to repeat it, pull it down to slow it. Every gesture also has a key. A list of all lines, speeds, keyboard shortcuts (Space, J, L, R), lock-screen controls where supported.
- **Speak:** the player stops before each of your lines. Say it, hear the model, optionally record yourself and slide the bars of your voice along the model's to compare the rhythm. Recordings stay on your device.
- **Check:** short listening questions per scene: build the line from word tiles, what a line means, which word fills a gap, which word you heard.
- **Learn as a man or a woman:** Hindi verbs change with the speaker. The switch changes your lines, what people say to you, and your voice.
- **Script:** Hindi + Roman, Roman only, or Hindi only. English on or off. "Listen first" hides each line until heard.
- **Passport:** a place for each of the 20 days, stamped with the date when every scene of the day has been heard.
- **Words:** every glossary word with audio; mark words known.
- **Offline:** save a day on your phone and play it without data.
- **Report a problem** on any line: opens a prefilled GitHub issue.

## For reviewers (students and the teacher)
- Open the site with `?review=1` (e.g. `…/bolchaal-hindi/?review=1#/day/d05`). Each line gets OK / Fix and a note, for the man and the woman version. Export the CSV from the day page and send it back.
- Or work in a spreadsheet: `python3 tools/review_csv.py export d05`, edit `review/d05.csv`, then `python3 tools/review_csv.py import review/d05.csv` shows a diff (Hindi wording changes listed first); add `--write` to apply.
- Notes on what to check per day are in `docs/review-notes/`.
- A lesson goes live in a production build only when its `status` is `published` and every scene has teacher sign-off in `content/signoff/dNN.json`.

## Develop
Prerequisites: Python 3.11+, Node 20+, ffmpeg.
```bash
pip install -r tools/requirements.txt
npm ci && npx playwright install chromium
python3 tools/validate_content.py
python3 tools/build_web.py --only all      # uses committed audio in media/
npm run serve                               # http://localhost:8788
python3 -m unittest discover -s tests/unit && npx playwright test
```
Preview the site locally: `npm run build && npm run serve`, then open http://localhost:8788/. `npm run build` includes published lessons only, so while every lesson is still `review` it shows "No lessons are published yet"; to preview the lessons in review (with the preview banner), run `npm run build:preview && npm run serve`. The end-to-end tests use the preview build and serve it under `/bolchaal-hindi/` like GitHub Pages (`playwright.config.ts`).
Regenerating audio (only after content changes): see `docs/VOICES.md` (Maya 2 Native, `--profile launch-maya`, on an Apple Silicon Mac). Only changed lines are synthesised, and each is checked as it is made; then run `python3 tools/audio_qc.py` for the lines to listen to first. Commit `media/`. The quick robotic demo voices are still available with `--profile demo-piper`.

## Layout
```
content/lessons/dNN.json   lesson text (source of truth)        content/voices.json   voice slots per profile
content/pronunciation.json words the voice should say differently
media/                     generated audio + cues (committed)   tools/                validate, audio, site, review CSV, DOCX extract
web/src/                   the app: index.html, css/ (base, pages, scene), js/ (ES modules, no framework), sw.js, fonts/, photos/, img/ (the owner's badge)
content/photos.json        photo credits and focus points      content/home-lines.json  scenes whose lines home may play
tests/unit, tests/e2e      Python unit tests, Playwright tests (laptop + phone)
docs/                      plan link, content guide, review notes, licences, Claude Code prompts
```

How the app is put together: `js/app.js` is the router and loads each page's module on its route. `js/player.js` is the only audio engine; it plays one stitched file per scene with cue times. Real word times (`words` on a line) light the words when a lesson has them, otherwise they are estimated. `js/line.js` draws the hanging phrase, `js/physics.js`, `js/touch.js` and `js/world.js` hold the motion. `css/scene.css` applies on scenes only. Look and rules: `docs/ART_STYLE_GUIDE.md`.

## Status
Built and tested: all 20 days drafted (950 lines, Roman + feminine variants), demo audio, the app with every feature above, CI that validates, tests and deploys to GitHub Pages.
Not done yet: teacher and student review of text and audio; written permission from KHS to publish the course text; tests on real iPhone and Android devices.
