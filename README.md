# mse-codezoo

CodeZoo teaches real Python through small animal coding games. See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the full plan.

The engine is a pure-Python package (`mse_codezoo/`, standard library only) with a [click](https://click.palletsprojects.com/) command line, `codezoo`. Only `cli.py` may import click; `tests/test_engine_stdlib.py` enforces that so the engine can later run in Pyodide.

## Play on a tablet or computer, nothing to install

**<https://mse11.github.io/mse-codezoo/>** is the whole game in the browser, the same as `codezoo serve`, but Python runs in the browser too. No account; a player's progress stays in that browser on that device.

> Not online yet: the address works once the owner has switched on GitHub Pages (see [Publishing it](#publishing-it)).

The first visit needs the internet (about 30 MB). After that it also plays without it. To get an icon and a window of its own, like an app:

- **Android (Chrome):** menu ⋮ → *Add to Home screen* → *Install*
- **iPad (Safari):** Share → *Add to Home Screen*
- **Windows, macOS, Chromebook (Chrome, Edge):** the install icon at the right of the address bar

A new edition arrives by itself when the device is online: it loads in the background and shows at the next start. Not in this version: the teacher's screen, joining a class and playing together, which need the [classroom hub](#classroom-hub). Deleting the browser's data for the site deletes the progress too; "Save progress to a file" in the Grown-ups area keeps a copy.

### ❤️ Support

This is a hobby project maintained in my spare time. If you find this educational tool useful, you can **[buy me a coffee](https://buymeacoffee.com/mse11)** to support the work! ☕

## Development

Needs [uv](https://docs.astral.sh/uv/). The package supports Python 3.11+; development is pinned to 3.14 in `.python-version`.

```bash
uv sync
```

```bash
uv run pytest
```

```bash
uv run ruff check
```

```bash
uv run codezoo --help
```

The full test suite takes about 15 minutes: every shared level is checked with each of the 42 animals. Some tests use [Node.js](https://nodejs.org/) to record the 3D animals' motion and to run the voice engine; without Node they are skipped.

## Web UI

```bash
uv run codezoo serve --open
```

Opens `http://localhost:8765/` with three panes: the stage, Blockly blocks and the Python code, kept in sync through the engine. Drag blocks and the code appears; switch on ✏️ "let me type" to edit the code and the blocks follow. With 🔗 on (the default), a click on a block marks its line of code, the cursor on a line marks its block, and the two panes scroll together (`web/linked.js`). Run or Step to watch the animal, with the current line and block lit up. Drag the bars between the panes to resize them. Everything the page needs ships in the package, so it works offline.

**Helper files.** In a level with files to import (like `tricks.py` in `m07-l06`), the titles of Blocks and Python have the name of the file shown, a button with the list of all: 🐾 main.py (the program) and 📚 each file (`web/filetabs.js`). Both panes always show the same file. A helper file belongs to the level 🔒: it can be read as blocks and as code, and have breakpoints, but not be changed; ✏️ there makes a copy to change (`my_tricks.py`), and the program's `from tricks import` then uses the copy. While a program runs, the file whose line runs next opens, and an error there says so ("tricks.py, line 7"). In the run's JSON such a step has `file` and `file_line`, and its `line` is null.

**Two files at once, and what can be changed.** Between Blocks and Python, ◫ and ✏️ work like 🐞: the picture shows 🧩 and 🐍, crossed out where it is off, and a menu has a switch for both and one for each (`web/pairmenu.js`). With one of the two panes hidden, and on a phone, the buttons are in the title of the pane shown.

- ◫ shows the program (or a file of the child's) and the level's file in one pane: in Blocks, in Python or in both, side by side in a wide pane, else one under the other; the title then has two names, the open one in green. A click in one opens it, and ▶ goes from one to the other. Only in levels that bring a file; kept in this browser.
- ✏️ says what can be changed: the blocks (on in every new level; off, they can only be looked at) and the code ("let me type"). On a level's file it offers the copy.
- ↩️ ↪️ take back the last change to the file and do it again, whether it was made with blocks or typed, in the order of the changes (up to 100). Also Ctrl + Z and Ctrl + Y in Blocks and Python, and the voice command.

**Files of their own.** From module 7, where `import` is taught, the list under the file's name has ➕ for a helper file of the child's (at most 5 in a level) and ⋯, which renames it (also in every `from … import`) or deletes it. Each file has its own blocks, steps to undo and breakpoints (`web/documents.js`). They last as long as the program does: until another level is opened. "N lines or fewer" counts the parts of these files that the program uses, so lines can't be hidden in them, and the rest of a long file costs nothing; the level's own files are free.

**My tricks** 🧰 (`web/tricks.js`): a file kept there with ⋯ can be added in any other level with ➕. It is one file everywhere: a change in one level is saved for all. Another animal gets its own commands in it (`grab()` is `catch()` for the penguin). A player keeps at most 10, in `tricks/<player>.json` in the CodeZoo folder; they go along when the progress is saved to a file, and are deleted with the player. A guest's last until the page closes.

**Options** (`uv run codezoo serve --help` lists them too; they can be combined, e.g. `uv run codezoo serve --open --cub --level cub1-l01`):

| Option | What it does |
|---|---|
| `--open` | Opens the page in your web browser. |
| `--port 8765` | The port to listen on (`0` = any free one). When CodeZoo already runs on 8765, stop it, use `--forced`, or pick another port. |
| `--forced` | Stops a `codezoo serve` that already runs on this port, then starts. Another program or a classroom hub is never stopped. |
| `--host 127.0.0.1` | The address to listen on. The default is this computer only; for other devices on the network, use the [classroom hub](#classroom-hub). |
| `--level m02-l04` | Starts at this level (see [Open a level directly](#web-ui) below). |
| `--cub` | [Cub mode](#cub-mode-ages-68-and-read-aloud) for every player and the guest while this server runs: the cub levels and read aloud. Nobody's own setting changes; the next plain `serve` is the normal course again. |
| `--data-dir PATH` | Keeps players and progress in this folder instead of the usual one: `%APPDATA%\CodeZoo` on Windows, `~/Library/Application Support/CodeZoo` on macOS, `~/.local/share/codezoo` on Linux (or `CODEZOO_HOME`). |
| `--device-voice` | Reads aloud with each device's own voice, even when the natural voices are installed. |
| `--no-voice-download` | Doesn't fetch the natural voices when they are missing (about 126 MB, once). |
| `--verbose` | Prints every request in the terminal. |

**The level list** marks every level: a green ✔ circle when it is solved (with its stars at the end), a part-filled orange circle when it was run but isn't solved yet, and an empty circle when it hasn't been started. A legend under the list says which is which.

**Loading.** Until the level is open, the page shows a ring of the game's animals hopping in turn. If the page can't start, the ring stops and the reason shows under it, instead of a page that just looks empty.

**Which blocks show.** The filter next to the Blocks bar's name picks the palette: ⭐ only what the level's solution uses, ✔ the level's own blocks (the default), 🕒 every block the course has opened so far, or all blocks. ▼ before the name folds the groups to their names.

**Open a level directly.** `--level` starts at a level instead of the one picked from the level list (`codezoo levels list` shows the ids):

```bash
uv run codezoo serve --open --level m02-l04
```

It opens `http://localhost:8765/#m02-l04`: any level's id after `#` in the address does the same, so you can also type or bookmark that address.

The level list still shows every level. To show children only a few levels, run a [classroom hub](#classroom-hub) and pick them under "Today's levels" on the teacher's screen:

```bash
uv run codezoo class new "Loops lesson" --type workshop
uv run codezoo class serve "Loops lesson"
```

**Animals.** 42 animals in six habitats, grouped in the animal picker next to the level list:

| Habitat | Animals |
| --- | --- |
| Jungle | monkey, gorilla, lemur, panda, parrot, sloth, tiger |
| Forest and meadow | beaver, bee, butterfly, fox, hedgehog, koala, ladybug, owl, snail |
| Water and ice | crab, dolphin, flamingo, frog, octopus, penguin, turtle, whale |
| Savanna | elephant, gazelle, giraffe, hippo, hyena, leopard, lion, rhino, zebra |
| Farm | cat, chick, dog, horse, mouse, pig, rabbit |
| Magic land | dragon, unicorn |

Core levels can be played by any animal: the program, the hints and the items follow it, so the penguin `catch()`es fish where the monkey `grab()`s bananas. Signature levels belong to one animal and use its tricks: the monkey `swing()`s across gaps and `climb()`s trees, the penguin `slide()`s until something is in the way (and thin ice raises `CrackError`), the beaver picks up logs and `build()`s a dam (`inventory()` says what it carries), the fox `sniff()`s the open ways and `hide()`s from guards (`guard_ahead()`), the octopus stretches its eight arms with `await reach(arm)` (or `stretch(arm)` in threads) while the other arms keep working, and the bee `fly()`s over rocks, water and trees. On the savanna the lion `roar()`s guards away, the elephant `push()`es rocks (into water too), the giraffe `peek()`s over things, the zebra `gallop()`s over water, the gorilla `smash()`es rocks, the hyena `scout()`s for what is left, the lemur `look_around()`s, the leopard `sprint()`s to the next thing, the tiger `swim()`s, the gazelle `jump()`s over a rock, the hippo `drink()`s the water ahead and the rhino `charge()`s. The newer animals borrow one of these tricks, each with a signature level of its own: the horse and the unicorn gallop, the owl looks around, the butterfly, the ladybird and the parrot fly, the dragon roars, and so on.

**Stage.** A low-poly 3D world for each animal, drawn with three.js; untick "3D" for the flat 2D stage (also used automatically where WebGL is missing). Levels with several worlds show World 1, World 2... buttons: the program must solve every world, which is what makes `if` worth learning. While a program runs, the call stack shows under the stage as nested burrows, one per function that is still running. When tasks or threads run at the same time, each gets a lane under the stage on a simulated clock (steps at the same tick play together), and the timeline slider jumps to any moment of the run. After each run the animal shows how it feels (proud, happy, puzzled, oops, confused, dizzy) with a short, kind message.

**Looks.** The horse and the unicorn have more than one look, picked in the menu beside the animal (3D only) and remembered for each player: Cocoa, Fjord, Patches and Barn owl (a horse with an owl's wings, which open while it moves) for the horse, Coral and Frost for the unicorn. Only the picture changes; the tricks, sounds and levels stay the same. The list is in `web/breeds.js`, the models in `web/pony-models.js`.

**Animal style.** In 3D the animals are drawn as cartoons, or with "Movie" as shiny ones in a warm, filmic light. An animal folder can bring its own painting (`art.png`), shown as a cardboard cut-out instead.

**Export.** Settings → Export records how the 3D animal moves as a JSON clip ([docs/animation-export.md](docs/animation-export.md)).

**Fun.** Every step, turn, grab and bump has its own little sound, made on the spot in the browser (no sound files, works offline); grabbing several items in a row climbs a tune and shows "+1 🍌" and "×3!". Solving a level pops the stars in one by one and throws confetti (with the level's own animal and items for three stars), and solving several levels in one sitting gets a "🔥 3 levels solved!" banner. Tap the animal when nothing is running and it giggles and hops; every tenth tap it does a secret dance. The paw button next to the animal picker plays the chosen animal's own voice, a lion's roar, a cat's meow, a whale's song, made on the spot like the other sounds and a little different every time; a program's `roar()` plays it too. The 🎵 button (or "Sounds" in Look and feel) turns the sounds off (in a class, the teacher can decide for everyone); "less motion" turns the confetti off. Nothing of this is saved or changes the stars.

**Languages.** English and Slovak: the language menu switches the page, block labels, level titles, hints and every engine message. Python keywords and commands (`for`, `step`) stay English. The CLI takes `--lang sk` (or `CODEZOO_LANG=sk`).

**Players and grown-ups.** Each child picks their picture; stars and progress are saved per player. "Just try it" plays without saving. The Grown-ups button opens a gate (a sum in words, plus a PIN if one is set) with the daily time limit, private mode, a learning report per player (each idea of the course in course order, as not yet, met, practised or mastered), export and remove.

**After a run.** "Make a storybook" turns the run into printable picture pages (type a title and your own line on each page, then print); "Save this run" downloads it as a `.run.json` file for `codezoo replay` and `codezoo story export`. An uncaught error shows where it happened, from the outside in, like Python's traceback.

**My zoo.** Every solved level is a medal on the shelf, bronze, silver or gold by its stars (`web/medals.js`). Every finished module puts a 3D thing of its own into the animal's meadow (a ball, a carousel, a windmill, a rocket...), and so do the first level, 10/30/60/100 stars and the cards played away from the screen. A tap plays with it and the animal joins in; it can be dragged about and put away again (`web/rewards.js`). The editor is in 3D also when the playground is 2D, then with the least detail for slower computers; its 2D button switches to a flat meadow (kept in this browser), where the brush opens the simple 3D world to paint in, and a hint offers it when the pictures come slowly. The 2D playground shows a picture of the animal as it was dressed and painted (`web/portrait.js`). Every animal can be dressed (hats, a crown, glasses, a scarf, a medal, a cape: one for each place, more things in the zoo unlock more) and painted (pick a colour, tap a part of it). A crayon, a brush, a pencil and a spray can draw right on the animal (`web/bodypaint.js`), or on the butterfly wings and the cape, there on both sides at once (`web/drawing.js`). Each player has a look for each animal, and it shows on the stage. "My zoo" fills the window like an editor: choose any animal, turn, tilt and zoom it, undo and redo, or let 🎲 pick a look. The clothes fit any animal by themselves: `web/wardrobe.js` measures its head, eyes and body. Printable unplugged cards (one per module and animal) carry a word code and a QR code: type the code, or scan the card where the browser can read QR codes (the picture never leaves the device), to get the card's sticker and open its level. After three failed tries on a level, CodeZoo offers an easier level that practises the same idea (the level's main idea first), or, when the idea is new, one it builds on (a first recursion level offers practice with functions); the child can still pick any level.

**Python release.** The menu next to the animal picks the Python release a program is written for (default: the newest this computer's Python reads). Syntax and builtins from a newer release are refused with the release that brought them. Release-island levels (3.12–3.15) show their release, and a lock where this computer can't read it.

**Level editor** ([not in this release](#not-in-this-release)). `editor.html` (the "Level editor" link): paint one or more worlds, choose the goal (collect, reach, say, print, a file's text, optionally "done by tick N"), give answers for `input()` and files for `open()`, add Slovak title and hints, and "Test the level" asks the engine to check it like `codezoo levels validate`. Then play it, copy a share link (the level travels inside the link, nothing is uploaded; it is checked again and runs only in the zoo's interpreter), keep it in this browser's "My levels", or download the level JSON and solution file.

**Where data lives.** Only on this computer, as JSON files: `%APPDATA%\CodeZoo` on Windows, `~/Library/Application Support/CodeZoo` on macOS, `~/.local/share/codezoo` on Linux. Set `CODEZOO_HOME` or use `codezoo serve --data-dir PATH` to keep it elsewhere (for example a separate folder per classroom).

## Classroom hub

For a class or a workshop: the teacher's computer runs CodeZoo on the local network, and children join from their tablets or laptops with a class code and a picture. No cloud, no accounts, nothing sent to the internet; see [docs/classroom-privacy.md](docs/classroom-privacy.md) for what is stored.

```bash
uv run codezoo class new "Saturday club" --type workshop
```

```bash
uv run codezoo class serve "Saturday club"
```

`serve` prints the address children open and the teacher's screen address, and opens the teacher's screen. It shows the class code in big letters and a QR code: children scan it with the tablet's own camera app (it holds the address and the code), or open the address and type the code.

- **Two types.** A *workshop* is one session: children pick any of the 42 animals as their picture (several may pick the same one) and may type a first name (without one they're called "Cat", "Cat 2"…), and ending it deletes its data. A *class* meets regularly: the teacher adds the players (`codezoo class add-player NAME CHILD --picture owl`, or on the teacher's screen), children pick themselves from the list, and the data stays. The type only sets the defaults; every setting can be changed.
- **Starts paused.** When the hub starts, children who join wait on a "Getting ready…" screen while you pick today's levels and settings; "Start the lesson" lets everyone play.
- **Stage view.** Tick 2D, 3D or both on the teacher's screen: with one ticked, every child's device uses it (2D only helps slow tablets); with both, each child can switch.
- **Sounds.** Tick 🎵 On, 🔇 Off or both on the teacher's screen: with one ticked, every child's device follows it and the 🎵 button is hidden (Off keeps a room of tablets quiet); with both, each child can switch.
- **Colours.** Tick ☀️ Light, 🌙 Dark or both the same way: with one ticked, every child's device uses it; with both, each child can switch with the ☀️/🌙 button.
- **Which blocks.** Tick the Blocks bar's filters children may use (only needed, this level's blocks, used till now, all): with one ticked, the switch is hidden and every child gets that one.
- **Per child.** The class's stage view and language are the default; in the players table you can give one child their own (for example 2D on an old tablet, or English for a guest).
- **Class language.** On the teacher's screen (or `codezoo class new --class-lang sk`) the teacher can pick the language children's devices open in; the QR code and the shared link carry it (`&lang=sk`). A child can still switch, and the language menus show a flag before each language.
- **Teacher's screen.** Who joined, stars per module, who is stuck (3 or more tries on an unsolved level), minutes today, a class concept report, the most common mistakes and which levels were tried and solved. "Pause everyone" shows an "Eyes on the teacher!" screen on every device and stops runs. "Today's levels" picks levels: once saved, children see only those ("Only these levels", on by default); untick it to show the picks first under "⭐ Today" with every other level after them. "New code" locks out the old code.
- **Sharing inside the class.** After a run, a child can press "Share with the class". Classmates see it under "Our class" only after the teacher says yes; a child can ask the teacher to look at a share, which hides it until then. "On the projector" shows a shared program big.
- **The class's own levels.** Add levels on the teacher's screen (the level and solution files), or with `codezoo class add-level CLASS LEVEL.json`. They are checked like `levels validate` first, then can be picked for today.
- **Progress to and from home.** "Take my progress home" saves a child's progress to a file; at home it loads in the Grown-ups area ("Load a player from a file") or with `codezoo profile import`. "Bring my progress from home" does the reverse in a workshop. "Save the whole class to a file" (or `codezoo class export`) keeps every player.

## Offline browser version

```bash
uv run codezoo build-web site/
```

Writes a static site to `site/`: the same web client, with the engine running in the browser (Pyodide 0.29.5, Python 3.13, in a web worker) instead of `codezoo serve`. A service worker keeps every file, and Pyodide after its first load, so it then works with no network; players' progress lives in the browser (IndexedDB). Put the folder on any static host (GitHub Pages, Cloudflare Pages), or try it with `python -m http.server --directory site`. `--pyodide URL` loads Pyodide from somewhere else (for example a copy next to the page). Release islands newer than Pyodide's Python show as locked there.

The site carries the natural voices too: the Slovak and English voices of this computer's CodeZoo folder (fetched first if they aren't there yet) and their engine, about 160 MB in all. A device loads them the first time it speaks, not on its first visit, and keeps them; meanwhile, and in browsers too old for them, it uses its own voice. `--no-voices` builds the smaller site without them.

### Publishing it

The workflow "Pilot builds" builds this version on every push to `main` and puts it on GitHub Pages. It has to be switched on once, in the repository on github.com:

1. *Settings → Pages → Build and deployment → Source:* **GitHub Actions**.
2. *Settings → Secrets and variables → Actions → Variables → New repository variable:* name `CODEZOO_PAGES`, value `true`.
3. *Actions → Pilot builds → Run workflow* (or push to `main`). The job "family-site" shows the address when it is done.

## Typing Python

Press ✏️ in the Python pane and type. A small list at the cursor suggests what fits there: `st` offers `step(1)`, and so does the block's own word (in Slovak `kr`, for "krok"). It has only this level's commands and the names in the program itself. Tab or a tap puts the suggestion in, with the part to change selected; Esc closes the list, Ctrl+Space opens it. A new line keeps its indent, and goes deeper after a colon.

## Building with commands

For children who can't or don't want to drag blocks: they can say what to do, with the [voice plugin](#plugins). With the microphone on, every block shows its line number, and an orange mark shows where the next block goes.

| Say | Slovak | What happens |
| --- | --- | --- |
| `step 3`, `left`, `right`, `grab`, `repeat 4` | `krok 3`, `vľavo`, `vpravo`, `chyť`, `opakuj 4` | The block goes in at the mark; after `repeat` the mark is inside the loop. `add`, `add block`, `insert` or `insert block` (`pridaj`, `pridaj blok`, `vlož`, `vlož blok`) before it mean the same |
| `if blocked`, `while not here`, `else` | `ak je prekážka`, `kým nie je niečo tu`, `inak` | An `if` or `while` with its question (`blocked`, `here`, `ahead`, `guard`, with `not` before them); after `else` the next block goes into the other part, and an `if` without one gets it |
| `say`, `jump`, `fly 2` | `povedz`, `skoč`, `leť 2` | `say` with “Yum!”, to be changed by hand; the animal's own tricks |
| `go after 2` | `choď za 2` | The next block goes after block 2 |
| `inside`, `outside` | `dnu`, `von` | The mark goes into the loop, or out of it |
| `move 2 after 5`, `move 2 into 5` | `presuň 2 za 5`, `presuň 2 do 5` | Moves the block, with what is in it |
| `change 2 to 4`, `delete 3` | `zmeň 2 na 4`, `vymaž 3` | |
| `undo`, `redo` | `späť` (or `vráť zmenu`), `vráť naspäť` | Takes back the last change, or does it again; also ↩️ and ↪️ in the Blocks bar. `redo` is a whole sentence only |
| `mode menu`, `mode program` | `mode menu`, `mode program` | What the sentences are for: the top bar, or the program |
| `change the text` (or `change the name`) | `zmeň text` (`zmeň názov`) | For the picked line, or the current one, when it has a text or a name: then say the text, or type it. `cancel writing` (`zruš písanie`) leaves it as it was. Whole sentences only |
| `scroll up`, `down`, `left`, `right` | `posuň hore`, `dole`, `naľavo`, `napravo` | Moves the open menu, or else the blocks, the code or the console. Whole sentences only |
| `number 3` | `číslo 3` | In the menu mode the menus have small numbers, also inside an open menu; in the program, `show numbers` (`ukáž čísla`) puts them on every button |
| `choose a level` | `vyber level` | Opens the level list with a number on each level, one chapter at a time. The animal, its look and the language open the same way from their numbers in the menu mode |
| `take a break`, `listen` | `oddýchni si`, `počúvaj` | Until `listen`, nothing said is done; the microphone stays on. With whole sentences only |
| `run`, `stop`, `help` | `spusti`, `stoj`, `pomoc` | `stop` a second time goes back to the start; `help` lists the words (word by word it is `blocks`, `bloky`) |

A command can also come word by word ("move" … "2" … "5"); CodeZoo asks for what is missing. Only blocks the level has are added; the other blocks (variables, functions and the rest) still need the palette.

**Spoken answers.** CodeZoo also says aloud what it did (“step 3”). “Spoken answers” in the 🎤 menu turns that off for this browser; Sounds off silences it too. The microphone waits while CodeZoo speaks.

**What the microphone is doing** stands with the answers in the corner of the playground, off the board (on a narrow screen without the playground, beside the blocks); what can be said is in 📖🎤 beside the blocks' 📖. The sign: 👂 Listening, 🗣️ I hear you, 💭 Thinking, ❓ Say it again, 💤 Taking a break. A tap on it starts or ends a break. What is said while an earlier sentence is still being worked out waits its turn (up to three). While the game itself is talking, only `stop` counts: it silences the game, and stops a walking animal.

**How a child speaks** can be set per player in the Grown-ups area, once voice commands are on there: slowly, with pauses inside a sentence (it then also takes longer until a finished sentence is done); a soft voice or a noisy room; and how often to ask “Which number?” when not sure. It stays in this browser and goes with the player. The numbers behind it (`profile.js` in mse-voicekit) are starting values, not yet tried with children.

**When a command is misunderstood**, [How to report a voice problem](docs/report-voice-commands-problem.md) ([slovensky](docs/report-voice-commands-problem.sk.md)) shows how to make a video of it without the child's voice or name.

### Other words and aliases

Every voice action with its command and its aliases, in English and Slovak, can be written to a file, changed and read back:

```bash
uv run codezoo voice-phrases export phrases.csv
```

```bash
uv run codezoo voice-phrases import phrases.csv --dry-run
```

The first way of saying an action is the one CodeZoo shows; aliases follow, separated by `|`. Words in braces (`{n}`, `{line}`) are slots and stay. Without `--dry-run` the import changes `web/voice-phrases.js`. It refuses a sentence that would mean two things. `phrases.json` gives JSON instead. The words taught one at a time on the voice plugin's teach page are a list of their own.

## Plugins

Other packages can add commands and pages to CodeZoo. It finds them by itself when both are installed; `codezoo plugins` lists them. The idea is from Simon Willison's [LLM](https://github.com/simonw/llm), with the same library, [pluggy](https://pluggy.readthedocs.io/).

The first one is **[mse-voicekit](packages/mse-voicekit/README.md)**, in this repository: private speech recognition in the browser, for any app. In CodeZoo a child can build programs by speaking (see [Building with commands](#building-with-commands)). The words work at once, with ready-made examples from CodeZoo's own voices; a word that isn't understood well can be taught in the child's own voice. It is an experiment: a grown-up turns it on per player in the Grown-ups area.

```bash
uv run --group voice codezoo voice-commands download
```

```bash
uv run --group voice codezoo serve --open
```

The second is **[mse-mediakit](packages/mse-mediakit/README.md)**, which always comes with CodeZoo: it records the whole page with its sounds as a video, saved on this computer (Chrome and Edge on a computer). Turn it on in the voice and recording menu, beside the sounds button. The teacher's "Look" at a child's screen on the classroom hub uses it too.

A plugin can do two things (`mse_codezoo/plugins.py` says how): add commands with `register_commands(cli)`, and add web files with `register_web(register)`, which are served under `/plugins/<name>/` and copied into the offline browser version. A plugin that fails is left out with a message. Plugins can run any code: install only those you trust. `CODEZOO_LOAD_PLUGINS=""` starts without any, `CODEZOO_LOAD_PLUGINS=name` loads only that one. The classroom hub loads none.

## Pilots and accessibility

Everything for running a pilot with children is in [docs/pilot/](docs/pilot/README.md): parent letter and consent form (English, Slovak), facilitator guide, observation sheet, device checklist and the teacher app guide.

- **Pilot recording is opt-in.** A grown-up ticks "Take part in a pilot" in the Grown-ups area (or the teacher on the teacher's screen, or `codezoo parent set --pilot`). Only then does CodeZoo record, on this computer, what the pilot metrics need, and never in private mode. Players of modules 1–5 get 3 short questions before and after the module (the same ones, to measure learning; never scored in front of them), and once a day a "Would you like to play again?" smiley row after a solved level.
- **Export with consent.** "Export pilot data" lists what the file holds and saves it only after "I agree": a random pilot id and an age band per player, tries, stars and hints per level, right answers before and after, minutes to the first star, errors and smileys. No names, pictures, programs or typed text, and nothing is ever sent. `codezoo pilot report FILES...` merges the files into the pilot metrics with their targets.
- **Device check.** `check.html` tests a device in about 10 seconds: engine start, a level run, the 3D stage's frame rate, storage, and the hub. It offers the 2D stage when 3D is slow.
- **Look and feel.** The "Aa" button: colours (as the device, light or dark; the ☀️/🌙 button next to it switches them too), text size, easy-to-read text, high contrast, less motion, and big targets (bigger blocks and buttons; tap a palette block to add it to the end of the program). A screen reader hears the world described in words, and results, hints and errors as they happen. Blocks can be used with the keyboard (Blockly 13's built-in keyboard navigation).
- **No installing.** Families: `codezoo build-web site/ --pyodide-dir node_modules/pyodide` puts Pyodide inside the site, so it loads nothing from a CDN; the "Pilot builds" workflow publishes it on GitHub Pages once Pages is on and the repository variable `CODEZOO_PAGES` is `true`. Teachers: `CodeZoo-Teacher.exe` (from the same workflow, or `scripts/build_teacher_app.py`) runs `codezoo teacher`, which asks for the class and starts the hub; it is not code-signed yet.

## Cub mode (ages 6–8) and read aloud

An easier start for younger children, on the same screen as the main course. A grown-up turns it on per player: "Cub mode" when adding a player, the switch in the Grown-ups area, the teacher's screen (per child, or "New players start in Cub mode" for the class), or `codezoo profile add NAME --cub` / `codezoo profile cub NAME --on|--off`. `codezoo serve --cub` puts every player (and the guest) in Cub mode while it runs, without changing anyone's setting.

- **Its own levels.** Five modules of small, gentle levels that the main course doesn't repeat: steps and turns (6), repeat (8), look, then grab (2), tricks (3) and a story (1). Each module starts with building a program to reach the food, then fixing one with a wrong block. They are in the normal level list; each has a 👪 hint for the grown-up beside the child.
- **Read aloud.** Goals, hints, results, feelings and tapped blocks. Always on in Cub mode (with a mute button); for everyone else it's "Read aloud" in Look and feel. Without a voice for the language nothing is read, and Look and feel says so. The animal's `say("...")` is spoken too, a little higher.
- **Natural voices.** Nothing to set up: the first time `codezoo serve` or the classroom hub starts, it fetches a Slovak and an English Piper voice (`sk_SK-lili-medium`, `en_US-ljspeech-medium`; about 126 MB, once, checked file by file) into the CodeZoo folder, in the background. That computer hands the voice to the page and the browser speaks with it itself, on any system: nothing is installed on the children's devices, and in a class the tablets get the voice from the teacher's computer, not from the internet. `codezoo voices download` fetches the voices ahead of time; `--no-voice-download` skips the fetch. The first time, a device loads the voice (about 60 MB, plus the 34 MB engine) and keeps it; meanwhile, and in browsers older than Chrome/Edge 91, Firefox 89 or Safari 16.4, the device's own voice speaks. `--device-voice` (on `serve`, `class serve` and `teacher`) keeps every device on its own voice. How to add voices and which ones: [mse_codezoo/web/voices/README.md](mse_codezoo/web/voices/README.md).
- **Moving on.** When every cub level is solved, the Grown-ups area asks "Ready for the main course?". Nothing is said to the child, and there is no age rule.

## Not in this release

The first release has the Learn mode only. **Levels** (the level editor) and **Game** (game mode, below) are built but not tested enough by hand, so the pages, the offline site and the class hub don't show them. To work on them, turn them on:

```bash
CODEZOO_EXTRA_MODES=1 uv run codezoo serve --open
```

In PowerShell: `$env:CODEZOO_EXTRA_MODES = "1"` first. The same switch works for `codezoo class serve` and `codezoo build-web`.

## Make a game (game mode)

[Not in this release](#not-in-this-release).

The program writes the rules of a world, then you play it live with the arrow keys or the on-screen buttons. Start the local web UI:

```bash
uv run codezoo serve --open
```

Then click "Make a game" in the top bar, or open the game page directly:

```text
http://localhost:8765/game.html
```

Pick a game (`?game=collect-guard` in the address opens one), change its code, press ▶ Play, and play with the arrow keys; Stop ends the game, "Start code again" brings back the game's own code. On a classroom hub (`codezoo class serve`) children open "Make a game" the same way, and the teacher's "Pause everyone" pauses games too. In the offline build (`codezoo build-web site/`) it is `site/game.html`.

The program runs once to set up; then the game calls its handlers on every tick: `on_key(key)`, `on_tick()`, `on_item(item)` and `on_touch(critter)`. Critters are your own classes built on `Critter` (`class Guard(Critter)` with an `on_tick(self)` that uses `self.step()`, `self.turn_around()`, `self.wall_ahead()`). Programs also get `score.add(1)`, `win()`, `lose()`, `go("left")`, `where()`, `ticks()` and `critters()`. Bumps don't crash a game, and a loop that runs forever ends it with a kind message instead of freezing it. Games are JSON files in `mse_codezoo/content/games/`. Your changes to a game's code stay in this browser. Play on the 3D stage (the zoo's animals, a crocodile guard, ghosts and beetles as critters) or the flat 2D board; the switch above the stage is remembered in this browser, and devices without WebGL use 2D. It works on a classroom hub and in the offline build too.

**Make your own game, alone.** Four template games, each with one core rule: collect ("Bananas and the guard"), dodge ("Dodge the bees"), chase ("Catch the frogs") and maze ("The ghost maze"). Each one has **lesson rounds** on the right ("Make it in rounds"): move with the keys, collect and score, a critter that walks, the critter catches you, and "make it more fun" with a **twist card** (speed-up, a second critter, a power-up, a secret door). A round is ticked off when your code has what it asks for; "Show me how" gives the code for the round you are on, and "Start the rounds from a nearly empty game" begins from scratch. The **design card** asks for "My game in one sentence", "How do I win?" and "How do I lose?". **Test my game** lets bot animals play your game a few dozen times and says, kindly, how it went: "Nobody could win: the critters caught 25 of 30 bots. Maybe they are too fast?", "Every bot won in about 4 ticks: too easy?", "No one can reach the banana at (4, 0)", or the line where the game broke.

**Edit the world and share it.** "Edit the world" turns the board into an editor: ground, stones, items, water, trees, the start square, and **objects**: put a "Guard" on a square and the game makes one with your `class Guard(Critter)` there when it starts. Programs can also **build with code**: `build.block(x, y, "stone")` (or water, a tree, ice, a bridge), `build.clear(x, y)`, `build.item(x, y)` and `build.what(x, y)`, so loops make walls and a handler can open a secret door. Worlds can also have **doors, switches and power-ups** of their own: a closed door blocks like a stone, stepping on a switch opens or closes its doors and calls `on_switch(name)`, and a power-up calls `on_power()` (without one, the critters freeze for 20 ticks); code uses `door("gate").open()`. Games play sounds (🎵 turns them off), and programs add their own with `sound("ding")`. **Which handler fired?** under the code shows a row per tick and a column per handler, with what each one changed. "Share as a link" copies a `game.html#play=...` link that carries the game, your code and your design card (nothing is uploaded). On a classroom hub, "Share with the class" sends it to the teacher, who sees the design card and the code and says yes or no; approved games show under "Games from the class", and on the teacher's screen "On the projector" has "Play this game".

**Play together (classroom hub only).** "Play together" opens a world with your game for up to 4 animals; classmates join it from the list and the one who opened it starts the game for everyone. The hub runs the game: each tick takes every player's keys in the order they joined (input lockstep on the deterministic engine) and pushes the result to every device (server-sent events), so all screens show the same world. Handlers act on the animal whose keys they handle: `player()` says which one (1 to 4) and `animals()` where all of them are; the score is the team's, and with the "caught" rule a caught animal goes back to its start. Shared worlds play on the 3D stage too, each animal on a ring in its player's colour. There is no chat, only six emoji. The teacher's pause stops every shared world, and ending the class closes them. The offline build has no playing together.

## Play in the terminal

For adult beginners (and anyone who prefers a text editor): each level gets a `.py` file; edit it, save, and watch the monkey on a coloured character grid.

```bash
uv run codezoo play --profile Ema
```

Keys: `r` run, `e` open the file in `$EDITOR` and run it, `w` rerun every time the file is saved, `h` next hint, `n`/`p` next or previous level, `l` level list, `1`-`9` pick a world, `q` quit. Without `--level` it starts at the player's first unsolved level; the daily limit from `codezoo parent set` applies.

## Try it

Look at a level, then check a program for it. [playground/](playground/README.md) has an example for every level, plus `oops/` programs that show the error messages.

```bash
uv run codezoo levels show m01-l01
```

```bash
uv run codezoo check m01-l01 playground/m01-l01.py
```

```bash
uv run codezoo run m01-l03 playground/m01-l03.py --trace
```

## Commands

`codezoo --help` lists the commands in the same groups as below; `codezoo COMMAND --help` shows each one's options. Every command takes `--lang en|sk` before its name (`codezoo --lang sk check ...`, or set `CODEZOO_LANG`).

`LEVEL` is a level id (`m01-l01`) or a path to a level `.json` file. A program may `import` helper files that sit next to it (your own `tricks.py`), and the files a level brings with it.

### Play and learn

- `codezoo play`: Terminal game: edit a `.py` file, run it, watch the grid. `--level ID`, `--profile NAME`, `--dir PATH`, `--speed 1-5`, `--no-color`. Main course only; Cub mode is in the browser
- `codezoo serve`: Local web UI with stage, blocks and code; game mode is at `/game.html` ("Make a game"). `--open`, `--port 8765`, `--forced` (stop a `codezoo serve` already on this port), `--host 127.0.0.1`, `--level m02-l04` (start at this level), `--cub` (Cub mode for everyone while it runs), `--data-dir PATH`, `--device-voice` (each device's own voice, not the natural one), `--no-voice-download`, `--verbose`. All of them are explained under [Web UI](#web-ui)
- `codezoo run LEVEL PROGRAM`: Runs a program in a level. `--trace` shows every step and the grid, `--json`, `--animal NAME`, `--save RUN.json` keeps the run for `replay` and `story export`
- `codezoo check LEVEL PROGRAM`: Goal, stars and a hint; exit code 0 only when solved. `--animal NAME`, `--profile NAME` saves the result
- `codezoo replay RUN`: Replays a saved run on the terminal grid. `--speed 1-5`, `--no-color`

`run` and `check` also take `--python 3.11`…`3.15` to run a program as written for that Python release.

### Print and share

- `codezoo story export RUN`: A printable storybook of a saved run. `-o story.html`
- `codezoo cards print`: Printable unplugged cards with word codes and QR codes. `--animal NAME`, `-o cards.html`
- `codezoo cards unlock CODE`: Unlocks a card's sticker. `--profile NAME`
- `codezoo graduate PROGRAM`: A plain `.py` that runs in normal Python: the zoo's commands become stand-ins that print. `-o OUT.py`, `--run`

### At home (grown-ups)

- `codezoo profile list`: Players on this computer, with their stars (and Cub mode)
- `codezoo profile add NAME`: Adds a player. `--picture fox`; `--cub` starts them in Cub mode (ages 6–8)
- `codezoo profile cub NAME`: Cub mode on or off for a player. `--on` / `--off`
- `codezoo profile export NAME`: Saves a player's progress to a file, for another computer. `-o FILE`
- `codezoo profile import FILE`: Loads a player from such a file, also one brought home from a class
- `codezoo profile remove NAME`: Removes a player and their progress. `--yes`
- `codezoo parent show`: The grown-up settings
- `codezoo parent set`: `--daily-minutes N` (0 = no limit), `--private/--no-private`, `--pilot/--no-pilot`
- `codezoo parent pin`: Sets or changes the grown-up PIN; `--clear` removes it
- `codezoo parent report NAME`: What a player has learned so far

- `codezoo voices list`: The natural voices in the CodeZoo folder, and the ones still to fetch
- `codezoo voices download`: Fetches the natural voices now (serve and the hub do it on their first start). `--lang sk|en`

When a PIN is set, `profile cub`, `profile remove`, `parent set`, `parent pin`, `parent report` and `pilot export` ask for it.

### In the classroom

- `codezoo teacher`: Asks which class to open (or makes one) and starts the hub: what the teacher app runs. `--port 8765`, `--device-voice`, `--no-voice-download`
- `codezoo class new NAME`: A workshop or a class. `--type workshop|class` sets the defaults; `--names/--no-names`, `--roster/--no-roster`, `--delete-at-end/--keep`, `--class-lang en|sk` (the language children's devices open in)
- `codezoo class serve NAME`: Runs the classroom hub on the local network and opens the teacher's screen. `--host 0.0.0.0`, `--port 8765`, `--open/--no-open`, `--device-voice`, `--no-voice-download`
- `codezoo class list`: Classes and workshops on this computer
- `codezoo class add-player NAME PLAYER`: Adds a player to a class's list. `--picture cat` (any animal), `--cub`
- `codezoo class add-level NAME LEVEL`: Adds your own level (from the level editor) to a class. `--solution FILE`
- `codezoo class export NAME`: Saves the whole class to one file. `-o FILE`
- `codezoo class delete NAME`: Deletes a class and all its players' progress. `--yes`
- `codezoo pilot export`: This computer's pilot data, anonymised (recording is on with `parent set --pilot`). `-o FILE`
- `codezoo pilot report FILES...`: Merges pilot exports into the pilot metrics with their targets. `-o report.md`

`codezoo class --data-dir PATH ...` keeps the classes somewhere other than the user-data folder.

### Make content

- `codezoo levels list`: Bundled levels
- `codezoo levels show LEVEL`: One level: goal, star rules, blocks, grid and hints. `--animal NAME`; `--solution` adds the reference solution
- `codezoo levels validate`: Checks level files (and the concept map they name their ideas from) and that each reference solution earns every star (islands newer than this Python are skipped). `--all` or `PATHS...`
- `codezoo world new ANIMAL`: Scaffolds `SPEC.md`, `pack.json` and a first level for a new animal. `--content DIR`
- `codezoo blocks PROGRAM`: Block outline with each block's lines and node id
- `codezoo translations export FILE`: Every English text with its Slovak translation (engine messages, web interface, concept names, level titles and hints, animal and item names with plural forms, games, concept checks), as CSV for a spreadsheet or XLIFF 1.2 for a translator's CAT tool (from the file ending `.xlf`/`.xliff`, or `--format`). Each row has a note on where the text appears and what must stay (placeholders like `{animal}` and `{B}`, Python words). `--lang`, `--area`
- `codezoo translations import FILE`: Reads the translator's review back: in the CSV the `reviewed` column, or else a `translation` cell fixed in place, or the changed targets of the XLIFF. Each change goes into its own file (level, pack, `locale/sk.json`, `web/i18n.js`, games, checks), touching nothing else; a text that lost a placeholder is refused. Prints the translator's comments. `--dry-run`
- `codezoo voice-phrases export FILE`, `codezoo voice-phrases import FILE`: What to say for each voice action, with aliases, as CSV or JSON ([Other words and aliases](#other-words-and-aliases)).
- `codezoo icons export FOLDER`: Every block icon as an SVG file for a designer (24×24 grid, drawn in the icon's colour), with `preview.html` (all icons on their block colours, at block size and large), `icons.json` (which block each file belongs to, and the icon's colour, which can be changed there) and `README.txt` (how to draw them).
- `codezoo icons import FOLDER`: Reads the designer's SVG files and the colours in `icons.json` back into `web/block-icons.js`. Only plain shapes are kept (path, circle, rect, line…) with their flat colours, whether set as attributes, in `style="…"` or as Illustrator's `.class` rules; gradients, editor data, text, images and scripts are left out, files with a DOCTYPE are refused, and a drawing on another grid is scaled to 24×24. `--dry-run`

### For developers

- `codezoo schema`: JSON Schema of the program model (IR), the contract with the web client. `-o FILE`
- `codezoo plugins`: Lists the installed [plugins](#plugins)
- `codezoo build-web OUT`: The offline browser version as static files. `--pyodide URL`; `--pyodide-dir DIR` copies Pyodide into the site. The natural voices go in too (about 160 MB); `--no-voices` leaves them out

## Supported Python (phase 4)

Phase 2: calls, variables, `=` and `+=`-style updates, `for` and `while` loops, `if`/`elif`/`else`, comparisons (also chained, `is`, `in`), `and`/`or`/`not`, `x if c else y`, `+ - * / // % **`, numbers, text, `True`/`False`/`None`, f-strings (with `!r` and format specs), indexing and slicing, text methods, comments and `pass`.

Phase 3: `break`/`continue`; `def` with defaults and keyword arguments, `return`, `global`, closures, `import` of helper files, recursion (40 deep); `try`/`except`/`else`/`finally`, `raise`, `assert` with real Python exceptions; lists, tuples, dicts, sets, unpacking, `del`, comprehensions and their methods and builtins.

Phase 4 adds:

- **Comprehensions and generators:** `lambda`, `map`, `filter`, `iter`, `next`, `StopIteration`, generator functions with `yield` (paused and resumed on each `next()`, `.send()`, `yield from` with return values), generator expressions, endless generators and pipelines. Lazy iterators count what they hand out, so an endless one stops at the zoo's limit.
- **Objects:** classes with class and instance attributes, `__init__`, methods, `@property` (and setters), `@classmethod`, `@staticmethod`, inheritance, `super()`, multiple inheritance and `__mro__`, special methods (`__str__`, `__repr__`, `__eq__`, `__lt__`, `__len__`, `__call__`, `__iter__`, `__enter__`/`__exit__`...), your own exceptions, `@dataclass` (defaults, `field()`, `frozen`, `order`, `__post_init__`, `asdict`) and `NamedTuple`. Classes can't define hooks into the interpreter (`__getattribute__`, `__del__`...), and `__class__` and friends stay hidden.
- **Decorators:** functions as values, `*args`/`**kwargs` (in definitions and calls), `nonlocal`, hand-made and stacked decorators, decorators with arguments, class-based decorators, `functools.wraps`, `functools.cache`/`lru_cache`, `reduce`, `partial`.
- **Concurrency:** `async def`, `await`, `asyncio.run`, `sleep`, `create_task`, `gather`, `Lock` (`async with`), `Queue`, `TaskGroup` and `except*`; `threading.Thread`, `Lock` (`with lock:`). Everything runs on a simulated clock, tasks in CPython's own order and threads statement by statement with a seeded scheduler (with or without the GIL), so a race happens the same way every run.
- **First project:** `input()` (answers come from the level), `open()` with `read`/`readline`/`write`, iterating lines, `with` (also several in brackets), `if __name__ == "__main__":`, and the modules `math`, `random` (seeded), `json`, `string`, `time`, `itertools`, `copy`, `dataclasses`, `typing`, `__future__`.
- **Baseline 3.10/3.11:** `match`/`case` (literals, captures, sequences with `*rest`, mappings, classes, `|`, guards, `as`), `X | Y` in `isinstance`, `zip(strict=True)`, exception groups.
- **Release islands:** 3.12 nested f-string quotes, `type` aliases and `[T]` type parameters, `itertools.batched`; 3.13 `copy.replace` and free threading; 3.14 template strings `t"..."` and `except A, B:`; 3.15 `frozendict`, `sentinel`, `[*x for x in xs]` and `lazy import`. Type hints are kept as written and never run (like 3.14's deferred annotations).

Not supported (kept as raw code with a note): `async for`, async generators, `:=`, `raise ... from`, `a = b = ...`, calling a call (`f()()`), `/` in inputs.

## Levels

235 levels: five Cub mode modules (20: Steps and turns 6, Repeat 8, Look then grab 2, Tricks 3, Story 1), and 215 in fifteen modules, the Zoo party and five release islands: 1 Sequences (13), 2 Loops (17), Zoo party (7), 3 Variables (15), 4 Types and text (13), 5 Conditions (15), 6 Loops II (27), 7 Functions (15), 8 Errors and debugging (9), 9 Collections (12), 10 Recursion (11), 11 Comprehensions and generators (12), 12 Objects (9), 13 Decorators (8), 14 Concurrency (8), 15 First real project (6), and the islands baseline 3.10/3.11 (5), 3.12 (3), 3.13 (3), 3.14 (3), 3.15 (4). Every module has debugging levels whose starter program has a bug to fix. Signature levels belong to one animal (every animal has at least one); all other levels can be played by every animal, and `codezoo levels validate --all` checks every reference solution for every animal that can play it. Goals can ask the animal to collect items, avoid some, reach a square, say exact text, build a dam, print lines, leave text in a file, or be done by a tick of the clock. Every level has a Slovak title and hints.

**The concept map.** `mse_codezoo/content/concepts.json` lists the 58 ideas the course teaches, in course order: each with the module that first teaches it, the ideas it builds on (`needs`) and its English and Slovak name (`for` is "for loops", "cykly for"). A level's `"concepts"` name ideas from it, its main idea first. The grown-up report, the teacher's class report and the practice suggestion speak about these ideas, the web page shows their names in the page's language (`GET /api/concepts`), the level editor offers the chosen module's ideas as ticks, and `codezoo translations export` carries their names. `codezoo levels validate` refuses an idea the map doesn't know, a module the course doesn't have, and, in the main course, an idea that a later module teaches (the cub modules and the release islands draw on the whole course). A module's name in `"concepts"` stands for that module's ideas, as older level-editor files wrote it.

## Third-party software

| Component | Version | Licence | Where |
| --- | --- | --- | --- |
| [Blockly](https://github.com/RaspberryPiFoundation/blockly) | 13.3.0 | Apache-2.0 | `mse_codezoo/web/vendor/blockly/` (unchanged copy, see its README and LICENSE) |
| [three.js](https://threejs.org/) | 0.170.0 (r170) | MIT | `mse_codezoo/web/vendor/three/` (unchanged copy, see its README and LICENSE) |
| [Pyodide](https://pyodide.org/) | 0.29.5 | MPL-2.0 | not bundled: the offline build loads it from jsDelivr (or `--pyodide URL`) |
| [ONNX Runtime Web](https://onnxruntime.ai/) | 1.31.1 | MIT | `mse_codezoo/web/vendor/onnxruntime/` (unchanged copy, see its README and LICENSE): runs natural Piper voices in the browser |
| Piper phonemizer for WebAssembly ([espeak-ng](https://github.com/espeak-ng/espeak-ng) + [piper-phonemize](https://github.com/rhasspy/piper-phonemize)) | piper-wasm 1.0.0 | GPL-3.0-or-later (espeak-ng) | `mse_codezoo/web/vendor/piper-phonemize/` (unchanged copy, see its README and COPYING); left out of the offline build |

CodeZoo's own code is licensed under the Apache License 2.0 (see `LICENSE` and `NOTICE`); vendored components keep their own licences. Code shared earlier under the MIT licence stays available under MIT. Because of espeak-ng, CodeZoo together with the vendored phonemizer is a combined program under the GNU GPL version 3 or later: whoever passes it on must offer the complete source under those terms (see `NOTICE`). Voice files have their own licences, in each voice's MODEL_CARD.
