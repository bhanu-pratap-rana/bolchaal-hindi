# Art style guide: scene backdrops

Status: review. The pictures are shown once per day, beside the scene list on the day page from 1280 px; scene pages have none. Applies to the decorative scene backdrops in `web/src/art/`. Visuals are decoration only: they never carry lesson content and never replace the Hindi, Roman or English text.

## 1. Licence and provenance

All backdrops are original project work. They were written by Claude as SVG markup from this style guide, and reviewed by the owner. They are not traced or converted from any other image, and no image generator was used. The licence for the artwork is to be decided by the owner; until then it is project work with no licence declared (it is not CC0, and the repository has no code licence). `docs/LICENCES.md` lists the set as "Project-original SVG backdrops (web/src/art/)".

## 2. Concept

A manuscript page: a ruled sheet with a Devanagari headline rule (the shirorekha) across the top and short stems hanging from it, as letters hang from the line. Every backdrop shares this frame (rule lines, headline rule, floor line) so the set reads as one system. The scene sits below the headline rule, drawn as flat shapes with thin ruled outlines.

## 3. Palette

Only the design tokens from section 3.1 of `docs/redesign-plan.md`. Never hard-code a colour outside a `var(--token, fallback)` pair.

| Use | Token | Light fallback | Dark fallback |
|---|---|---|---|
| Page, ground | `--kaagaz` | `#F4F5F9` | `#10162F` |
| Windows, signs, paper | `--panna` | `#FFFFFF` | `#19214A` |
| Floor, walls, recessed areas | `--panna-active` | `#E9ECF7` | `#222C5E` |
| Frame rules, hairlines | `--rekha` | `#D9DEEA` | `#2C3566` |
| Outlines, poles, structure | `--rekha-ui` | `#7A83A6` | `#7C86B5` |
| Main body colour (one big shape per scene) | `--neel` | `#2B3A9E` | `#9AA8FF` |
| Single accent (awnings, luggage, lamp shade) | `--hingul` | `#B32D1F` | `#FF8A73` |
| Warm light, sun, safety line, brass | `--hartal`, `--hartal-soft` | `#F6D97A`, `#FFF3C9` | `#F2BE4A`, `#3A3318` |
| Small coloured objects only | `--s1` to `--s4` | see plan | see plan |

Rules:
- One dominant Neel shape per scene, a Hingul or Hartal accent, and at most two speaker colours as small objects (luggage, goods, fabric).
- Colour fills use opacity 0.55 to 0.95 so the backdrop stays quieter than the dialogue text above it.
- In dark mode, large Neel areas would turn pale. Mark them with the `dm` class (the SVG style drops them to 0.4 opacity in dark) and put an opaque `--kaagaz` shape underneath so nothing shows through.
- Use the short class pairs `fTOKEN` and `kTOKEN` defined in each file's `<style>` (fill and stroke). Each class resolves to `var(--token, fallback)`, with the dark fallback in a `prefers-color-scheme: dark` block, so the file also looks right as a plain `<img>`, where page tokens do not exist. Inline in the page, the page tokens win, including `data-theme="dark"`.
- Do not use cream, terracotta, gradients, drop shadows, blur or textures.

## 4. Shape and stroke rules

- Canvas: `viewBox="0 0 1600 700"` (16:7), `preserveAspectRatio="xMidYMid slice"`.
- Safe crop: the page may show the banner anywhere from 16:7 to a tall crop on a 375 px phone. Everything that matters (aircraft, train, middle stall, reception desk) sits in the central 50 percent, x 400 to 1200. The outer 25 percent each side is scenery only.
- Flat fills only. Outlines are `--rekha-ui` strokes 3 to 5 units wide, round caps and joins. No more than two stroke widths per file.
- Corner radius 6 to 14 for furniture and signs, a full radius for bunting and lamp shades.
- Ruled-line motif: the frame (five horizontal rules plus the headline rule with hanging stems, the first drawn elements in every file) is the same in every file. Do not remove it.
- No text, letters, numerals or pseudo-script inside any SVG. Signs and boards use abstract bars. No logos, brands, flags, real people, faces or religious or political symbols.
- People are not drawn in v1. Objects imply presence (luggage, bench, bell, chair).

## 5. Motion

- CSS only, no script, no SMIL, no `element.animate()`.
- Motion is switched on by adding the class `is-playing` to the SVG root (or an ancestor) while the scene audio plays. Without the class nothing moves.
- Every `animation` declaration lives inside `@media (prefers-reduced-motion: no-preference) { ... }` inside the SVG's own `<style>`. With reduced motion, or no class, the backdrop is a still image. There is no fallback animation.
- Subtle and slow: 5 to 60 second loops, `ease-in-out`, `alternate`. Transform and opacity only. One or two moving parts per scene (aircraft drift, train roll and clock hand, bunting sway, lamp glow).
- Motion never encodes information and never flashes.

## 6. Accessibility

- The root has `aria-hidden="true"` and `focusable="false"`. The page supplies any description (an empty `alt` or `aria-hidden` wrapper for decoration; a short caption such as "Airport" only if the page wants one).
- The page must offer a hide-visuals toggle (v1) and must not rely on the backdrop for contrast: text sits on its own surface.
- Backdrop colours are decoration. They are exempt from the 4.5:1 text rule, and are kept pale enough that no text should sit directly on them.

## 7. Size budget

Each backdrop must be 12288 bytes (12 KB) or less after gzip. Current files are about 2 KB gzip each. Lazy-load a backdrop only when its scene opens, and cache it in the offline pack. `tools/check_art.py` enforces the limit.

## 8. Naming and mapping

- File name: lowercase place type, hyphens only: `airport.svg`, `station.svg`, `market.svg`, `hotel.svg`.
- A backdrop is a place type, not a scene. Scenes are mapped to backdrops in `content/scene-settings.json`, never in lesson files. A scene on board a vehicle, in a restaurant or in a taxi maps to `null` until a backdrop exists.
- Current need (from d01 to d09): airport (d01, d02), station (d03 to d05: rail, bus and metro platforms and counters), hotel (d06), market (d09). d07 (restaurant) and d08 (taxi, auto) are `null` for now and are the next two backdrops to draw.

## 9. How to add a backdrop

1. Pick a place-type name and add the file `web/src/art/<name>.svg` using the frame, palette classes and the `is-playing` motion pattern of an existing file.
2. Keep the focal objects in x 400 to 1200 and use no text.
3. Add the name to `backdrops` and map scene ids in `content/scene-settings.json`.
4. Run `python3 tools/check_art.py` and `python3 -m unittest discover -s tests/unit`.
5. Render at 375 and 1280 px wide, light and dark, and look at the result (see 10).
6. Send the cultural checklist (section 11) to the teacher, then record the answer in the PR.

## 10. Render check

Render each file in Chromium at 375 and 1280 px wide with `colorScheme` light and dark, with `is-playing` set on the SVG. Check: nothing important cut at 375 px, no shape bleeding through another in dark, the headline rule and ruled lines visible but quiet.

## 11. Cultural-sensitivity checklist (for the teacher)

Please answer yes or no for each backdrop, and note any change you want.

- Is the setting recognisable as an ordinary Indian place of this type, and not as a postcard or stereotype?
- Is anything drawn that could read as religious, political or caste or community specific?
- Do colours, fabrics, goods or vehicles suggest a stereotype, or a region that is wrong for the lesson?
- Is anything out of place for the setting (for example, a train style, platform furniture, market stall or goods)?
- Is there any text-like shape that could be read as a wrong or meaningless script?
- Would a learner from outside India be misled about what to expect?
- Is the backdrop respectful if a learner sees it next to a scene about a problem (lost bag, illness, a delay)?

Status: not yet reviewed by a teacher. Keep `status: "review"` in `content/scene-settings.json` until they sign off.
