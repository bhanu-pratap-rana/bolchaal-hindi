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

## Slice 4 (the rekha passes the turn, plan step 18 and section 7)

No new UI strings and no new announcements. The handoff is visual only (CSS transitions on `data-active` / `data-heard`); the player's now-speaking line reuses the Slice 3 strings.
