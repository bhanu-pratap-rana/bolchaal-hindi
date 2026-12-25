# Placeholders

UI text that is not final. Rule (redesign work): UI strings come from existing strings, or are added here as `[placeholder]` with the file and a reason, so the owner and the Hindi reviewers can replace them. Hindi, Roman and English lesson wording is never a placeholder and is never edited by the redesign.

| Placeholder | Where | Why | Owner action |
| --- | --- | --- | --- |
| `[placeholder]` Settings legend "Pictures" | `web/src/index.html` (Settings, `fieldset.toggles`) | Slice 2: group label for the hide-pictures switch. No existing string fits. | Owner and Hindi reviewers to confirm or replace (a Hindi label may be wanted). |
| `[placeholder]` Settings switch "Hide pictures" | `web/src/index.html`, `web/src/js/app.js` (`hidePictures`) | Slice 2: switch that hides the decorative scene backdrops (also off under Save-Data). | Same. |

## Slice 3 (compact player, plan step 17 and 6.1)

No new UI strings. The player reuses existing strings only: "Loading the conversation…", "Press play to start", "Audio didn't load", "Paused", "Finished", "Play again, or try Speak or Check", "Your turn", "Say it in Hindi: “…”", "Your line: “…”", "Line N of M", the role name and the existing "<voice>, AI voice" label, and the keyboard hint.

One announcement is composed from existing pieces, listed here so the owner can reword it:

| Composed text | Where | Pieces | Owner action |
| --- | --- | --- | --- |
| "Paused. <role>: <English line>" (or "Paused. Line N of M: <role>" while the line is still hidden) | `web/src/js/scene.js` (`announceLine`, `role="status"`) | the existing "Paused" label plus the existing per-line announcement | Confirm or reword. Per-line announcements now happen only on pause, step and replay (finding 7). |

Removed: the player label "Now speaking". The now-line shows the speaker, the voice and the state instead.

## Slice 4 (the rekha passes the turn, plan step 18 and section 7)

No new UI strings and no new announcements. The handoff is visual only (CSS transitions on `data-active` / `data-heard`); the player's now-speaking line reuses the Slice 3 strings.

## Slice 5 (home hero and first run, plan steps 20-21, section 4)

No new UI strings and no `[placeholder]`. The hero line itself is lesson text, read from `content/lessons/<first day>.json` at build time into `course.json` (`hero`), never copied into markup. Existing strings were moved or reused as follows, so the owner can check each placement:

| Existing string | Was | Now | Owner action |
| --- | --- | --- | --- |
| "Before you start" | visible heading of the first-run form | visually hidden heading that still names the region (the plan's first-screen budget has no row for it) | Confirm, or approve a visible label. |
| "I am learning as", "A man", "A woman" | first-run form | first-run row above "Start day 1", unchanged | None. |
| "Show the Hindi as" | first-run form question | visible label of the script choice in the scene header | Confirm. |
| "Hindi + Roman", "Roman only" | Settings options | the scene header's two script options (Settings keeps all three). The first-run form's longer "Hindi script + Roman" / "Roman letters only" no longer appear: they do not fit a 375 px header row | Confirm the shorter pair. |
| "Hindi verbs change with the speaker, so your lines change too." + "You can change these any time in Settings." | two hint lines in the form | one paragraph directly under "Start day 1" | None. |
| "Preview. Lessons drafted with AI help, …" | top banner on every route | on home: directly under "Start day 1" (the banner opens there only from the header "Preview" control); other routes unchanged | Confirm. |
| "<voice>, AI voice", "You (<role>)", "woman's form" | scene cast strip and line rows | also in the home hero's speaker row | None. |

## Slice 6 (course route, polish, plan step 22 and 3.3)

No new lesson text and no Hindi. Strings composed from existing pieces, for the owner to confirm or reword:

| Composed text | Where | Pieces | Owner action |
| --- | --- | --- | --- |
| `[placeholder]` "Days 1\u20135", "Days 6\u201310", "Days 11\u201315", "Days 16\u201320" (range headings of the course route groups) | `web/src/js/views.js` (`details.grp > summary`) | the existing word "Day"/"Days" and the day numbers; no theme or title, so no copy about content | Confirm, or give themed group names (a Hindi pair may be wanted). |
| "N of M heard" in a group heading | `web/src/js/views.js` | the existing per-day "N of M heard" pattern, summed over the group | None. |
| "1 scene" (was "1 scenes") in a route row | `web/src/js/views.js` | existing string, singular fixed | None. |

Layout changes with no text: the scene side column, glossary chips, Check card, end card and empty or error state are now ruled sections instead of boxes; empty Words results hide the empty "Words" heading.

## Offline packs per learner variant (plan steps 9-11, section 9)

No Hindi and no lesson text. "Save for offline", "Update offline copy", "Remove offline copy", "Saved on this device.", "Saving… N%", the save error and the Settings storage text are unchanged.

| Placeholder | Where | Why | Owner action |
| --- | --- | --- | --- |
| `[placeholder]` "About N.N MB" beside "Save for offline" | `web/src/js/offline.js` (`saveControl`) | Plan 9.4: the size is shown before the download. | Confirm or reword. |
| `[placeholder]` "Not enough space on this device to save this day." | `web/src/js/offline.js` (`saveControl`) | The day is larger than the space the browser reports as free. | Confirm or reword. |
| `[placeholder]` "You're offline, and this day is saved for a man learner, not a woman learner." (and the reverse) | `web/src/js/scene.js` (`showError`) | Plan 9.4: offline, the scene is not saved for the chosen variant. | Confirm or reword. |
| `[placeholder]` "Switch to a man learner" / "Switch to a woman learner" | `web/src/js/scene.js` (`showError`) | The button in that alert; it changes the "I am learning as" setting. | Confirm or reword. |

The browser's answer to the persistent-storage request is not shown: the plan leaves that wording to the owner.
