# Bolchaal Hindi redesign: revised final plan

Plan only, no application code. I re-inspected the real repo read-only at `/Users/bhanuprataprana/Projects/bolchaal-hindi` (branch `voices-parler`) for this revision. The session's working directory, `/Users/bhanuprataprana/Downloads/Projects/bolchaal-hindi`, is the stale copy.

Labels: FACT (read or computed this session), EVIDENCE (Phase 1/2 reports or the review), INFERENCE, OPINION.

Nothing was rendered, served or tested in this revision either. No Lighthouse, Playwright or browser run exists, so every layout and performance number is still arithmetic or a budget.

---

## Part 1. Reviewer objections and what changed

"Before" is the reviewer's score. I have no second review, so "after" is not a score: the last column is my own expectation and is OPINION.

| Criterion | Before | Objection | What changed | Expected after (OPINION) |
|---|---|---|---|---|
| Devanagari legibility | 3 | Hindi UI text at weight 400 would fall to a system font; step 6 test would not catch it; Tiro Latin removal unseen; nothing rendered | Accepted. All Mukta Hindi is weight 600 through one rule (2.2). New e2e asserts every `[lang=hi]` element renders in a loaded Mukta or Tiro face. Tiro Latin stays by default; removal is conditional on screenshots. A render gate (step 13) must pass before the token/type commit merges. | 4, only once the render gate has run |
| Phone first-screen clarity | 3 | Hero block under-budgeted; 640 px is the realistic viewport; returning-learner long lines; hero empty until two fetches finish | Accepted. Re-budgeted against 375x635 with the real d01s1 line: CTA bottom at about y=539, worst case 576 (3.2). Returning learners get no hero line, only scene titles already in `course.json`. Hero slot has a reserved height. Tests run at 375x640 and 375x812 with explicit viewports. | 4 |
| Core Web Vitals and byte budget | 2 | Nothing measured; no CI enforcement; contradictory hero data path; budget does not sum; CLS deferred; `--p` claim unmeasured | Partly fixable on paper. Baseline Lighthouse is now step 0 and gates the visual work. A byte-budget unit test is step 7. The hero line is inlined into `course.json` at build time. Totals restated and they sum (Part 2 section 8). CLS e2e check and reserved hero height added. The `--p` performance claim is withdrawn. | 3; a 4 needs the baseline to exist, and I could not run it |
| WCAG 2.2 AA incl. reduced motion | 4 | Optional: your-turn band and marker near-invisible in light; dark s2 = Neel, s4 = Hartal; `element.animate()` not covered by CSS rule; "transform and opacity only" conflict | Kept intact, optional items applied. Band gets a `--rekha-ui` border (3.36:1 light, 3.56:1 dark on the band). Marker gets a Syahi outline in light. s2 and s4 changed in both themes. No `element.animate()` anywhere now. Thinning is done with `scaleY`; colours swap without transition. | 4 |
| Offline/audio reliability | 2 | Mechanisms not designed: Range vs Cache API, cap, eviction, variant switch, persistence, partial packs, retry; Start-with-sound needs a shared audio element; offline test optional | Accepted. Service-worker design note added (Part 2 section 9). Start-with-sound dropped from the default to "lands play-ready"; the shared-element design is specified as an owner option. Offline Playwright test is mandatory, plus a real-device airplane-mode checklist. | 3; designed, but still never exercised |
| Licence cleanliness | 4 | Optional: LICENCES.md fix scheduled after the About page; Parler terms not re-verified | Kept intact. LICENCES.md correction moves to step 2, with the owner confirming the Parler model licence and speaker terms then. | 4 |
| Maintenance simplicity | 3 | 22 modules, two stylesheets, six layers; Web Animations rekha on an unmeasured claim; three player layouts; "more" popover for one item; `light-dark()` plus fallback; `app.spec.ts` unread | Accepted. 16 modules in the flat folder (two new), one stylesheet, no layers. The existing `--p` rekha stays. Two player layouts plus one media query. Report stays a visible button. Plain token blocks, no `light-dark()`. `app.spec.ts` selectors read and listed (Part 2 section 10). | 4 |
| Fit with CLAUDE.md | 3 | Module split and SW strategy not listed as owner decisions; hero lacks the AI label; `build_web.py` misdescribed; step 18 wording wrong; d19s1 has no interim guard; issues not routed to `docs/review-notes/` | Accepted. Both are now owner decisions (Part 4, items 1-3). Hero speaker row carries the existing `<name>, AI voice` string. `build_web.py` description corrected. Docs step reworded. Validator blocks `published` on a shared voice. Vocab mismatches go to review notes in step 2. | 4 |

Smaller corrections from the reviewer's unsupported-claims list:
- "70% of findings" and "neutrals carry 90%" are removed as unsupported round numbers.
- "950 repetitions" is now stated only as the line count, not as a measured usability cost.
- The unit suite is two files, `test_review_csv.py` and `test_text.py`, 14 tests (FACT).

One point where the evidence goes further than the review:
- `scene.js:402` writes `--p` only on the `.rekha` spans of the active line, and `app.css:206` consumes it as `transform: scaleX(var(--p))` on a pseudo-element (FACT).
- So the research's "custom property on a large subtree" concern does not describe this code. That supports keeping it.

One reviewer request is already satisfied in the repo:
- `docs/review-notes/d19.md:4` already records the d19s1 voice clash and leaves it to the teacher (FACT). Only the vocab mismatches still need recording.

---

## Part 2. The revised plan

### 1. Audit findings carried forward

The 30 findings from the original plan stand; the reviewer verified the cited lines. Compact list by number, so later sections can refer to them:

| # | Finding | Severity |
|---|---|---|
| 1 | First-run CTA below the fold at 375x812 (y=798-850) | high |
| 2 | Fixed chrome covers 37.8% of a phone scene (28.2% after banner dismissal) | high |
| 3 | At 400% zoom the player and bar cover about 89%; focus can land under the player | high |
| 4 | Header overflows at 320 px with the Preview chip | medium |
| 5 | Targets under 44 px (chip, slider, vocab words, Got it, speed, breadcrumb) | medium |
| 6 | Non-text contrast fails 1.4.11 (`--line` 1.22:1 / 1.55:1; active line 1.09:1) | medium |
| 7 | Every playing line announced in English over the Hindi audio | medium |
| 8 | Vocab buttons carry an English `aria-label` under `lang=hi` | medium |
| 9 | Preview banner pushes content on every route | medium |
| 10 | No About, Privacy, Contact or Credits | medium |
| 11 | Nothing brings learners back | medium |
| 12 | Fonts are about 87% of first load; SW install re-downloads all 10 | medium |
| 13 | No fallback metric matching; late font discovery | medium |
| 14 | Offline pack downloads both variants | medium |
| 15 | Played audio never cached; Pages sends `max-age=600` | medium |
| 16 | `/data/` network-first has no timeout | medium |
| 17 | Core Web Vitals unmeasured | medium |
| 18 | d19s1: two roles share a voice | medium |
| 19 | Flat hierarchy between Hindi, Roman and English; narrow text column | low |
| 20 | Tiro used at weights 600 and 500 | low |
| 21 | Phone Hindi line-height 1.5 clears conjuncts by about 0.9 px | low |
| 22 | Text of 12.5-12.8 px | low |
| 23 | Roman has no `lang` | low |
| 24 | "Finished" overwritten by "Paused" | low |
| 25 | Cast list tab stop; unnamed radiogroups; gloss focus return; Check feedback | low |
| 26 | `a11y.spec.ts` gives false assurance | low |
| 27 | Module waterfall; `scene.js` loads on home | low |
| 28 | Flat home page; "How it works" after 20 stops | low |
| 29 | 185 vocab entries never match line text | low |
| 30 | Audio eagerly preloaded with no Save-Data guard | low |

### 2. Where I still disagree with the brief

1. **Trust is a bigger first-impression risk than visuals.** (OPINION on FACTs) All 20 lessons are `review`. `docs/LICENCES.md:15` still lists Parler as "Planned launch voices ... Not yet used" while the build profile is `launch-parler`.
2. **"Under 10 seconds" is mostly an information-architecture problem.** (INFERENCE) The delay is a below-fold CTA and a two-question form, not bytes.
3. **Defaulting gender silently is a correctness cost.** (OPINION) The question stays on the first screen.
4. **Heritage slides into pastiche.** (OPINION) I take structure from manuscripts (ruled lines, speaker marks, the shirorekha) and no ornament.
5. **Most findings are independent of the new identity.** Steps 1-11 change nothing visual and ship regardless.
6. **Roman should not be demoted in colour.** (OPINION) A tourist reads the Roman line first. Weight drops to 400; ink stays full.
7. **New in this revision: one tap to audio is not worth its cost yet.** (OPINION) It needs a shared audio element across a route change and iOS behaviour nobody has tested. Two taps and no scroll already meets the success criterion.

### 3. Visual system

#### 3.1 Palette

The palette is drawn from manuscript writing materials: lampblack (Syahi), indigo (Neel), vermilion for rubric marks (Hingul), orpiment yellow for marking (Hartal). This rationale is general knowledge with no retrieved source (UNVERIFIED). The paper is a cool blue-grey, not cream.

Changed tokens are marked with an asterisk.

| Token | Role | Light | Dark |
|---|---|---|---|
| `--kaagaz` | page | `#F4F5F9` | `#10162F` |
| `--panna` | raised surface | `#FFFFFF` | `#19214A` |
| `--panna-active` | active-line tint | `#E9ECF7` | `#222C5E` |
| `--syahi` | primary text | `#161C40` | `#EEF1FA` |
| `--syahi-2` | English line | `#434B70` | `#C3C9E0` |
| `--syahi-3` | meta text | `#5A6283` | `#A9B0CC` |
| `--rekha` | decorative rules | `#D9DEEA` | `#2C3566` |
| `--rekha-ui` | control borders, track, your-turn band edge | `#7A83A6` | `#7C86B5` |
| `--neel` | action, links | `#2B3A9E` | `#9AA8FF` |
| `--on-action` | text on Neel | `#FFFFFF` | `#10162F` |
| `--hingul` | rubric marks, recording, error | `#B32D1F` | `#FF8A73` |
| `--hartal` | learner marker fill | `#F6D97A` | `#F2BE4A` |
| `--hartal-soft` | your-turn band | `#FFF3C9` | `#3A3318` |
| `--ok` / `--warn` | status | `#1E6B3A` / `#8A4B00` | `#7ED69C` / `#F5B766` |
| `--focus` | focus ring | `#2E5BFF` | `#8EA6FF` |
| `--s1` | speaker 1 | `#0B6E6D` | `#4FC7C2` |
| `--s2` * | speaker 2 | `#1F5F99` | `#7CC4F5` |
| `--s3` | speaker 3 | `#8A3D8F` | `#E0A3E4` |
| `--s4` * | speaker 4 | `#7A4A21` | `#E3A982` |

Contrast ratios (FACT: computed this session with the WCAG 2.x formula from hex values; not sampled from a rendered page). Unchanged rows are the ones the reviewer recomputed and matched.

| Pair | Light: page / surface / active | Dark: page / surface / active |
|---|---|---|
| Syahi | 15.13 / 16.48 / 13.97 | 15.79 / 13.70 / 11.70 |
| Syahi-2 | 7.78 / 8.47 / 7.18 | 10.83 / 9.39 / 8.02 |
| Syahi-3 | 5.49 / 5.98 / 5.07 | 8.29 / 7.19 / 6.14 |
| Neel as text | 8.75 / 9.54 / 8.09 | 8.00 / 6.94 / 5.92 |
| Hingul as text | 5.82 / 6.34 / 5.38 | 7.76 / 6.73 / 5.75 |
| ok | 5.99 / 6.52 / 5.53 | 10.18 / 8.83 / 7.54 |
| warn | 6.24 / 6.80 / 5.77 | 10.06 / 8.73 / 7.45 |
| s1 | 5.56 / 6.06 / 5.14 | 8.73 / 7.57 / 6.47 |
| s2 * | 6.11 / 6.66 / 5.64 | 9.40 / 8.15 / 6.96 |
| s3 | 6.13 / 6.68 / 5.66 | 8.94 / 7.75 / 6.62 |
| s4 * | 6.81 / 7.42 / 6.29 | 8.71 / 7.56 / 6.46 |
| on-action on Neel | 9.54 | 8.00 |
| Syahi on hartal-soft | 14.84 | 11.16 |
| Syahi-2 on hartal-soft | 7.63 | 7.65 |
| Syahi-3 on hartal-soft * | 5.39 | 5.86 |
| Hingul on hartal-soft * | 5.71 | 5.48 |
| s2 / s4 on hartal-soft * | 6.00 / 6.69 | 6.64 / 6.16 |
| rekha-ui, non-text (3:1) | 3.43 / 3.73 / 3.17 | 5.04 / 4.37 / 3.73 |
| rekha-ui on hartal-soft, non-text * | 3.36 | 3.56 |
| focus ring, non-text | 4.75 / 5.18 / 4.39 | 7.68 / 6.66 / 5.69 |
| rekha (decorative, exempt) | 1.24 / 1.35 / 1.14 | 1.54 / 1.33 / 1.14 |

Learner cues, fixed:
- **Band:** `--hartal-soft` against the page is 1.02:1 in light and 1.41:1 in dark, so the fill alone is not a cue. The band gets a 2 px `--rekha-ui` border top and bottom.
- **Marker:** raw Hartal against the page is 1.27:1 in light. In light the marker has a 1.5 px Syahi outline (11.87:1 against the fill, 15.13:1 against the page). In dark, Hartal on the page is 10.39:1 and needs no outline.
- Syahi on raw Hartal in dark is 1.52:1, so Hartal is never a text background in dark.

Speaker colour separation (FACT: CIE76 colour difference computed this session; a rough metric, not a colour-vision test):

| Pair | Before | After |
|---|---|---|
| Light s2 vs Neel | 7.5 | 35.1 |
| Light s4 vs warn | 3.5 | 17.0 |
| Dark s2 vs Neel | 0 (same hex) | 29.4 |
| Dark s4 vs Hartal | 0 (same hex) | 36.5 |

- The closest remaining pairs are dark s4 vs warn (21.6) and dark s4 vs Hingul (26.2).
- Speaker identity never rests on colour: name and mark shape are always present.

Token mechanics: plain blocks, as shipped today (light, `prefers-color-scheme: dark`, `data-theme="dark"`). No `light-dark()`. `tools/check_contrast.py` parses the blocks and also fails if the two dark blocks differ.

#### 3.2 Type

Families stay: Tiro Devanagari Hindi for dialogue, Mukta for interface, Roman and English. No candidate replacement was render-tested (EVIDENCE).

Font files after step 8:

| File | Size | Used for |
|---|---|---|
| `mukta-latin-400` | 20,480 B | body, Roman, English |
| `mukta-latin-600` | 21,176 B | titles, control labels |
| `mukta-devanagari-600` | 102,628 B | every Hindi interface string |
| `tiro-devanagari-400` | 98,828 B | dialogue Hindi |
| `tiro-latin-400` | 26,948 B | digits and punctuation inside Hindi lines (kept by default) |

Weight rules:
- **Every Mukta Hindi string is weight 600.** One rule sets it on `.hi-ui[lang="hi"]`; today that selector only sets the family (`app.css:49`) and inherits 400 or 500 (`app.css:184`, `:326`).
- Mukta Devanagari 400, 500 and 700 are removed. Role labels and the brand mark move from Tiro to Mukta 600.
- Latin 500 maps to 400 for running text (Roman line, word rows) and to 600 for control labels (nav, segments, toast). Latin 700 maps to 600.
- Tiro is only ever 400, with `font-synthesis: none`.
- The Tiro Latin file is removed only if side-by-side screenshots of lines with digits, the rupee sign and punctuation are approved (step 13). The d01s1 first line contains "," and "?", so the hero uses this file.

Font-resolution test (new, step 8): through a Chromium DevTools session, call `CSS.getPlatformFontsForNode` for every `[lang=hi]` element on home, a scene, Settings and Words. Assert each reports a custom font whose family is Mukta or Tiro Devanagari Hindi. Both Playwright projects are Chromium, so this runs in both.

| Role | Phone (below 768) | 768 and up | Face / weight | Colour |
|---|---|---|---|---|
| Hero Hindi line | 26 px / 1.55 | 36 px / 1.5; 48 px from 1280 | Tiro 400 | Syahi |
| Home headline | 19 px / 1.3 | 40 px / 1.15 | Mukta 600 | Syahi |
| Dialogue Hindi | 22 px / 1.55 | 24 px / 1.6 | Tiro 400 | Syahi |
| Page title | 24 px / 1.25 (1.5 if it contains Hindi) | 30 px / 1.2 (1.5 with Hindi) | Mukta 600 | Syahi |
| Section title | 19 px / 1.3 | 21 px / 1.3 | Mukta 600 | Syahi |
| Roman line | 17 px / 1.5 (19 px in Roman-only) | 17 px / 1.5 | Mukta 400 | Syahi |
| English line | 16 px / 1.5 | 16 px / 1.5 | Mukta 400 | Syahi-2 |
| Body | 17 px / 1.55 | 17 px / 1.55 | Mukta 400 | Syahi |
| Label / meta (floor) | 14 px / 1.4 | 14 px / 1.4 | Mukta 400 or 600 | Syahi-3 |

- Any line that can hold Tiro Hindi has line-height of at least 1.5 and never `overflow: hidden`. Tiro ink is 1.25 em against a 1.0 em box (EVIDENCE).
- At 26 px / 1.55 the tallest measured ink clears the line box by about 1.7 px (INFERENCE from the audit's canvas metrics; not rendered).
- The hero phone size dropped from 30 to 26 px so the first screen fits.

#### 3.3 Spacing, shape, grid

- **Spacing scale:** 4, 8, 12, 16, 24, 32, 48, 64 px.
- **Shape:** rules instead of boxes. Lines, day rows and word rows are ruled rows. Radius 4 px on controls, 10 px on true surfaces (player, dialogs), full round only on Play buttons (player, home hero, Check). Segmented controls (learner choice, Settings) have the 4 px control radius. The practice modes are tabs under one rule, and the script choice in the scene header is underlined text.

| Viewport | Columns | Margin / gutter | Layout |
|---|---|---|---|
| Below 768 | 4 | 16 / 12 | Single column; dialogue text full width (343 px at 375) |
| 768-1279 | 8 | 24 / 16 | Single column, measure capped at 640 px; speaker names in a 120 px left gutter; the player keeps its two rows with a full-width track |
| 1280 and up | 12 | 32 / 24, max 1120 | Scene: 7 columns dialogue, 1 gap, 4 side. Home: 7 hero, 1 gap, 4 search and "How each scene works"; below them all 20 days in three columns. Player in one row |

Pictures: none on scene pages. One picture per day sits beside the scene list on the day page, from 1280 px.

### 4. Hero and first run

Concept choice is in Part 3. This section specifies the recommended concept A.

#### 4.1 Data path (resolves the contradiction)

- `build_web.py` adds one small `hero` entry to `course.json` for the first scene of the first built day: the first line's `hi`, `roman`, `en` and `f` if present, the speaker's role and voice name per variant, and the audio path per variant. Under 1 KB.
- This is a change to `build_web.py`, so it is an owner decision (Part 4, item 3).
- The text is still read from `content/lessons/d01.json` at build time, never copied into markup. If the teacher changes the line, the next build changes the hero.
- `index.html` preloads `course.json`, the Tiro Devanagari file and the first-level modules. The hero then needs one fetch after the HTML, not a chain.
- Alternative with no build change: preload `d01.json` (10,861 B) on first visits. It adds a second fetch to the largest paint, so I do not recommend it.

Correction: `build_web.py` does more than copy and stamp. It assembles `course.json` and per-lesson JSON, checks audio fingerprints, copies only used media, writes `404.html` and `_headers`, and builds the shell list with `rglob` (FACT: `build_web.py:40-106`).

#### 4.2 First-run screen, budget against 375x635

635 px approximates a 375x812 phone with browser chrome. Heights are arithmetic from the type scale and the real d01s1 line (38 Hindi, 48 Roman, 44 English characters). Not rendered.

| Block | Height | Notes |
|---|---|---|
| Header (not sticky on home) | 52 | Brand, the existing "Preview" link (44 px target, opens About), Settings icon. Course and Words move to the footer nav and home body on phones |
| Gap | 12 | |
| Title | 87 | Existing Hindi name at 26 px (39), existing English headline at 17 px on two lines (48) |
| Gap | 12 | |
| Hero line slot, reserved `min-height` | 228 | Rekha and padding 8; speaker row 44 with mark, name and the existing `<name>, AI voice` string; Hindi 2 lines (81); Roman 2 lines (51); English up to 2 lines (48) |
| Gap | 12 | |
| "I am learning as" | 68 | Existing label (20) and the two existing options in one 48 px row |
| Gap | 12 | |
| Start button | 56 | Existing "Start day 1" label with a play glyph |
| **CTA bottom** | **y = 539** | 96 px spare at 635; 61 px spare at 600 |

- Worst case: Hindi wraps to 3 lines (+37 px), giving 576. That still fits 635.
- The existing gender hint, intro paragraph, the full preview sentence, "How each scene works" and the AI-voice panel sit directly below the CTA. Wording unchanged.
- The existing full preview sentence is 95 characters, about 3 lines at 14 px. It cannot sit above the CTA without owner-approved shorter wording (Part 4, item 8).
- The script question leaves the first-run form. The scene header shows the two existing script options as text buttons; they remain in Settings.

No layout shift by construction:
- First-visit state is read from `localStorage` synchronously, so the page knows which layout to reserve before data arrives.
- The hero slot's reserved height holds whether or not `course.json` has loaded.

Returning learners:
- No hero line. They see the existing "Pick up where you left off" heading, the existing `Day N: title` line, the scene's `title_hi` and `title_en` (already in `course.json`) and the existing "Continue" button.
- This needs no lesson fetch and removes the long-line case entirely. The longest first line is d17s1 at 98 Hindi characters; 20 of 160 scene first lines exceed 60 (FACT).

Start behaviour (default):
- Home idle-prefetches `d01.json` and the default variant's first scene audio, skipped under `saveData`. If the learner picks the other variant, that file is prefetched instead.
- The Start tap lands on the scene with audio ready and Play focused. That is 2 taps and no scroll to hear Hindi, against 2 taps and 1 scroll today.
- Start-with-sound is an owner option, not the default (Part 2 section 9.6).

Tests (step 21), with `page.setViewportSize` set explicitly because the phone project is a Pixel 7 profile:
- Clean profile at 375x640 and 375x812: the Start link's bounding box is fully inside the viewport.
- Cumulative layout shift on first-run home, recorded with a buffered `layout-shift` observer under a throttled network through DevTools: at most 0.05.
- Returning profile with `last` set to d17s1: Continue is inside the viewport at 375x640.

### 5. Line and speaker presentation

A dialogue line is a ruled row, not a card.

```
▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔   rekha: fills while this line is spoken
◆ Name · role (hi)          ▶  ⚑     speaker row, 44 px: play line, report
Hindi line (Tiro 22/1.55)
Roman line (Mukta 17)
English line (Mukta 16, Syahi-2)
```

**Who is speaking**, four redundant cues:
1. Name and Hindi role label on every line.
2. A speaker colour (`--s1` to `--s4`).
3. A mark shape per cast position (circle, square, diamond, triangle), tied to cast order, not gender.
4. On the active line, a 3 px left bar in the speaker colour plus the tint (fixes finding 6).

**The learner's lines** keep the existing "You" naming, a 16 px inline indent and the outlined Hartal marker. The existing `.fem` tag stays, at 14 px.

**Voice gender and AI label:**
- Voice gender is a learning cue because Hindi verbs agree with the speaker.
- The cast strip under the scene title carries mark, name and the existing `<name>, AI voice` string. Adding a gender word is a new string (Part 4, item 8).
- The player's now-speaking line repeats mark, name and "AI voice", so the label is on screen whenever audio plays.
- The home hero speaker row carries the same existing string.
- Per-line rows do not repeat "AI voice" across the 950 lines (OPINION). If the owner reads the rule as "on every line", it is added as 14 px meta text (Part 4, item 7).
- Footer and About state it once more.

**Tools and width:**
- Play-this-line and Report both stay visible 44 px buttons in the speaker row. No "more" menu, no new string, and the existing e2e locators for both keep working.
- Removing the avatar gutter and tool column widens the text column from about 215 px to 343 px at 375 px. Whether a 3-line Hindi line becomes 2 is INFERENCE until the render gate.

**Other rules:**
- `overflow-wrap: anywhere` on line text as a guard. The longest unbreakable token today is 14 characters (EVIDENCE).
- Vocab words stay tappable with a dotted underline and a 44 px hit area by pseudo-element.
- Heard lines keep a thin rekha in Syahi-3. Unheard lines have a `--rekha` rule.

### 6. Player, Speak and Check

#### 6.1 Player

Two layouts and one media query, all on the same DOM:

| Viewport | Layout | Height |
|---|---|---|
| Phone | Row 1 (44 px): now-speaking text (14 px, one line) above a 4 px track; the row is the slider hit area. Row 2 (56 px): previous, Play (56 px), next, replay line, speed | 100 px + safe area |
| 768 and up | One row, as today, with the keyboard hint at 1280 | about 72 px |
| Viewport height below 480 px (covers 400% zoom) | Same phone layout with `position: static`, in the page flow under the scene title. No duplicate controls | not fixed |

- Persistent phone chrome is 100 of 635 px (15.7%) or 100 of 812 (12.3%), against 28.2-37.8% of 812 today. Arithmetic.
- `html` gets `scroll-padding-top` and `scroll-padding-bottom` from the real header and player heights.
- The unfilled track uses `--rekha-ui`; segments show line boundaries.

| Player state | Presentation |
|---|---|
| Loading | Play disabled with the existing loading text; no spinner |
| Ready | Play enabled; now-speaking shows the first speaker |
| Playing | Pause icon and label; rekha filling on the active line |
| Paused | Existing "Paused" label; rekha frozen |
| Finished | Existing "Finished" label (finding 24); replay and next-scene actions |
| Audio error / blocked | Existing inline `role="alert"`; the "tap play" message stays inline until Play is pressed |
| Offline, variant not saved | Inline alert with an action to switch back; needs a new string (Part 4, item 8) |

#### 6.2 Speak mode

Designed from the audit's description and the e2e names (`Your turn` group, `Record myself`, `Stop recording`, `Play mine, then the model`, `Show the words`). I still have not read the Speak code path line by line (UNVERIFIED).

| State | Presentation | Announcement (`role="status"`) |
|---|---|---|
| Other speaker's line | Normal active line | None while audio plays |
| Your turn | Line on the bordered hartal-soft band; English shown, Hindi and Roman hidden until revealed; 56 px record button | Existing your-turn message |
| Recording | Hingul dot plus elapsed time as text; 56 px stop button | Existing state change |
| Recorded | Existing actions, 44 px each | Existing |
| Mic denied / unsupported | Inline message from `micErrorMessage`; reveal-and-continue remains | `role="alert"` |

The existing on-device statement is shown beside the record button the first time, not only in Settings.

#### 6.3 Check mode

| State | Presentation |
|---|---|
| Question | Prompt and options as ruled rows, 48 px minimum, `--rekha-ui` border |
| Selected | 2 px Neel border and a filled radio mark |
| Correct | `--ok` border, check icon, text feedback |
| Incorrect | Hingul border, cross icon, text feedback with the correct line; no shake |
| After answer | Feedback linked to Next with `aria-describedby`; focus moves after the status text is set |
| Result | Score as text, retry and next scene |

Per-line audio announcements stay off in Check (existing behaviour).

### 7. Motion budget

**One signature moment: the rekha passes the turn.** When audio crosses a cue boundary, three things happen as one 240 ms sequence:
1. The finished line's rekha completes and thins to a third of its height (`scaleY`, origin at the top).
2. The next line's left bar grows top to bottom (`scaleY`) and its tint layer fades in (`opacity` on a pseudo-element), 60 ms later.
3. The next line's rekha starts filling left to right in that speaker's colour at the speed of the audio. The player's now-speaking name swaps in the same frame.

Implementation, simplified from the original:
- The fill keeps today's mechanism: the existing animation-frame loop writes `--p` on the active line's `.rekha` spans (`scene.js:402`).
- The handoff is CSS transitions keyed on the existing `data-active` and `data-heard` attributes, with staggered `transition-delay`.
- No `element.animate()` anywhere. The Web Animations version is dropped; it would return only if a profile on a mid-range phone shows the current loop dropping frames.
- Only `transform` and `opacity` transition. Colour changes swap with no transition.

| Motion | Spec | Reduced-motion path |
|---|---|---|
| **Rekha handoff (signature)** | 240 ms staggered sequence; fill tied to audio | No transitions. The active line shows a full-width static rekha, bar and tint at once. The loop skips the `--p` write. The player timeline still shows position |
| Route change | Existing same-document view transition, cross-fade, 150 ms | Skipped (existing `util.js:102-108`) |
| Dialog open | `@starting-style`, opacity plus 8 px rise, 160 ms | Appears at once |
| Toast | Opacity, 120 ms | Instant |
| Control hover / press | Colour change, 100 ms; no scale | Instant |
| Scroll active line into view | `behavior: smooth` | `auto` (existing `scene.js:386,526`) |
| Recording dot | Existing 1 s opacity pulse | Static dot; elapsed-time text carries the state |

How reduced motion is enforced:
- All new motion is written inside `prefers-reduced-motion: no-preference`, so it is opt-in.
- The existing blanket rule (`app.css:368-369`) stays as a backstop.
- The scene controller reads `matchMedia('(prefers-reduced-motion: reduce)')` and listens for `change`, so a learner who flips the setting mid-scene gets the static path.
- e2e with `reducedMotion: 'reduce'` during playback asserts `document.getAnimations()` is empty. That call covers CSS transitions, CSS animations and script-created animations.

Excluded: entrance fade-ups, scroll-driven animation, parallax, springs, hero animation, WebGL or canvas, cross-document view transitions, `interpolate-size`.

### 8. Byte budget

"Now" figures are EVIDENCE from the audit. Budgets are targets until step 0 and step 7 exist.

| Item | Now | Budget | How |
|---|---|---|---|
| HTML + CSS + JS + `course.json` on home, gzipped | about 45 KB | 50 KB or less | Lazy scene code offsets new code; hero entry adds under 1 KB |
| JS evaluated on home (raw) | 83 KB | 50 KB or less | `scene.js`, its two new modules, check, record and report load on scene routes |
| Fonts fetched on home | 312,900 B (7 files) | 270,060 B (5 files) | 243,112 B if Tiro Latin removal passes its screenshot gate |
| **First load, home** | about 360 KB | **325 KB or less** | Sum of the two rows above |
| Service-worker install extra | about 800 KB | **90 KB or less** | Non-font shell is 174,250 B raw today, about 80 KB on the wire (INFERENCE). Fonts are read with the default HTTP cache mode, so no second download is expected |
| First-run prefetch | 0 | **62 KB or less** | `d01.json` (about 4 KB gzipped) plus one variant's first scene (56,939 B). 120 KB if the learner switches variant after the prefetch |
| **First visit total** | about 1.15 MB | **480 KB or less** (540 KB with a variant switch) | 325 + 90 + 62 = 477 |
| Lesson JSON | 11-42 KB raw | 45 KB cap | Unchanged |
| Scene audio | 53-104 KB | 110 KB cap | Content pipeline untouched |
| Offline day pack | 0.96-4.63 MB, median about 1.9 MB | about half | Learner's variant only |
| Motion / UI libraries | 0 | 0 | |

- The first-load gain is modest, about 10%. The large first-visit gain comes from the service worker no longer re-downloading fonts.
- A bigger first-load cut needs font subsetting, which is an owner decision.

Enforcement:
- **Step 0, baseline.** Before step 1, the owner runs Lighthouse mobile three times on the deployed preview and records the medians (LCP, CLS, TBT, total bytes) in `docs/perf/baseline.md`. I could not run it: Lighthouse is not installed, local port binding is blocked in the sandbox, and sending the preview URL to an outside measurement service is not mine to decide.
- **Step 7, byte-budget test.** `tools/check_budget.py` sums built file sizes in `dist/` (gzip for text, raw for fonts and audio) against a committed budget file. A unit test calls it and skips when `dist/` is absent; CI runs it after the build. It starts with today's numbers as ceilings and each later step lowers them.
- **Gate before merge of the visual work.** Lighthouse mobile on the preview again, compared with the baseline. Suggested pass marks (OPINION until the baseline exists): LCP 2.5 s or less, CLS 0.05 or less, TBT 200 ms or less on the Slow 4G preset, and no metric worse than baseline.
- If LCP misses the gate, the first fallback is to put the existing home title in the static shell so it paints before any script.

### 9. Service-worker and audio design note

All of this is an architecture change under the repo's "do not change without asking" section, so it needs owner approval (Part 4, item 2).

#### 9.1 Shell and fonts
- Install keeps `cache: 'reload'` for HTML, CSS, JS and JSON, so a version is always consistent.
- Font files are precached with the default cache mode. They were fetched by the page seconds earlier, so the browser cache should answer. Whether Chrome reuses that entry for a worker fetch is UNVERIFIED and is checked in step 8 with the network panel.
- Font files are not content-hashed, so a changed font must get a new file name.

#### 9.2 Lesson data (`/data/`)
- Network first, raced against a 3 s timer.
- On timeout with a cached copy: return the cache and let the network request finish in the background to refresh it.
- On timeout with no cached copy: keep waiting for the network.
- One retry after 400 ms on a 5xx response or a network error, then the cache, then the existing error path. This covers the transient 503 the audit saw.

#### 9.3 Played audio (new cache `bch-audio`)
- The Cache API cannot store partial (206) responses, and media elements send Range requests.
- On a cache miss the worker fetches the whole file with a fresh request that has no Range header, stores the 200 response, then answers the page through the existing code that builds a 206 from a full cached file (`sw.js` `media()`).
- That gives one download and one code path. The cost is that playback cannot begin until the whole file has arrived. At the 110 KB cap on 1.6 Mbps that is about 0.6 s (INFERENCE).
- If the full fetch fails, retry once, then pass the original request through to the network unchanged.
- Cap: 12 MB, first-in first-out. The trim runs on worker activation and after every 20 writes, reading sizes from stored `Content-Length`. Numbers are a proposal.
- `bch-audio` is not versioned, like `bch-packs`. Audio file names carry a content hash, so entries never go stale; old ones age out through the cap.
- The home prefetch goes through the same path, so the Start tap finds the file cached.

- **Correction, as built (Dec 2026).** Scene files reach 1.16 MB, not 110 KB, so playback does not wait for the whole file. On a miss the worker makes one full request and hands the page the bytes as they arrive, as a 206; the same bytes fill `bch-audio` when complete. A seek more than 128 KB past what has arrived asks the network for that part only. A broken download resumes with a Range request. Under Save-Data the worker reads only as fast as the page asks. The cap is checked after every write. The scene's audio element has `crossOrigin="anonymous"`, because Chromium refuses to mix network and worker-built parts of one file without it. An audio download that is silent for 10 s is dropped and continued on a new connection. Saving a pack fetches the lesson JSON fresh, saves and removals run one at a time across tabs, and a removal keeps files another saved pack lists. Proof: `tests/e2e/offline.spec.ts` with `tests/e2e/slow-server.ts` (Slow 4G speed).

#### 9.4 Offline day packs (`bch-packs`)
- A pack contains the day's lesson JSON, vocab clips and the scene audio for one variant.
- Each saved pack has a small record stored in the same cache: day, variant, build version, file count, bytes, and a `complete` flag written last.
- The "saved" indicator reads that record for the current variant. A day saved as "man" does not show as saved after switching to "woman".
- **Partial downloads:** no `complete` flag means not saved. Saving again checks each file and fetches only the missing ones. Files already in `bch-audio` are copied, not re-downloaded.
- **Variant change online:** saved days show as not saved for the new variant, with the existing "Save for offline" action. The old variant's pack is kept.
- **Variant change offline:** the setting changes, but opening a scene whose variant is not saved shows an inline alert with an action to switch back. That needs one new string.
- **Remove** deletes the day's packs for both variants.
- **Storage:** the first save calls `navigator.storage.persist()` inside the tap, and compares `navigator.storage.estimate()` with the pack size before downloading. Browsers may refuse persistence; the result is shown only if the owner supplies wording.
- Pack size is shown before download.

#### 9.5 Save-Data
- Under `navigator.connection.saveData`: no home prefetch, and `preload="metadata"` for the open scene.
- Played audio is still cached, since that saves data on replay.
- `saveData` exists only in Chromium browsers (EVIDENCE), so this is best effort.

#### 9.6 Start-with-sound (owner option, not in the default order)
If the owner wants one tap to audio, the design is:
- `player.js` exports one shared audio element; `ScenePlayer` uses it instead of creating its own in the constructor (`player.js:7`).
- The Start tap handler sets the source from the `hero` entry and calls `play()` synchronously inside the tap, then navigates.
- The scene controller adopts the element already playing and attaches cues when `d01.json` arrives (it is prefetched).
- If `play()` rejects, the scene opens play-ready with the existing inline message.
- The Playwright config launches Chromium with `--autoplay-policy=no-user-gesture-required` (FACT), so the suite cannot prove gesture behaviour. A real iPhone and a real Android check are required before this ships.

#### 9.7 Tests (mandatory in steps 9-11)
- Offline pack: save d01, `context.setOffline(true)`, reload, open d01s1, press Play, assert the first line becomes active and `currentTime` advances.
- Played-audio cache: play d02s1 online, go offline, replay works.
- Variant offline: with a "man" pack saved, switch to "woman" offline and assert the defined alert.
- Timeout: delay `/data/` through request routing beyond 3 s with a cached copy present; the page renders from cache.
- Partial pack: abort a save mid-way, assert "not saved", save again, assert only the missing files are requested.
- Real device, owner checklist: save a day, enable airplane mode, cold-start the installed or bookmarked site, play a scene, switch variant.

### 10. Component and file structure

No framework, no bundler, one stylesheet.

```
web/src/
  index.html             shell, footer added; preloads for course.json, Tiro, first-level modules
  css/app.css            one file, sections by comment, no cascade layers
  fonts/                 5 woff2 + 2 OFL texts (from 10 + 2)
  js/
    app.js               boot, routing, settings; lazy import() of scene.js
    data.js state.js route.js util.js offline.js gloss.js review.js report.js record.js check.js player.js
    views.js             home (hero, first run, course route), shared page states
    pages.js             NEW: day, words and about pages, imported on those routes only
    icons.js             NEW: the one icon set
    scene.js             controller: mode, lifecycle, Speak and Check wiring
    scene-lines.js       NEW: line row, speaker row, cast strip, vocab links
    scene-player-ui.js   NEW: player bar markup and state labels
  sw.js
```

- 14 modules become 18, in the same flat folder. The split of the scene page is limited to two parts of `scene.js` (32,625 B) that have a clear second owner.
- The split and the lazy import are an owner decision because the repo's architecture section names `scene.js` and `player.js` (Part 4, item 1).
- Native elements only: `<dialog>`, `details[name]` for day groups, `inert`. No `popover` is needed now.
- New dev tools: `tools/check_contrast.py`, `tools/check_budget.py`, each with a unit test.
- `docs/LICENCES.md`: no new third-party asset. The stale voice rows are corrected in step 2.

**e2e selector inventory** (FACT: extracted from `tests/e2e/app.spec.ts` this session):

| Locator | Uses | Affected by | Plan |
|---|---|---|---|
| `.play`, `.speed`, `.player`, `.player .nt` | 10, 3, 1, 2 | Compact player (17) | Keep class names |
| `.ln`, `.ln[data-active="true"]`, `.lines .ln`, `.ln .t-hi`, `.ln .t-ro`, `.t-en`, `.ln .fem`, `.ln button.w`, `.ln.found`, `.ln:has(.turn)` | about 20 | Line rows (16) | Keep class names and the `data-active` attribute |
| Buttons "Play line 2", "Report a problem with line 1" | 1, 1 | Line rows (16) | Both stay visible buttons with the same names |
| `.quiz`, `.opt`, `.done-card`, "Your turn" group, record buttons | about 10 | Speak and Check styling (19) | Keep |
| `#preview-banner` | 2 | Status and About (15) | Tests rewritten in that commit |
| Region "Before you start", button "Roman letters only", link "Start day 1" | 1, 1, 1 | Home hero (21) | Region and link names kept; the script-choice test moves to the scene header control |
| `.route .stop`, `.scene-card` | 2, 3 | Course route (22) | Keep class names |
| Settings radios, dialog names, `#gloss`, `.word`, searchbox | about 12 | None | Untouched |

Rule for the visual steps: restyle, do not rename. Expected test churn is confined to steps 15 and 21 (INFERENCE from the inventory; I read locators, not every assertion).

### 11. Migration order

Each step is one small commit. After each, the site is shippable and `validate_content` (0 errors), the unit tests and Playwright are green. Where behaviour changes, the test is written first in the same commit.

| # | Commit | Findings | Test added or changed |
|---|---|---|---|
| 0 | Owner: baseline Lighthouse mobile, medians recorded in `docs/perf/baseline.md` | 17 | — |
| 1 | `tools/check_contrast.py` + unit test on current tokens | 6 | Unit test; also asserts the two dark blocks match |
| 2 | Docs and guard: correct the Parler rows in `LICENCES.md` (owner confirms model licence and speaker terms); add the 185 vocab mismatches to `docs/review-notes/`; validator makes a shared voice an error for `published` lessons | 18, 29 | Unit test for the validator rule |
| 3 | Axe coverage: dark theme, post-play, Speak, Check, dialogs; log moderate | 26 | `a11y.spec.ts` |
| 4 | Targets to 44 px; `scroll-padding`; header fits 320 px | 3, 4, 5 | Target-size and 320 px no-horizontal-scroll e2e |
| 5 | Small a11y bugs: Finished label, gloss focus return, cast `tabindex`, radiogroup names, Check feedback link, vocab `aria-label` | 8, 24, 25 | e2e per fix |
| 6 | Per-line announcements only on pause, step and replay | 7 | e2e on `#status` |
| 7 | `tools/check_budget.py` + unit test, ceilings set to today's sizes | 17 | Unit test; CI step after build |
| 8 | Fonts: 5 files, Hindi UI at 600, no Tiro synthesis, labels to Mukta, preloads; SW stops reloading fonts | 12, 20 | Font-resolution e2e; budget ceilings lowered |
| 9 | SW: `/data/` timeout and one retry | 16 | Offline-pack e2e (existing behaviour) written first; timeout e2e |
| 10 | SW: played-audio cache with cap; `saveData` guard | 15, 30 | Played-audio offline e2e |
| 11 | Packs per variant, resume, persistence request, size shown | 14 | Variant-offline and partial-pack e2e |
| 12 | Pure move: split `scene.js`; lazy import; `modulepreload`; preload `course.json` | 27 | Existing suite unchanged |
| 13 | Render gate, no product change: screenshot script for d17s1, the 14-character token line in d09s1, a tall-conjunct line, and digit / rupee / punctuation lines with and without Tiro Latin, at 375 px in both themes | 19, 21 | Screenshots attached to the PR; must be approved before step 14 merges |
| 14 | New tokens, `--rekha-ui` borders, type scale, 14 px floor, line-height 1.55 | 6, 19, 21, 22 | Contrast test covers 3:1 pairs; e2e Hindi box height at least 1.5 times font size |
| 15 | Preview link in the header, footer, About route with existing strings only | 9, 10 | e2e route, axe; `#preview-banner` tests rewritten |
| 16 | Line rows, speaker row, cast strip, left bar, your-turn band | 2, 19 | e2e: first line fully visible at 375x640; d17s1 has no horizontal overflow |
| 17 | Compact player; static player below 480 px height | 2, 3 | e2e: fixed chrome 20% or less at 375x640; 320x256 test |
| 18 | Rekha handoff in CSS plus the reduced-motion path | signature | e2e with reduced motion: `getAnimations()` empty |
| 19 | Speak and Check state styling | section 6 | Axe in both modes |
| 20 | `build_web.py` writes the `hero` entry into `course.json` | 1 | Unit test on the built `course.json` |
| 21 | Home hero and first run, reserved slot, prefetch, play-ready landing | 1 | CTA-in-viewport at 375x640 and 375x812; CLS at most 0.05; returning-profile test |
| 22 | Course route as a hanging list with collapsible groups | 28 | e2e |
| 23 | Fallback metric faces, after measuring layout shift | 13 | Measurement recorded in the PR |
| 24 | Docs: update the file list in the repo `CLAUDE.md` (only after the split is approved) and `docs/PLAN.md` | — | — |
| option | Start-with-sound; Tiro Latin removal; font subsetting; `hi-Latn`; d19s1 fix; vocab `forms`; retention | 11, 18, 23, 29 | After owner decisions |

- Steps 1-6 need no owner decision and match what the reviewer was ready to approve.
- Steps 8-12 and 20 touch architecture and wait for Part 4, items 1-3.
- Steps 14-22 wait for step 0 and step 13.
- The stale copy under `~/Downloads/Projects/bolchaal-hindi` should be retired by the owner. Nothing in this plan edits or deletes it.
- Branching: `feature/{ticket}-redesign-*` off an integration branch. The repo has only `main` and `voices-parler`, so the base is an owner call.

---

## Part 3. Three hero concepts

| | A. The first line is the hero | B. The shirorekha route | C. The pothi folio |
|---|---|---|---|
| Idea | The first line of Day 1 Scene 1, set large with its speaker mark, the AI-voice label, Roman and English, hanging from its rekha. Start opens it play-ready. | The wordmark बोलचाल hangs from a full-width headline bar that continues down the page as the 20-day route. | A landscape manuscript-leaf panel with rubricated marks and double dandas; days as folios. |
| Drawn from | Spoken conversation: the product shows itself | Devanagari structure | The manuscript object |
| Shows who is speaking before any tap | Yes | No | No |
| Phone fit at 375x635 | CTA bottom at about 539, worst case 576 (arithmetic) | Shorter; CTA higher | Landscape panel is awkward at 375 px |
| First-paint dependency | `course.json` (preloaded) and the Tiro font | Fonts only | Fonts only, plus any decorative asset |
| Cost | A small `build_web.py` change; depends on a line still in `review` | None structural | Likely decorative labels (new copy) and new assets to license |
| Main risk | Advertises one unreviewed line; a teacher edit changes the hero | Brand over utility; nothing about voices | Pastiche; pulls toward cream paper and ornament |

**Recommendation: A, with B's device reused below the fold.** (OPINION) The course route becomes one vertical rule with day rows hanging from it. A is the only concept that shows "which voice is speaking" before the learner does anything. Reject C.

Strongest counterargument to A:
- B has the simplest and fastest first paint: no data dependency, no build change, no reserved slot.
- If the step 0 baseline shows the largest paint is already slow on Slow 4G, B with a prominent Start button would hit the 10-second goal with less risk.
- A's advantage is comprehension, not speed, and nobody has tested that with a learner.

What would change my mind: a baseline LCP above about 3 s on the preview, or the owner declining the `build_web.py` change.

---

## Part 4. Decisions the owner still owes

Architecture changes (the repo says "do not change without asking"):
1. **Module split and lazy loading.** Split `scene.js` into three files and lazy-import it (step 12). Without it, home keeps evaluating 83 KB of script.
2. **Service-worker strategy.** The design note in Part 2 section 9: data timeout, played-audio cache with a 12 MB cap, per-variant packs, persistence request, fonts not reloaded at install.
3. **`build_web.py` hero entry** in `course.json` (step 20), or the preload alternative, or no hero line (concept B).

Product and content:
4. **Hero concept.** A (recommended), B or C.
5. **Start behaviour.** Lands play-ready (recommended, default) or Start-with-sound, which adds the shared audio element and needs real iPhone and Android checks.
6. **Gender question.** Keep the existing default of "man" with the question visible on the first screen (recommended), or force a choice before Start.
7. **AI label placement.** Hero, cast strip, player, footer and About (recommended), or also on every line.
8. **New interface strings**, none written here:
   - the voice-gender word in cast labels;
   - a one-line preview status short enough to sit above the CTA;
   - About page text (who made it, teacher and reviewers, permissions, error reporting);
   - the offline "this day is saved for the other variant" message;
   - any storage-persistence message.
9. **Retention.** Options, cheapest first, none designed or worded here:
   - (a) a "today" line on Continue with scene count and minutes;
   - (b) an Add to Home Screen hint after the first finished scene;
   - (c) a home row to review words marked still-learning;
   - (d) a local-only streak;
   - (e) reminders or accounts, which need Supabase and push permission.
   
   I recommend (a)-(c) only. Streaks reward attendance over comprehension, and a tourist's use is a short burst before a trip (OPINION).
10. **Fonts.** Approve or reject Tiro Latin removal after the step 13 screenshots. Separately, font subsetting: a one-off dev-time `pyftsubset` run with committed output plus a validator check that content stays inside the subset.
11. **Parler licence row.** Confirm the model licence and speaker terms when `LICENCES.md` changes to "ships" (step 2). Public launch remains gated on the Kendriya Hindi Sansthan permission.
12. **d19s1 shared voice.** Teacher decides: split the scene or reassign the family line (already recorded in `docs/review-notes/d19.md`).
13. **Roman `lang="hi-Latn"`.** Approve after a VoiceOver and TalkBack check.
14. **Hosting.** GitHub Pages cannot send long cache headers; Cloudflare can, and `build_web.py` already writes `_headers`. Which is the launch host?
15. **Base branch** for the redesign, and when `voices-parler` merges.
16. **Day grouping.** Groups by number range need no copy; themed groups need names from the owner and teacher.
17. **Performance pass marks**, once the baseline exists.

---

## Part 5. Open risks and UNVERIFIED items

### Risks

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| Redesign ships on unreviewed, not-yet-permitted content | High / high | Preview link and About land before the hero; `LICENCES.md` corrected in step 2; launch gated on permission |
| Baseline never gets run, so the gate is empty | Medium / high | Step 0 blocks steps 14-22; the byte-budget test still runs in CI without it |
| Hero block taller than budgeted on a real phone | Medium / medium | Reserved slot plus 96 px spare; test at 375x640; fallback is hero Hindi at dialogue size |
| Full-file audio fetch delays first play on slow links | Medium / medium | 110 KB cap; home prefetch; measure in step 10; fallback is pass-through plus a background cache fill |
| Worker font fetch misses the browser cache and re-downloads 270 KB | Medium / low | Check in step 8; fallback is caching fonts at first controlled fetch |
| Per-variant packs confuse learners who switch variant | Medium / medium | Per-variant saved indicator; old pack kept; offline alert with a switch-back action |
| Storage evicted despite the persistence request | Low / high for a traveller | `complete` record detects it and shows "not saved"; airplane-mode checklist |
| All-600 Hindi interface text looks heavy beside 400 Latin | Medium / low | Step 13 screenshots; fallback is keeping `mukta-devanagari-400` (+99 KB) |
| New s2 and s4 are too close for some colour-vision deficiencies | Medium / low | Shape and name carry identity; simulate before step 14 merges |
| Hingul red read as "error" on rubric marks | Medium / low | Hingul on controls only for record and error; marks are small and paired with text |
| Compact player's slider row is harder to scrub | Medium / medium | 44 px hit row; previous and next line remain the primary seek |
| Selector churn in the 25 e2e tests | Medium / low | Restyle, do not rename; churn confined to steps 15 and 21 |
| d19s1 stays indistinguishable until the teacher decides | Certain / medium | Validator blocks `published`; noted in review notes |
| `course.json` hero entry goes stale against the lesson | Low / medium | Generated in the same build as the lesson JSON; unit test compares them |

### UNVERIFIED

- **Performance:** LCP, INP, TBT, CLS, any throttled or cold timing, real time to audible start. No baseline exists. Every figure in Part 2 section 8 is a budget.
- **Layout:** every height and width in sections 4-6 (539 px CTA bottom, 228 px hero slot, 100 px player, 343 px text column, line counts) is arithmetic. I could not measure text widths; no font-measuring library is available here.
- **Rendering:** no screenshot of any proposed state. Conjunct clearance at 26 px, Hindi interface text at weight 600, and the Tiro Latin question are all unseen.
- **Colours:** contrast is computed from hex values, not sampled. Colours were not viewed on a screen. The colour-difference figures are CIE76, a rough guide. Colour-vision deficiency is untested.
- **Fonts:** that weight-400 Hindi would fall back to a system font is the reviewer's inference and mine from `unicode-range` matching; neither of us rendered it. Fallback `size-adjust` values are unmeasured.
- **Service worker:** the whole design note is unexercised. Specifically unknown: whether a worker fetch reuses the page's cached fonts; how each browser answers `storage.persist()`; iOS Safari handling of worker-built 206 responses; real eviction behaviour.
- **Offline:** the airplane-mode flow has never been run by anyone.
- **Start-with-sound:** iOS and Android gesture behaviour. The test suite disables the autoplay policy, so it cannot show this.
- **Devices and assistive tech:** no real phone, mobile browser chrome, Samsung Internet, old WebView or screen reader was used. "Announced" means text entered `#status`.
- **Speak and Check code paths:** designed from the audit and e2e names, not read in full.
- **e2e coupling:** I read the locators in `app.spec.ts`, not every assertion or timing dependency. I ran no test.
- **Dark mode by OS preference:** only `data-theme="dark"` was exercised in the audit.
- **Web platform support dates** come from the Phase 2 report via aggregators, not primary release notes. This plan now depends on fewer of them: `@starting-style`, `details[name]`, same-document view transitions.
- **Manuscript colour rationale:** general knowledge, no source retrieved.
- **Licences and permissions:** I verified none. `docs/LICENCES.md:15` conflicts with the build profile.
- **Live vs branch:** the audit found the shell byte-identical to `voices-parler`, but nobody diffed every file.

Questions for the owner, the two that unblock the most:
1. Do you approve the three architecture changes (module split, service-worker design, `build_web.py` hero entry)?
2. Can you run the step 0 Lighthouse baseline on the preview, so the visual steps have a gate?