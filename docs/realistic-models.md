# Improving the realistic animals in a 3D program

The **Realistic** animals are built in code from simple shapes (`mse_codezoo/web/models-real.js`).
Some of them look rough. You can export any of them as a `.glb` file, improve it in a 3D
program such as [Blender](https://www.blender.org/) (free), and drop the improved file back
into the zoo. It keeps walking: the skeleton travels with the file and is matched by bone
names. The code is `mse_codezoo/web/model-gltf.js`.

## 1. Export

1. Open **⚙️ Settings → Export → 3D model**.
2. Pick the animal (the one playing now is chosen already) and press **⬇ Download .glb**.
   Or pick **🐾 All animals (.zip)** at the top of the list and press **⬇ Download .zip**:
   `codezoo-realistic-animals.zip` holds every animal as `<animal>.glb`, with a short
   `README.txt`.

You get `codezoo-<animal>-realistic.glb`. It holds:

- **the skeleton** as named nodes: `pelvis` → `spine` → `chest` → `neck` → `head` → `jaw`,
  `ear_left`/`ear_right`, `eye_left`/`eye_right`, `tail_base` → `tail_tip`, and the legs
  (`leg_fl_upper` → `leg_fl_lower` → `foot_fl`, and `fr`, `bl`, `br`). Birds have `leg_l_*`,
  `leg_r_*` and `wing_*`; the bee, the butterfly and the ladybird have `thorax`, `abdomen`
  and `wing_*`; the octopus and the crab have `arm_N` → `arm_N_tip`; the whale, the dolphin
  and the snail have `chest`, `head`, `tail_base` → `tail_tip`. The full list for each animal
  is in [animation-export.md](animation-export.md#realistic-animals-the-skeleton).
- **the parts** as meshes hanging from the bones, named after their bone (`head~3`).
- **one walk cycle** as the animation `walk` (one second), so you can see how it moves.

Units: one board square = 1 (Blender shows metres); an animal is about half a square tall.

## 2. Improve it in Blender

1. **File → Import → glTF 2.0** and pick the file. The bones show up as **empties** (small
   axes), the parts as meshes under them. In the **front view** (numpad 1) you look the
   animal in the face; its feet stand on the ground (Z = 0).
2. Change what you like **under** the bones:
   - reshape parts (Edit Mode, Sculpt Mode), smooth them (a Subdivision Surface modifier),
     join the parts of one bone into one mesh, or replace them with your own;
   - recolour them (the **Base Color** of the material), or paint a texture (an embedded
     picture is read as the base colour);
   - move a joint (an empty) if a knee or the neck sits in the wrong place: the walk starts
     from where the joints are in the file.
3. **Keep:**
   - **the bones' names** and which bone is inside which. A mesh belongs to the bone it is a
     child of, and moves with it;
   - **the root** (the object named after the animal) where it is: at the origin, not
     turned or scaled. Make the animal bigger or smaller by scaling the meshes, not the root;
   - **the feet** touching the ground.
4. **Don't** use an armature or skin weights: the zoo moves rigid parts from bone to bone
   and doesn't read skins. Shape keys and cameras are left out too.
5. **File → Export → glTF 2.0**: format **glTF Binary (.glb)**, leave **+Y Up** on, turn
   **Apply Modifiers** on (so a Subdivision Surface is saved), and save it as `model.glb`.
   Exporting the animation isn't needed. Turning on **Custom Properties** keeps the note of
   which animal the file is, so the check below can warn about a mix-up.

## 3. Check it

```powershell
node scripts/check_model.mjs lion C:\path\to\model.glb
```

It says whether every bone is there, how big the animal is next to the built-in one,
whether its feet are on the ground and stay there while it walks, and how many triangles
it has (a slow tablet likes fewer than 50 000). It ends with an error when the zoo can't use
the file.

## 4. Put it in the zoo

Copy the file to `mse_codezoo/content/animals/<animal>/model.glb`, for example
`mse_codezoo/content/animals/lion/model.glb`, and reload the page with the **Realistic**
animal style. The server serves it at `animal-art/<animal>/model.glb` and the offline site
copies it (like an animal's painting, `art.png`). Take the file away to get the built-in
model back.

If a bone is missing, the app draws the built-in model and the browser console says which
bones it looked for. The cartoon style is unchanged; a painting (`art.png`) still wins over
both.

## How it fits together

- `web/model-gltf.js`: writes a `.glb` (`toGLB`, `sampleClip`), reads one (`parseGLB`), and
  moves the skeleton between models by bone names (`nameParts`, `describeRig`, `applyRig`).
- `web/stage3d.js`: `realisticModelFile(kind)` makes the export; `customModel(kind)` draws an
  animal's `model.glb` with the built-in model's skeleton put back on, once the file is read.
- `world.py` `Pack.model` and `levels.py` `MODEL_NAME`: a `model.glb` in the animal's folder
  is noticed like a painting.
- `tests/test_model_gltf.py` sends every animal through a `.glb` file and back (with
  `tests/js/model_gltf.mjs`) and checks that it stands and walks the same.
