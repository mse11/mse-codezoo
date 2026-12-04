# Painted animals

An animal can be shown as a painting instead of its emoji (2D stage) and its built-in 3D
model (3D stage). Put the picture in the animal's folder and it is used everywhere: the
lessons, the game page and the offline site.

```
mse_codezoo/content/animals/lion/art.png
```

`art.webp` and `art.svg` work too. Restart `codezoo serve` (or rebuild the offline site)
after adding one.

## What the picture should be like

- **The whole animal**, standing, with its **feet at the bottom edge** of the picture and
  only a little empty space around it.
- **A transparent background** (PNG or WebP with transparency). A white background shows
  as a white box on the board.
- **The animal looks to the left**, like most of the safari paintings. CodeZoo mirrors it
  when the animal walks right. If your painting looks to the right instead, add
  `"artFacing": "right"` to the animal's `pack.json`.
- **About 512 to 1024 pixels tall** is plenty; bigger files only make the page slower.

## Optional settings in pack.json

| Key | Default | What it does |
| --- | --- | --- |
| `"art"` | the folder's `art.png` | another file name, like `"lion-cub.png"` |
| `"artFacing"` | `"left"` | which way the animal looks in the painting |
| `"artHeight"` | `0.85` | how tall it stands on the 3D board, in squares (a giraffe: about `1.3`) |

## How it looks in the game

- **2D stage:** the painting stands on the animal's square, a little bigger than the square.
- **3D stage:** the painting stands on the board like a cardboard cut-out with a soft
  shadow. It always turns to face the camera and flips to the way the animal walks. It
  walks, hops, eats and celebrates like the 3D animals. A painting can't change its face,
  so when a level is solved it shows 🤩 above it instead of smiling.
- Animals without a painting keep their emoji and their 3D model.

## Using someone else's pictures

Only add paintings you made yourself or have a license for. Stock clipart licenses often
allow use in apps, but check that yours covers software and children's products, and
whether it lets you share the pictures with the app (for example in a public repository).
