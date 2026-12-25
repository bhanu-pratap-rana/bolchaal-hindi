# Placeholders

The newest list is "City redesign" at the end. Tables of earlier slices describe the design before it; where they differ, the last section is right.

UI text that is not final. Rule (redesign work): UI strings come from existing strings, or are added here as `[placeholder]` with the file and a reason, so the owner and the Hindi reviewers can replace them. Hindi, Roman and English lesson wording is never a placeholder and is never edited by the redesign.

| Placeholder | Where | Why | Owner action |
| --- | --- | --- | --- |
| `[placeholder]` Settings legend "Pictures" | `web/src/index.html` (Settings, `fieldset.toggles`) | Slice 2: group label for the hide-pictures switch. No existing string fits. | Owner and Hindi reviewers to confirm or replace (a Hindi label may be wanted). |
| `[placeholder]` Settings switch "Hide pictures" | `web/src/index.html`, `web/src/js/app.js` (`hidePictures`) | Slice 2: switch that hides the decorative day pictures (also off under Save-Data). | Same. |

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
| `[placeholder]` "Days 1–5", "Days 6–10", "Days 11–15", "Days 16–20" (range headings of the course route groups) | `web/src/js/views.js` (`details.grp > summary`) | the existing word "Day"/"Days" and the day numbers; no theme or title, so no copy about content | Confirm, or give themed group names (a Hindi pair may be wanted). |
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

## Review round (home, scene, day, Words, footer and About)

New English interface strings. All are `[placeholder]` until the owner confirms them. No Hindi, Roman or English lesson wording was added or changed. Facts in the footer and About come from `README.md`, `docs/PLAN.md`, `docs/LICENCES.md`, `CLAUDE.md` and the course data; the day and scene counts are computed.

| String | Where | Why |
| --- | --- | --- |
| "Play this line" | home hero button | names what the button plays |
| "Couldn't play this line. Check your connection." | home hero | the line did not load |
| "The 20 days of the course" | home, over the day list | heading for the list (the number is the real count) |
| "Arriving at the airport … Travelling by metro" | home below 1280 px, under "Days 1–5" | first and last day title of a closed group, from the course data |
| "Your turn. Say it in Hindi, then hear how it sounds." | Speak turn | shorter visible prompt; the English line stands right above it. The announcement keeps the English line. |
| "Recording… say the line, then press Stop.", "Recorded. Compare your version with the model.", "Your version…", "The model…" | Speak turn status | says what is happening in each state |
| "You reached the end. Try the lines you skipped." | end of Speak | shown when a line was skipped, instead of praise |
| "You said every one of your lines. Try Check, or go on to the next scene." | end of Speak | every line was practised |
| "Practise my lines", "Check my listening" | end of a scene | one clear next step |
| "Hear the line" | Check play button | label of the icon button |
| "Correct answer", "Your answer" | Check, screen reader text | the result does not rest on colour |
| "The line was:" | Check feedback | introduces the line after a wrong answer |
| "AI-generated voices. Use the flag on a line to report a mistake." | scene side column | short form of the voice notice |
| "All N lines", "All N words", "Words for this day" | day page | links with the real count |
| "Start day N", "Listen again" | finished day | next day first, then this day again |
| "Show all N words" | Words | the list starts with 60 rows |
| "No match for “…”", "Try a shorter word, in English or Roman letters. Or search for:" | Words | empty result with a way on |
| "The words of N days couldn't be loaded. …" | Words | some days did not load; the others can still be searched |
| "Page not found", "This page doesn't exist", "The link may be old or mistyped. Pick a day from the course instead.", "Go to your last scene", "Go to the course" | unknown address | title and way back |
| "The page", "The words", "The lesson" + " didn't load" | error states | names what failed |
| "Loading…" | announced after 250 ms | a slow network answers a tap |
| "Spoken Hindi for travellers and international students." | footer, About | from `README.md` |
| "Lessons are drafted with AI help. Students and a Hindi teacher review them before they are published." | footer | the project's review rule |
| "Each role has its own AI-generated voice, so you can tell speakers apart. They are not recordings of people." | footer | the voice rule |
| "Lessons and voices", "Help and credits", "About this course", "Report a problem on GitHub", "Voice names and licences", "Fonts and their licences" | footer | headings and links |
| "What is in it", "The voices are AI-generated", "How the lessons are checked", "What stays on your device", "Report a mistake", "Fonts" and their paragraphs | About (`renderAbout` in `web/src/js/pages.js`) | About route, plan step 15 |
| "Tiro Devanagari Hindi licence", "Mukta licence", "Couldn't load the licence. Check your connection and try again." | About | the licence text opens in place |

Left out on purpose, for the owner to supply: the institution's name, a contact address, the names of the teacher or reviewers, and a credit for the source text. The README names Kendriya Hindi Sansthan as the source of the course text, but its written permission is still open, so the page does not name it: a name there could read as an endorsement.

Removed strings: the player detail "Play again, or try Speak or Check" (the end card says it), "Nothing matches." (replaced as above).

## City redesign

New English interface strings, all `[placeholder]` until the owner confirms them. No lesson wording was changed.

| String | Where |
| --- | --- |
| "On the move", "Eat, sleep, shop", "When you need help", "With people" | the four parts of the course (`js/parts.js`); they replace "Days 1–5" and so on |
| "Spoken Hindi for real life in India. 20 days of conversations, free." | home |
| "Go on with day N", "See the whole course", "From the airport to a festival at a friend's home.", "Hold any phrase and it repeats. Pull it down and it slows." | home |
| "The officer wants your passport. Throw it over the desk.", "Hand it over", "The officer has your passport.", "The officer is waiting for your answer.", "Go on with the conversation", "Skip this" | passport desk (`js/start.js`); the speaker's name comes from the lesson |
| "The officer wants your passport. Throw it over, or press the button." | day 1, scene 2, when the desk was skipped |
| "पासपोर्ट", "Passport" | on the drawn passport: a label in Hindi for the reviewers to check |
| "N of 20 places stamped", "Not visited yet", "Hear every scene of a day and its place is stamped with the date." | passport page |
| "Hold to repeat. Pull down to slow.", "Repeat", "Slow", "All lines", "Repeat this line", "Slow down" | scene and covers |
| "Show the words", "Record again", "Play mine, then the model", "Slide your bars along the voice's. They show rhythm only." | Speak |
| "Build the line you hear", "Tap or throw the words up, in order.", "Show the next word", "Right, first time", "You built the line", "With a little help. Next time without.", "Not quite" | Check |
| "Scene done", "End of the scene", "Next day", "Hear it all to get stamp N.", "This scene has its stamp.", "A line to keep", "Passport page", "Now say your side of it.", "Again" | end of a scene |
| "Every photograph shows a real place in India and is used under its licence." and the photo paragraph on About | photo credits, About |

Decision for the owner: in Check, a line finished with "Show the next word" does not count as right.
