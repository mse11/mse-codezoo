# Animation export

Record how the 3D animal moves and save it as a JSON clip, to share it and ask for better
motion. The code is `mse_codezoo/web/anim-export.js` (`AnimationExporter`).

To improve how a realistic animal **looks**, export its 3D model instead (Settings → Export →
3D model): see [realistic-models.md](realistic-models.md).

## Recording a clip

1. Switch the stage to **3D** (the stage button in the top bar).
2. Open **⚙️ Settings → Export**, pick the **frames per second** (30 or 60) and how
   **rotations** are written (Euler angles, quaternions or both), and press
   **● Start recording**. The settings close and a **● REC** pill appears bottom left.
3. Run your program (or poke the animal). Everything the animal does is recorded,
   including eating and the celebration at the end.
4. Press **■ Stop recording** on the pill, then **⬇ Download .json** (or **📋 Copy** for
   short clips; long ones must be downloaded). Settings → Export has the same buttons.

A clip stops by itself after 2 minutes. Sampling runs inside the stage's own frame loop and
only does work when the next frame is due, so the game doesn't slow down.

## The file

```jsonc
{
  "format": "codezoo-animation",
  "version": 1,
  "exportedAt": "2026-12-04T14:08:35.120Z",
  "app": "CodeZoo",
  "clipName": "zebra-m01-l01-2026-12-04-14-08-35",
  "fps": 30,                      // the target sample rate
  "rotationFormat": "euler",      // "euler", "quaternion" or "both"
  "duration": 14.71,              // seconds, the last frame's time
  "frameCount": 413,
  "character": { "characterId": "zebra", "name": "zebra", "model": "cartoon", "style": "cartoon" },
  "level": { "id": "m01-l01", "title": "One tuft of grass" },
  "coordinates": { "units": "board squares", "up": "+y", "forward": "+z ...", ... },
  "bones": [                      // every part seen in the clip
    { "name": "head", "parent": "root", "path": "root/6" },
    { "name": "eye_left", "parent": "head", "path": "root/6/11" }
  ],
  "events": [                     // what the program made the animal do, and when
    { "time": 1.33, "type": "move", "from": [0, 0], "to": [1, 0] },
    { "time": 2.67, "type": "grab", "at": [4, 0], "item": "B" },
    { "time": 3.68, "type": "celebrate" },
    { "time": 4.14, "type": "eat", "item": "grass" }
  ],
  "frames": [ ... ]
}
```

- **Units:** positions are in board squares (one square = 1), rotations in radians.
- **Axes:** +y is up. An animal with rotation y = 0 faces +z (south, towards the camera);
  east is y = π/2.
- **root** is the whole animal on the board. Each **bone** is relative to its `parent`.
- **Bones** are the parts the stage animates, and only those the model has: `head`, `body`
  (it breathes), `tail`, `eye_left`/`eye_right` (they blink), `wing_0…` (the bee), `limb_0…`
  (an octopus's arms, an elephant's trunk), and `cutout_stand`/`cutout_picture` for a
  painted animal. A part that goes missing during the clip is left out of those frames.
  When the model changes mid-clip (another animal style), its parts are found again.
- **frame.time** is when the frame was actually drawn. Frames come at the chosen rate
  when the computer keeps up, otherwise a little further apart.

## A frame

From a real recording: the zebra a moment into eating, after it turned to the camera.

```json
{
  "frame": 124,
  "time": 4.1743,
  "root": {
    "position": [4, 0, 0],
    "rotation": { "x": -0.12, "y": -0.7725, "z": 0, "order": "YXZ" },
    "scale": [1, 1, 1]
  },
  "bones": {
    "head": { "position": [0, 0.66, 0.2], "rotation": { "x": -0.4432, "y": 0, "z": 0.0095, "order": "XYZ" }, "scale": [1, 1, 1] },
    "body": { "position": [0, 0, 0], "rotation": { "x": 0, "y": 0, "z": 0, "order": "XYZ" }, "scale": [0.8951, 0.9099, 1.3426] },
    "tail": { "position": [0, 0.43, -0.27], "rotation": { "x": 0.3, "y": -0.243, "z": 0, "order": "XYZ" }, "scale": [1, 1, 1] },
    "eye_left": { "position": [-0.075, 0.03, 0.12], "rotation": { "x": 0, "y": -0.105, "z": 0, "order": "XYZ" }, "scale": [1, 1, 1] },
    "eye_right": { "position": [0.075, 0.03, 0.12], "rotation": { "x": 0, "y": 0.105, "z": 0, "order": "XYZ" }, "scale": [1, 1, 1] }
  },
  "state": {
    "square": [4, 0],
    "facing": "east",
    "velocity": [0, 0, 0],
    "speed": 0,
    "grounded": true,
    "action": "eat",
    "moving": true,
    "speech": "😋 +1 🌾"
  }
}
```

How to read it: the root is turned (y = −0.77) towards the camera and leans back a
little (x = −0.12). The head is tilted up (x = −0.44) to look at the child. The tail is
swaying (y = −0.24), and the body's scale is mid-breath. `facing` is still `east` because
that is the animal's direction in the world; it only turned round to celebrate.
`moving: true` means an animation is playing, and `speech` is the bubble on screen.

With `"rotationFormat": "quaternion"` each transform has `"quaternion": [x, y, z, w]`
instead of `rotation`; with `"both"` it has the two.

## How it is hooked in

```js
// stage3d.js
import { animationExporter } from "./anim-export.js";

loop() {                                    // the stage's requestAnimationFrame loop
  const now = performance.now();
  // ...tweens advance, idle life, render...
  animationExporter.capture(this, now);     // returns at once unless recording
  requestAnimationFrame(this.loop);
}

async play(event) {                         // each world event: move, turn, grab...
  if (!QUIET.has(event.type)) animationExporter.note(event);
  // ...
}
```

The `celebrate` and `eat` animations call `note()` too. Use it from code like this:

```js
import { AnimationExporter } from "./anim-export.js";

const recorder = new AnimationExporter({ fps: 60, rotation: "both" });
recorder.start({ clipName: "lion-jump" });
// ...each frame: recorder.capture(stage, performance.now())...
const clip = recorder.stop();               // the clip object (also recorder.toJSON())
console.log(clip.frames[10].bones.head.rotation);
recorder.download();                        // codezoo-animation-lion-jump.json
const { ok, reason } = await recorder.copyToClipboard(); // reason: "too-long" or "no-clipboard"
```

`tests/js/anim_export.mjs` drives the real module headless in Node with a three.js model;
`tests/test_anim_export.py` checks what it recorded.

## How the animals move: archetypes

Every animal moves by one of four archetypes in `mse_codezoo/web/motion.js`, so a hippo
feels heavy and a fox light on its feet. Tune the numbers there (`ARCHETYPES`), or move an
animal to another archetype (`SPECIES`), then record a clip to check the result.

| Archetype | Animals | Feel |
| --- | --- | --- |
| `heavy` | elephant, hippo, rhino, gorilla | slow wind-up (5 frames), low bounce, deep dip, lazy tail, slow idle (×0.75) |
| `agile` | fox, monkey, lemur, lion, leopard, tiger, hyena, zebra, gazelle | quick wind-up (2 frames), high bounce, fast head and tail, quick blinks (×1.35) |
| `tall` | giraffe | the head swings 5 frames behind the body like a pendulum, wide arcs |
| `small` | penguin, bee, beaver, octopus | twitchy (×1.6), most squash and stretch, frequent blinks |

What they drive (frames at 30 per second):

- **idle:** breathing, curious head tilts and glances, and tail flicks, each on its own cycle
  length (×`idleFreqMultiplier`). Blinks come every `blinkEverySeconds` (random within the
  range), last `blinkFrames` down and up to eye scale 0.12, with a `doubleBlinkChance`.
- **move:** from standing still, a wind-up of `anticipationFrames` (a dip of `stepDipY` and
  `squashFactor`, the weight back). Each square is eased with a bounce of `stepBounceY` and
  a roll of `bodyRollZ` to alternating sides. The head counterbalances `headLagFrames` late,
  the tail swings `tailLagFrames` late, and both overshoot (`overshoot`) and settle when the
  body stops.
- **grab:** a lean back, a crisp reach down, a 3-frame hold, the lift, and a small rock back.
- **celebrate:** a crouch, `hops` hops of `hopHeight` that stretch in the air and squash near
  the ground, the head lifting at the top, a fast tail wag, and a soft landing.
- **eat:** each chew tips the head `chewTiltZ` to alternating sides and squashes the body,
  with the eyes squinting.

Recorded with the exporter, the same walk gives a step bounce of 0.07 for the hippo and
0.20 for the fox, a celebration hop of 0.16 and 0.36, and squash down to 0.93 and 0.88.

## Realistic animals: the skeleton

In the **Realistic** animal style every animal has a real skeleton (`web/models-real.js`),
and the exporter records all of its bones. Rigid parts hang from each bone; there is no
mesh skinning, so nothing can tear.

- **Spine:** `pelvis` → `spine` → `chest` → `neck` → `head` → `jaw`, with `ear_left`/`ear_right`,
  `eye_left`/`eye_right`, and the tail as `tail_base` → `tail_tip`.
- **Four legs:** `leg_fl_upper` → `leg_fl_lower` → `foot_fl`, the same for `fr`, `bl` and `br`
  (the front legs hang from the chest, the hind legs from the pelvis).
- **Penguin (biped):** `leg_l_*`/`leg_r_*` and its flippers as `wing_l_upper` → `wing_l_lower`.
- **Bee (flyer):** `thorax`, `abdomen`, four wings, six small legs. **Octopus (crawler):**
  `arm_0` … `arm_7`, each with an `arm_N_tip`, and its `mantle`.

They walk with their legs (`web/gait.js`): a four-beat walk for heavy animals, a trot for
agile ones, a pace for the giraffe, a waddle for the penguin. A standing foot turns back
under the body as fast as the body moves, so it stays put; the hips and shoulders dip by
what a slanted leg loses in height. The root never bobs and every scale stays 1 (only the
eyes still scale, to blink). `tests/test_rig.py` builds and walks every animal headless and
checks the bones, the feet on the ground and that nothing scales.
