# Living Scenes: video lessons and a real app layout

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Turn the magazine-style site into a learning app in which every conversation plays over a realistic looping video of the person the learner is talking to.

**Status:** approved 27 December 2026 with the changes listed below.

**Architecture:** The learner is the camera, so only the other person is ever on screen. Each place has one still image and two short loops made from it: `talk` (they speak) and `listen` (they wait and nod). The existing audio player already reports the current line, and that event picks the loop. The interface around it is rebuilt as an app with a bottom bar and a guided Watch, Speak, Check flow. Player, recording, checking, service worker and saved progress are kept.

**Tech stack:** Static ES modules, no framework. HTML `<video>`. AI image and video models for the source clips. ffmpeg for grading and compression. Playwright and unittest.

**Mockup:** `2026-12-27-video-scenes-mockup.png` (today's photos stand in for the videos).

## Decisions by the user (27 December 2026)

- The plan is approved with three changes: free tools for the prototype, video that stops when the dialogue finishes, and camera angles to be tested.
- Videos are made with free Apache-2.0 models on the user's own Google Colab GPU: Z-Image-Turbo for stills, Wan 2.2 I2V A14B with the 4-step Lightning LoRA for video. No paid video service.

## What is needed from the user

- Run `tools/colab_living_scenes.ipynb` in their own Colab, on an A100 or L4 with High-RAM. The free T4 is too small for this model. No password, token or key is shared; the result is a zip file they download.
- A real iPhone for five minutes during the pilot.

## Global constraints

- Code starts from GitHub `main`, on branch `feature/living-scenes`. `main` and the live site change only after the user approves.
- No secrets in the repo or in `web/`. Video generation happens before the build, never in the visitor's browser.
- Hindi wording is not changed. Lessons stay `status: "review"`.
- Every scene shows "AI voice and video". The About page says that people and places on video are generated.
- No real or recognisable person, no brand, no readable invented Hindi or English on signs, no official emblem or real police insignia. People are clearly adults and shown with dignity.
- 44 px targets, 4.5:1 contrast, visible focus, keyboard use, `prefers-reduced-motion`.
- Video is always muted, `playsinline`, and decorative to screen readers. The words carry the lesson.
- Saved progress, recordings and existing links (`#/scene/d07s13`) keep working.

## How the 7 keywords are used

They describe how each picture is made. They are built into the video, not run live in the browser.

| Keyword | Rule for every place | Where it shows most |
|---|---|---|
| PBR materials | Name real surfaces: brushed steel, worn wood, cotton, brass, wet asphalt | Metro gates, restaurant brass, auto-rickshaw paint |
| Soft shadows | Large soft light sources; contact shadow under hands, cups, bags | Hotel desk, clinic, shops |
| HDRI lighting | Light comes from the real place: windows, tube lights, street, sky | Taxi windows, airport glass, Diwali street |
| Planar reflection | One plausible reflective plane | Airport floor, counter glass, wet road |
| Volumetric fog | Light haze for depth, never hiding the face | Railway platform at dawn, temple incense |
| Particles | One small moving element suited to the place | Steam from food, dust in sun, rain on taxi glass, diya sparks |
| Colour grading | One shared grade applied to all clips by script | Everything looks like one film |

All seven are considered for each place, but fog or rain is not forced into a pharmacy or an office.

## Shot rules

- Locked camera, 16:9, person centred with the centre square safe: phones show the square, laptops the full width. The person looks just beside the lens.
- Both loops are 5 s, the length the model is made for. First and last frame are the same still, so loops repeat cleanly and can swap.
- `listen`: mouth closed, blinking, small nods, background life. `talk`: calm natural mouth movement, one small gesture.
- Lips move while the person speaks but do not match each Hindi word. Exact lip-sync would need a separate clip per line (about 1,000) and is out of scope.

## Camera angles

The pilot makes the waiter from three angles, and the user picks one on a phone: A, from the guest's chair looking slightly up, waist up; B, eye level, chest up; C, from the chair, three-quarter view with more of the room. The choice sets the default; each place then follows where the learner really is:

| Learner's position | Places | Camera |
|---|---|---|
| Standing at a counter | tickets, check-in, reception, shops, pharmacy | eye level, counter edge in view |
| Seated | restaurant, clinic, family dinner | seat height, as chosen in the pilot |
| In a vehicle | taxi, auto, bus, train, metro | from the passenger's seat; the driver turns or is seen in the mirror |
| Walking or standing outside | platform, street, fort, temple | eye level, a little wider |
| On the phone | restaurant booking, bank, emergency | the other person at their desk with a headset |

Check for every angle: the face stays inside the phone's square, mouth and hands are clear of the captions, eyes are at a believable height, and the angle is the same in both loops.

## When the video plays and stops

- `talk` starts when the other person's voice starts and gives way to `listen` when that line's audio ends, not at the end of the 5 s loop. Of the 499 lines spoken by others, half last under 3.8 s; longer lines repeat the loop.
- `listen` runs during the learner's lines and in the short silences.
- When the last line ends, `talk` stops at once, and within half a second the picture settles on the still. Nothing keeps moving after the conversation.
- Replay starts it again. Pause freezes it. Slower audio simply runs the loop for longer.

## Places: 49 video sets cover all 141 scenes

| Days | Sets |
|---|---|
| 1, 2 | airport help desk (woman), arrivals officer (man), money and SIM counter (woman), check-in counter (man), departure hall staff (man), airport security (woman) |
| 3 | ticket window (woman), platform staff (woman), porter (man), train compartment (woman) |
| 4 | bus counter (man), bus conductor (man) |
| 5 | metro counter (man), metro concourse (man), metro security (woman), metro coach (woman) |
| 6, 7 | hotel reception (man), hotel staff (woman), restaurant waiter (man), restaurant phone desk (woman) |
| 8 | taxi driver from the back seat (man), auto-rickshaw driver (man) |
| 9 | supermarket (man), fruit stall (man), clothes shop (man), handicraft shop (man), English-speaking colleague (man) |
| 10 | hospital desk (woman), doctor (man), pharmacy (man) |
| 11, 12 | police station (woman), police on the street (woman), embassy desk (woman), visa office (man), phone shop (man), bank call desk (man), emergency call desk (woman), passer-by (man) |
| 13 to 17 | old-city local (man), fort local (woman), host at home (man), temple friend (woman), fort guide (man) |
| 19, 20 | mother, father, friend (woman), friend (man), family member (man), Diwali street (woman) |

Day 18 reuses the hotel, station and local-person sets. In scenes with several speakers the picture changes to whoever is speaking. The airport announcement (day 2) plays over the departure hall in `listen`.

**Voice match.** In 40 speaking parts the other person's voice switches from a woman to a man when the learner is a woman. On video that would put a man's voice on a woman. For those parts the woman-learner version will use the second female voice (Ishwari), so only those lines are generated again. Two exceptions, because Ishwari already speaks in those scenes: day 18's local person becomes the old-city man, and day 19's friend becomes a man, as in today's audio. That leaves 38 parts to change.

## App layout

- **Bottom bar (side rail on laptop):** Learn, Practise, Words, Progress. Hidden inside a conversation. Settings sits at the top of Progress.
- **Learn:** Continue card, then the 20 days as stops on one route. All days stay open; nothing is locked.
- **Day:** list of conversations, each showing what is done and what is next.
- **Conversation:** video on top, the current line below, one big button. Watch leads to Speak, Speak to Check, and each can be skipped or opened directly.
- **Practise:** five lines from conversations already heard, using the current Speak and Check tools.
- **Words and Progress:** existing word list and passport stamps in the new layout.
- **Look:** colours come from the user's logo: indigo `#17124A`, violet `#4A22B8`, marigold `#FFB01F` for "your turn", green `#1D9A6C` for done, ground `#F3F4FC`. Current Anek typeface at normal width; the giant condensed headlines, paper texture and sheet pile go.

## Review focus

1. Phone blocks autoplay (iPhone Low Power Mode): the still shows and the audio lesson works.
2. Slow or lost network mid-scene: audio never waits for video.
3. Fast line skipping: the final loop matches the current line, with no black flash (test on a real iPhone).
4. Reduced motion, Save-Data or pictures hidden: still only, no video request.
5. The learner is speaking or recording: the person on video keeps listening and moving.
6. Returning learner with old saved progress: nothing lost.

---

## Stage 1: Pilot (stop for approval at the end)

### Task 1: Pilot videos on Colab
**Files:** Create `tools/colab_living_scenes.ipynb`, `docs/VIDEO.md` (models, licences, settings, date).
- [x] Write the notebook: six stills (three angles, two each), then `listen` and `talk` for the chosen stills. Checked on the Mac with a miniature model: 4 steps split 2 and 2 between the two experts, first and last frame accepted. Not yet run with the real models.
- [ ] User runs it and returns `bolchaal-pilot.zip`.
- [ ] Check each loop at 0, 25, 50, 75, 100% and across the join. Reject: changed face, wrong fingers, visible jump, garbled signs, plastic skin, mouth moving in `listen`.
- [ ] If the quality is not good enough: 8 to 20 steps without the LoRA, then a different still. Record time per clip and commit.

### Task 2: Clip preparation
**Files:** Create `tools/build_video.py`, `content/video.json`; Test `tests/unit/test_build_video.py`.
**Produces:** `web/src/video/<set>-<talk|listen>-<sq|wide>.<hash8>.mp4`, stills `web/src/photos/v-<set>.webp` and `-s.webp`. `content/video.json`: `{"sets": {"<set>": {"gender": "m|f|group", "alt": str, "model": str}}, "scenes": {"<scene>": {"<role>": {"set": str, "f": str?}}}}`. `f` names a different set for the woman-learner version. Stills go to `web/src/photos/` so they save offline; only MP4 files go in `web/src/video/`.
- [ ] Failing tests: `sq` is 720x720, `wide` 1280x720, no audio track, H.264 yuv420p with faststart, each file at most 1.5 MB, first and last frame SSIM at least 0.95, screen gender equals voice gender for every scene listed. Scenes not listed yet keep their photo; Task 9 turns on the check that none is missing.
- [ ] Implement `prepare(src: Path, set_id: str, kind: str) -> list[Path]` with one shared grade; make the tests pass; commit.

### Task 3: Video stage
**Files:** Create `web/src/js/scene-video.js`; Modify `web/src/js/scene.js`, `web/src/js/data.js`, `tools/build_web.py`, `web/src/sw.js`, `web/src/js/offline.js`, `web/src/css/scene.css`, `playwright.config.ts`, `.github/workflows/site.yml`; Test `tests/e2e/video.spec.ts`.
**Produces:** `class SceneVideo { constructor(sets, {wide}); el; show(role: string, kind: 'talk'|'listen'); freeze(on: boolean); destroy(); }`
- [ ] Failing tests: other person's line shows `talk`; learner's line shows `listen`; the quiet after a line (past the cue's end) shows `listen`; an open Speak turn and a running recording keep `listen` moving although the audio is paused; only the learner's own Pause freezes; Check shows `listen`; a change of speaker changes the person; within 0.5 s of the last line's end the still shows and both videos are paused; ten quick skips end on the right loop; blocked autoplay, failed video, reduced motion and Save-Data each show the still while the audio advances; leaving the scene removes both videos.
- [ ] Implement driven by the scene's state, not the audio player's. Two stacked `<video>` elements over the still; set `video.muted = true` as a property; fade over 200 ms only after the new clip's `playing` event. `talk` loads after audio is ready. Lesson speed does not change video speed.
- [ ] `sw.js` returns early for `/video/`; `build_web.py` keeps videos and `v-*` stills out of the install list; a day saved offline includes its stills. Run video tests in Chrome and WebKit, because Playwright's own Chromium may not play H.264. Commit.

### Task 4: New conversation screen
**Files:** Modify `web/src/js/scene.js`, `scene-player-ui.js`, `scene-speak.js`, `scene-check.js`, `scene-finish.js`, `web/src/css/scene.css`, `base.css`; Create `web/src/js/scene-caption.js` (replaces `scene-deck.js`); Test `scene.spec.ts`, `player.spec.ts`, `touch.spec.ts`.
- [ ] Failing tests: Watch ends with "Now you speak"; Speak ends with "Check yourself"; each step opens directly; the longest line in the course fits or scrolls at 320 px wide without covering the button; "AI voice and video" is visible.
- [ ] Implement as in mockup screens 2 and 3; keep the passport conversation of day 1 (`start.js`, `scene-hand.js`) working in the new screen; replace tests that describe the old sheet pile; run the full suite; commit.

### Task 5: Pilot review
- [ ] Run scene `d07s13` on phone and laptop sizes and on the user's iPhone through a private preview, record a short screen video, and send it to the user with the three camera angles and the GPU time per place.
- [ ] **Stop. Continue only when the user approves the look.**

## Stage 2: The app around it

### Task 6: App frame and Learn
**Files:** Create `web/src/js/nav.js`, `web/src/js/learn.js` (replaces `home.js`); Modify `app.js`, `start.js`, `index.html` (preload list), `tools/check_budget.py` (it reads `home.js` by name), `course.js`, `base.css`, `pages.css`; Test `home.spec.ts`, `route.spec.ts`, `a11y.spec.ts`.
- [ ] Failing tests: four tabs with `aria-current`; bar hidden in a scene; Continue opens the right scene and step for new, midway and finished learners; old links still open; progress saved by today's version is read.
- [ ] Implement as in mockup screens 1 and 4; commit.

### Task 7: Practise, Words, Progress
**Files:** Create `web/src/js/practise.js`; Modify `pages.js`, `cards.js`, `pages.css`; Test `flows.spec.ts`.
**Produces:** `pickLines(progress, lessons, n = 5): {scene: string, line: number}[]`, only from conversations already heard.
- [ ] Failing tests: nothing heard yet shows a button to the first conversation; five lines otherwise; words marked known and stamps survive the update.
- [ ] Implement; commit.

## Stage 3: All places

### Task 8: Matching voices
**Files:** Modify the `voice.f` entries in `content/lessons/*.json`, `tools/validate_content.py`; regenerate only affected audio with the existing Maya build.
- [ ] First copy the voice take cache to a durable folder; without it whole days would be generated again.
- [ ] Failing validator test for a voice and screen gender mismatch; change the entries; rebuild; run `tools/audio_qc.py`; commit.

### Task 9: Remaining 48 sets
**Files:** `media/video/prompts/*.json`, `content/video.json`, `web/src/video/`.
- [ ] Work in six batches by the table above. Check every clip with Task 1's reject list; at most three attempts per clip, then simplify the shot.
- [ ] After each batch send the user one contact sheet and the GPU time used; commit per batch.
- [ ] Turn on the check that all 141 scenes and all their speaking roles have a set.
- [ ] Check that total `dist/` is below 600 MB (GitHub Pages limit is 1 GB).

### Task 10: Release
- [ ] Update budget, licences, About and credits. Report outdated parts of `CLAUDE.md` to the user.
- [ ] Validate, unit tests, Playwright laptop and phone, plus a WebKit run for video. User tries one real iPhone and one Android phone.
- [ ] Open a pull request. **Merge and publish only after the user says yes**, then check the live pages.

## Review record

Draft 1 was checked against the code and all 20 lessons by a separate reviewer. Ten points were raised and all ten were changed: video must keep moving during the learner's turn; several speakers per scene (44 sets became 49); stills separated from videos for offline use; test browsers that can play the clips; pilot checks that can pass before all places exist; corrected voice count and cache backup; safe fades on iPhone; missing files named; what the user must supply; mouths stop in the silence between lines.

Rejected alternatives:
- **Live 3D in the browser:** realistic people do not reach this quality on ordinary phones and would drain the battery.
- **Blender renders:** good for places and vehicles, weak for believable people, and far more work for 49 places.
- **Stock footage:** free clips rarely match an Indian counter, uniform or viewpoint, and cannot give matching talk and listen loops of one person.
