# Plan

The full plan (product, architecture, data model, free-service checks, risks, acceptance criteria, build guide) lives in the shared doc:
https://claude.ai/artifact/FtSqhTkQfk2vDSwQ6ciPbE

Working prototype: https://claude.ai/artifact/8sacpH7XnpYWivNU1HfXGE

Decisions (3 Nov 2026):
- Learner gender switch with feminine variants: yes.
- Roman scheme: simplified learner spelling.
- Review: students and a teacher review content and audio.
- Voices: Piper for the demo; Indic Parler-TTS (Apache-2.0, free) as the planned launch voices, pending a listening test; Azure free tier as the fallback.

Update (23 Nov 2026): section 17 of the plan lists eight upgrades learned from existing solutions (reviewer mode, script setting, licence guardrails, Check-mode tasks, word status, record and compare, offline day packs, alignment spike). Prompts are in `docs/PROMPTS.md` (U1 to U8). None is built yet.

Redesign branch, new files (listing only; the plan and decisions are in `docs/redesign-plan.md`):
- `web/src/js/scene-player-ui.js` player bar markup and state labels (split from `scene.js`).
- `web/src/js/pages.js` day, Words and About pages (imported on those routes only); `web/src/js/icons.js` the icon set.
- `web/src/photos/` photographs of real places, credits in `content/photos.json` (style: `docs/ART_STYLE_GUIDE.md`, checked by `tests/unit/test_photos.py`). They replaced the drawings of the earlier redesign.
- `tools/check_contrast.py` colour-token contrast gate; `tools/docx_diff.py` DOCX change report.
- `docs/PLACEHOLDERS.md` UI strings that are not final; `docs/redesign-plan.md` the approved redesign plan.
- Tests: `tests/e2e/{flows,home,player,scene,scene-lines,motion,route,tokens,touch,offline}.spec.ts`, `tests/unit/test_{contrast,docx_diff,hero,motion,validate_shared_voice}.py`.
