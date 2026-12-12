# Tutorial videos

`codezoo tutorial` records a level being solved on the screen, with a narrator: a hand
moves the mouse, drags blocks from the Blocks bar, changes numbers and presses Run, while
the natural (Piper) voice says what it does. The result is an MP4 (1920×1080) and
subtitles beside it (`.srt`), ready for YouTube.

```
uv sync --extra tutorial
uv run playwright install ffmpeg        # once: Playwright's video encoder (1.6 MB)
uv run codezoo tutorial --level m02-l04 --lang sk
```

The browser is the installed Chrome (or Edge); without either, run
`uv run playwright install chromium` once. `--headed` shows the browser while it records
(with the narrator's sound), `--seed` changes how the hand moves. Nothing is saved to any
player's progress: the recording uses its own throwaway data folder.

## How it looks

Every visual setting of the page can be chosen: 2D or 3D, colours, where the goal goes,
which panes show, how big each part is, the 3D art and detail, the animal, the speed...

```
uv run codezoo tutorial --list-settings
uv run codezoo tutorial --level m02-l04 --set view=3d --set theme=night-safari --set split-stage=560
uv run codezoo tutorial --level m02-l04 --config youtube-dark.json
```

A config file holds the same names as JSON, so one look can serve every video:

```json
{
  "view": "3d",
  "art": "movie",
  "theme": "night-safari",
  "layout": "above",
  "split-stage": 560,
  "panes": ["blocks", "code"],
  "text": "large",
  "speed": 4
}
```

Each layer wins over the one before: the defaults, the script's own `"settings"` (for what
a level needs, such as `"panes": ["blocks", "code", "console"]` for a level that prints),
`--config`, then `--set` (and `--view`, short for `--set view=...`). A wrong name or value
stops before the browser opens.

| setting | values (default) |
|---|---|
| `size` | the video's size, `1920x1080` |
| `view` | `2d` \| `3d` (`2d`) |
| `speed` | the animal's speed, 1–5 (3) |
| `blocks` | the blocks' size, 0.3–4 (1.1; the page's own is 0.8) |
| `theme` | `system`, `light`, `dark`, `night-safari`, `cozy-campfire`, `deep-ocean`, `cosmic-space`, `sunny-meadow`, `morning-sky`, `peach-sorbet`, `botanical-mint` (`light`) |
| `layout` | the goal and result: `auto`, `above`, `side` (`auto`: beside the stage at 1920 wide) |
| `art` | the 3D animals: `cartoon` \| `movie` |
| `graphics` | 3D detail: `auto`, `low`, `medium`, `high` (`high`) |
| `block-colours` | `bright`, `quiet`, `outline`, `words` |
| `text` | `normal`, `large`, `larger` |
| `easy-text`, `contrast`, `big-targets` | `on` \| `off` (off) |
| `motion` | `full`, `reduce`, `system` (`full`) |
| `animal` | `level` (the level's own) or any animal: `zebra`, `penguin`... |
| `panes` | the panes under the stage: `blocks,code,console` or fewer, or `none` |
| `debug` | panes with the debugger switch on (none) |
| `filter` | the Blocks bar: `solution`, `needed`, `soFar`, `all` |
| `python` | the Python version, such as `3.12` |
| `zoom-stage`, `zoom-head`, `zoom-code`, `zoom-console`, `zoom-titles`, `zoom-bar` | each part's size, 0.4–4 (1 = normal) |
| `split-left`, `split-console`, `split-stage`, `split-head` | the bars between the panes, in pixels: the Blocks pane's width, the console's width, the stage's height, the goal column's width |

Another animal brings other items: the script's lines name the monkey's bananas, so keep
`animal` at `level` unless the lines fit the new animal too. With `layout=above` the goal
takes room from the stage: give the stage its height with `split-stage`. The settings are
in `mse_codezoo/tutorial_settings.py`; each is written into the empty browser before the
page opens, as if a child had chosen it in Look and feel.

## Writing a script

One file per level, `mse_codezoo/content/tutorials/<level>.json`:

```json
{
  "level": "m02-l04",
  "settings": {"view": "2d"},
  "steps": [
    {"say": {"sk": "Ahoj! Dnes spolu opravíme jeden cyklus.", "en": "Hi! Today we'll fix a loop together."}},
    {"say": "@goal", "point": {"element": "#goal"}},
    {"say": {"sk": "Skúsme ho spustiť.", "en": "Let's run it."}, "click": {"button": "run"}},
    {"wait": "run"},
    {"say": {"sk": "Zmeníme trojku na štvorku.", "en": "..."}, "edit": {"block": "cz_repeat", "input": "COUNT"}, "value": "4"},
    {"say": {"sk": "Najprv krok.", "en": "..."}, "drag": {"from": {"palette": "cz_step"}, "to": {"below": "cz_grab"}}},
    {"pause": 2}
  ]
}
```

A step can have:

| key | what it does |
|---|---|
| `say` | a line in each language; `"@goal"` reads the level's own goal |
| `point` | moves the hand to a target and leaves it there |
| `click` | clicks a target |
| `edit` + `value` | clicks a block's number or text and types the new value |
| `drag` | `{"from": target, "to": target}`: picks a block up and drops it |
| `wait` | `"run"`: until the program has finished running |
| `pause` | seconds of quiet |

The action happens while the line is spoken (so the hand moves as the narrator talks), and
the next step starts once both are done. One action per step.

Targets (`web/tutor.js`, `locate`):

- `{"button": "run"}`: a button by its id (`run`, `reset`, `step`)
- `{"element": "#stage"}`: any element (`#stage`, `#goal`, `#code`, `#result`)
- `{"block": "cz_repeat"}`: a block in the program; `"nth": -1` for the last of its kind;
  with `"input": "COUNT"` or `"field": "NUM"` for one of its numbers or texts
- `{"palette": "cz_step"}`: a block in the Blocks bar (scrolled into view if needed)
- `{"below": "cz_step"}`: just under the end of that block's stack, to drop a block there
- `{"workspace": true}`: an empty spot in the program, for the first block

Block types are the `cz_…` names in `web/blocks.js` (`PALETTE`): `step` is `cz_step`,
`for_range` is `cz_repeat`, and so on.

## How it works

`codezoo tutorial` starts CodeZoo's server in the background and opens the level with
`?tutor` in the address. The page then takes no player and offers `window.__tutor` (where
things are, whether a run is over, the narrator's voice as WAV). Every line is spoken into
a sound before recording starts. Playwright moves the real mouse along curved, eased paths
(so Blockly drags and snaps as for a child) and records a silent video. The lines are laid
on a timeline at the moments they were spoken, and ffmpeg (from `imageio-ffmpeg`) joins
the two into an MP4. A recorded browser draws no mouse pointer, so the page draws one,
with a ring on each click.

The game's own sounds (animal noises, the stars) are not in the video, only the narrator.
