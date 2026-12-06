// Painted pictures of the animals: an animal pack can come with a painting (its folder's
// art.png, served at animal-art/<animal>/art.png). Where an animal has one, the 2D stage
// shows the painting instead of the emoji and the 3D stage stands it on the board as a
// cardboard cut-out; animals without one keep their emoji and their 3D model.
//
// Every list of animals the page fetches (api.animals) and every level's own pack fills
// this map, so a stage can ask by name: ART.get("lion") -> {url, facing, height}.
//
// An improved realistic model works the same way: an animal folder's model.glb (served at
// animal-art/<animal>/model.glb) replaces the built-in realistic model of that animal
// (stage3d.js, docs/realistic-models.md): MODELS.get("lion") -> its url.

export const ART = new Map();
export const MODELS = new Map();

export function rememberArt(packs) {
  for (const pack of [packs].flat()) {
    if (!pack?.id) continue;
    if (pack.art) ART.set(pack.id, { url: pack.art, facing: pack.artFacing === "right" ? "right" : "left", height: pack.artHeight || 0.85 });
    else ART.delete(pack.id);
    if (pack.model) MODELS.set(pack.id, pack.model);
    else MODELS.delete(pack.id);
  }
}
