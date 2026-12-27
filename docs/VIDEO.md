# Conversation videos

Prototype with two lessons, in two styles. Every video is made before publishing, never while someone is learning, and carries a label in the app saying it is AI-made or 3D animation.

| Conversation | Style | How it moves |
| --- | --- | --- |
| Day 7, restaurant | Realistic waiter | Two silent 5-second loops, `listen` and `talk`. The same pair serves every Day 7 conversation that has a waiter |
| Day 8, auto-rickshaw (`d08s2`) | 3D animation | One `listen` loop, plus one clip for each line the driver speaks, with lips made from that line's audio |

`content/video.json` says which video belongs to which conversation. A conversation without one keeps its photograph.

## Rules
- The learner is the camera. The other person looks at them.
- The video follows the sound and stops when the conversation is over.
- With reduced motion, data saving or hidden pictures, the app shows a still picture instead.
- Changing a line's audio means making its 3D clip again. The waiter loops do not depend on the audio.

## Making the realistic loops
Run `tools/colab_living_scenes_t4.ipynb` on a free Colab T4. Measured on 27 December 2026: about 12 minutes per clip once the models are loaded, 48 minutes for the first pair including downloads, 34.5 minutes for the second pair, at 832 × 480. Pictures: Z-Image-Turbo. Video: Wan 2.2 with the Lightning 4-step add-on.

The raw loops then get two steps on the Mac: the last ten frames are blended into the first frame so the loop has no jump, and a light colour grade (brighter midtones, slightly warmer) brings them close to the 3D scene.

## Making the 3D scene
`tools/scene3d/` holds the models (`*.sculta`), lip shapes from the audio (`lips.py`), movement (`motion.js`) and the renderer (`renderer.js`, run by `render.mjs`). `build.sh` turns the models into meshes with the Sculta command-line tool. Rendering takes about 8 seconds for each second of video on the project Mac.

## The look, and what is still partial in 3D
| Asked for | 3D scene |
| --- | --- |
| PBR materials, soft shadows, planar reflection, particles, colour grading | Done |
| HDRI lighting | Partly: light from a computed sky and street, not a captured photograph |
| Volumetric fog | Partly: haze that grows with distance, no visible light shafts |

In the realistic video these are described to the model in words, so they are a look and not separate controls.
