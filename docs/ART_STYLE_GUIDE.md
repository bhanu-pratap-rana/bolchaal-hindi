# Art and interface style guide

Status: in use since the city redesign. The drawings of the earlier design (`web/src/art`) are gone. Tokens and components are in `web/src/css/base.css`; this page says how to use them.

## 1. The look
A printed travel magazine you can talk to. Very large condensed Devanagari hangs from a headline string, real photographs run to the edge in unequal crops, colour is printed flat. Do not add equal card grids, glass, colour washes behind content, coloured side bars, emoji or confetti.

## 2. The badge
The owner's artwork (`web/src/img/badge.webp`, `badge-s.webp`). Never redraw, recolour, crop or stretch it. It is the masthead, the stamp for a finished day, and in the footer. The small app icons are derived from it.

## 3. Colour
- One flat stock per part of the course (`web/src/js/parts.js`): On the move (yellow), Eat, sleep, shop (pink), When you need help (green), With people (blue). The four names are proposals and need the owner's approval.
- Ink `#0A1033` for type and for the scene page. White sheets for other speakers; the learner's sheets have the stock colour.
- Orange `#FF5B2E` with ink on it means "press" and nothing else. One orange button per screen, plus the round play keys.
- Text is 4.5:1 or better on every surface and in both themes; `python3 tools/check_contrast.py` checks each pair.

## 4. Type
One family, Anek (Ek Type, OFL). The condensed extra-bold cut is for anything that hangs or shouts, the normal cut for reading. Roman stands large under the Hindi and lights with it, because learners may not read Devanagari. Nothing is smaller than 14 px.

## 5. Photographs
- Real places in India, with people in them where possible. No generated pictures. Anyone recognisable must be shown with respect; no photo of a person in distress.
- Files: `web/src/photos/<day>.webp` and `<day>-s.webp`. A file named after a scene (`d07s3.webp`) replaces the day's photo in that scene.
- Each needs an entry in `content/photos.json` (author, licence, source, changes, focus point) and a row in `docs/LICENCES.md`. Only CC BY, CC BY-SA, CC0 or public domain. `tests/unit/test_photos.py` checks credits, licences and sizes. The app shows them at `#/credits`.
- Known weak spot: day 1 (an empty arrivals hall) should get a warmer picture with people.

## 6. Motion
- Things have weight: sheets are thrown, words are pulled, tiles fall, stamps land. Gestures are springs in `js/physics.js`, `js/touch.js` and `js/world.js`; CSS moves only transform and opacity.
- Every gesture has a visible key and works from the keyboard. With reduced motion everything arrives in place without travelling.

## 7. Words in the interface
Plain, short English that says what happens. Every voice is labelled "AI voice". New strings go into `docs/PLACEHOLDERS.md` until the owner confirms them.
