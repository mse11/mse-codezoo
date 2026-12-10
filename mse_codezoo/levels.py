"""Level files and animal packs shipped in ``mse_codezoo/content``.

Standard library only: the engine must stay importable in Pyodide.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from mse_codezoo import concepts as concept_map
from mse_codezoo import ir
from mse_codezoo.goals import PSEUDO_CONCEPTS, goal_errors
from mse_codezoo.i18n import LANGS, current
from mse_codezoo.lang_python import parse
from mse_codezoo.versions import parse_version, readable
from mse_codezoo.world import TERRAIN, TRICKS, Pack, World

CONTENT_DIR = Path(__file__).parent / "content"
LEVELS_DIR = CONTENT_DIR / "levels"
ANIMALS_DIR = CONTENT_DIR / "animals"

REQUIRED_KEYS = ("id", "module", "concepts", "world", "goal")
DEFAULT_ANIMAL = "monkey"
# Cub mode (ages 6-8, phase 7): a cub level is one step of the simplified PRIMM pattern.
# "predict": the reference solution is shown, the child taps where the animal will stop,
# then runs it; "fix": the starter program has one wrong block; "make": build it yourself.
CUB_STEPS = ("predict", "fix", "make")
CUB_PREFIX = "cub-"  # cub levels live in their own modules: "cub-sequences", "cub-loops"
ISLAND_PREFIX = "island-"  # release islands: "island-baseline", "island-3.12"...
# What kind of practice a level is, shown to children and teachers (Level.task):
#   "build":   write the program yourself (the level opens empty)
#   "fix":     the level opens with a program that has a bug: run it, find it, fix it
#   "finish":  the level opens with a program to finish or improve (nothing is wrong yet)
#   "predict": read a program and say what it will do before running it (a cub step)
# A level may name its kind ("task"); else it follows from the level: a cub step's own
# kind, a starter in a level about "debugging" is a bug to fix, any other starter is to
# finish, and no starter is a program to build.
TASKS = ("build", "fix", "finish", "predict")


# `{B}`, `{B.few}`, `{B.many}` in a title or hint: the item on tile B, named by the animal
# that plays, in the current language (`few` and `many` are the plural forms of the pack)
ITEM_PLACEHOLDER = re.compile(r"\{([A-Z])(?:\.(one|few|many))?\}")


def fill_items(text: str, pack: Pack) -> str:
    """Put the animal's own item names into a title or hint: "One {B}" -> "One flower"."""

    def name(match: re.Match[str]) -> str:
        tile, form = match[1], match[2] or "one"
        forms = pack._names().get("items", {}).get(tile)
        if not forms:
            item = pack.item_name(tile)
            forms = {"one": item, "many": item if item.endswith("s") else item + "s"}
        if form == "few":
            return forms.get("few") or forms.get("many") or forms["one"]
        return forms.get(form) or forms["one"]

    filled = ITEM_PLACEHOLDER.sub(name, text)
    if text.startswith("{") and filled:
        filled = filled[0].upper() + filled[1:]
    return filled


class LevelError(Exception):
    """A level or pack cannot be found or loaded."""


@dataclass
class Level:
    id: str
    title: str
    module: str
    concepts: list[str]
    world: dict[str, Any]
    goal: dict[str, Any]
    constraints: dict[str, Any] = field(default_factory=dict)
    hints: list[str] = field(default_factory=list)
    unlocked_blocks: list[str] = field(default_factory=list)
    mode: str = "blocks_only"
    animal: str = DEFAULT_ANIMAL
    starter: str = ""  # program the level opens with (e.g. a broken one to fix)
    variants: list[dict[str, Any]] = field(default_factory=list)  # more worlds to solve
    signature: bool = False  # uses the animal's own tricks, so only that animal plays it
    files: dict[str, str] = field(default_factory=dict)  # helper files: {"tricks": "def ..."}
    i18n: dict[str, dict[str, Any]] = field(default_factory=dict)  # lang -> title, hints
    min_python: tuple[int, int] | None = None  # a release island: "minPython": "3.12"
    cub: str | None = None  # Cub mode step: "predict", "fix" or "make" (CUB_STEPS)
    # a level about the debugger: the page turns the 🐞 switches on when it opens
    debug: bool = False
    # a debugger question: {"line": 13, "name": "a"} asks what `a` holds after line 13 runs
    ask: dict[str, Any] | None = None
    # a prompt for the grown-up beside a cub ("Ask: where will it stop?"); the cub step's
    # own prompt when a level has none (game.py coplay_text)
    coplay: str = ""
    task_named: str | None = None  # the level's own "task" (TASKS); see the task property
    path: Path | None = None

    @property
    def task(self) -> str:
        """The kind of practice: "build", "fix", "finish" or "predict" (TASKS)."""
        if self.task_named in TASKS:
            return self.task_named
        if self.cub == "predict":
            return "predict"
        if self.cub == "fix":
            return "fix"
        if not self.starter:
            return "build"
        return "fix" if "debugging" in self.concepts else "finish"

    def _text(self, key: str, default: Any) -> Any:
        return self.i18n.get(current(), {}).get(key) or default

    @property
    def shown_title(self) -> str:
        """The title in the current language, for the level's own animal."""
        return self.title_for(None)

    @property
    def shown_hints(self) -> list[str]:
        return [fill_items(h, load_pack(self.animal)) for h in self._text("hints", self.hints)]

    def title_for(self, animal: str | None) -> str:
        """The title in the current language, with the items of ``animal`` (if it can play
        the level; else of the level's own animal)."""
        name = animal if animal and not self.signature else self.animal
        try:
            pack = load_pack(name)
        except LevelError:
            pack = load_pack(self.animal)
        return fill_items(self._text("title", self.title), pack)

    def worlds(self) -> list[tuple[dict[str, Any], dict[str, Any]]]:
        """(world spec, goal) for the main world and every variant."""
        out = [(self.world, self.goal)]
        for variant in self.variants:
            spec = {key: value for key, value in variant.items() if key != "goal"}
            out.append((spec, variant.get("goal", self.goal)))
        return out

    @classmethod
    def from_dict(cls, data: dict[str, Any], path: Path | None = None) -> Level:
        return cls(
            id=data["id"],
            title=data.get("title", data["id"]),
            module=data["module"],
            # ids from content/concepts.json; a module's name stands for its ideas
            concepts=concept_map.expand(list(data["concepts"])),
            world=data["world"],
            goal=data["goal"],
            constraints=dict(data.get("constraints", {})),
            hints=list(data.get("hints", [])),
            unlocked_blocks=list(data.get("unlockedBlocks", [])),
            mode=data.get("mode", "blocks_only"),
            animal=data.get("animal", DEFAULT_ANIMAL),
            starter=data.get("starter", ""),
            variants=list(data.get("variants", [])),
            signature=bool(data.get("signature", False)),
            files=dict(data.get("files", {})),
            i18n=dict(data.get("i18n", {})),
            min_python=parse_version(data.get("minPython")),
            cub=data.get("cub"),
            debug=data.get("debug") is True,
            ask=data.get("ask") if isinstance(data.get("ask"), dict) else None,
            coplay=str(data.get("coplay", "")),
            task_named=data.get("task") if data.get("task") in TASKS else None,
            path=path,
        )


def _ask_errors(data: dict[str, Any]) -> list[str]:
    """A debugger question: a line of the starter (or the solution) and a variable name."""
    if "ask" not in data:
        return []
    ask = data["ask"]
    line, name = (ask.get("line"), ask.get("name")) if isinstance(ask, dict) else (None, None)
    if not isinstance(line, int) or isinstance(line, bool) or line < 1:
        return ['ask needs "line": a line number from 1']
    if not isinstance(name, str) or not name.isidentifier():
        return ['ask needs "name": the variable to ask about']
    lines = (data.get("starter") or "").splitlines()
    if lines and line > len(lines):
        return [f"ask line {line} is past the starter's last line ({len(lines)})"]
    return []


@dataclass
class LevelReport:
    path: Path
    level_id: str | None = None
    errors: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors


def level_files(root: Path = LEVELS_DIR) -> list[Path]:
    """All level JSON files under ``root``, sorted for stable output."""
    if not root.is_dir():
        return []
    return sorted(root.rglob("*.json"))


def solution_path(level_path: Path) -> Path:
    """``l03.json`` -> ``l03.solution.py`` next to it."""
    return level_path.with_name(f"{level_path.stem}.solution.py")


def _read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise LevelError(f"cannot read {path.name}: {exc}") from None


def load_level(path: Path) -> Level:
    data = _read_json(path)
    if not isinstance(data, dict) or any(key not in data for key in REQUIRED_KEYS):
        raise LevelError(f"{path.name} is not a valid level; run `codezoo levels validate`")
    return Level.from_dict(data, path)


def find_level(ref: str, root: Path = LEVELS_DIR) -> Level:
    """Load a level by file path or by id (``m01-l01``)."""
    path = Path(ref)
    if path.suffix == ".json" and path.is_file():
        return load_level(path)
    for candidate in level_files(root):
        try:
            data = json.loads(candidate.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(data, dict) and data.get("id") == ref:
            return load_level(candidate)
    raise LevelError(f"No level called {ref!r}. Try `codezoo levels list`.")


def load_pack(name: str, root: Path = ANIMALS_DIR) -> Pack:
    path = root / name / "pack.json"
    if not path.is_file():
        raise LevelError(f"No animal pack called {name!r}.")
    data = _read_json(path)
    if not data.get("art"):  # a painting dropped into the folder is used without more ado
        found = art_file(root / name)
        if found is not None:
            data = {**data, "art": found.name}
    return Pack.from_dict(data)


# a painted picture of the animal, in its folder: the first of these that is there
ART_NAMES = ("art.png", "art.webp", "art.svg")


def art_file(folder: Path) -> Path | None:
    return next((folder / name for name in ART_NAMES if (folder / name).is_file()), None)


def validate_level(path: Path) -> LevelReport:
    """Structural checks: JSON shape, world, goal, constraints, reference solution file.

    Running the reference solution is done by ``game.solution_errors``.
    """
    report = LevelReport(path)
    try:
        data = _read_json(path)
    except LevelError as exc:
        report.errors.append(str(exc))
        return report
    return validate_level_data(data, report, has_solution=solution_path(path).is_file())


def validate_level_data(
    data: Any, report: LevelReport | None = None, *, has_solution: bool = True
) -> LevelReport:
    """The structural checks of ``validate_level`` for a level given as data."""
    report = report or LevelReport(Path("level.json"))
    path = report.path
    if not isinstance(data, dict):
        report.errors.append("level must be a JSON object")
        return report
    report.level_id = data.get("id")
    missing = [key for key in REQUIRED_KEYS if key not in data]
    if missing:
        report.errors.append(f"missing keys: {', '.join(missing)}")
    if not has_solution:
        report.errors.append(f"missing reference solution {solution_path(path).name}")
    if missing:
        return report

    report.errors += _concept_errors(data)
    try:
        world = World.from_spec(data["world"])
    except (ValueError, TypeError) as exc:
        report.errors.append(f"world: {exc}")
        world = None
    report.errors += goal_errors(data["goal"], world)

    variants = data.get("variants", [])
    if not isinstance(variants, list):
        report.errors.append("variants must be a list of worlds")
        variants = []
    for number, variant in enumerate(variants, 2):
        if not isinstance(variant, dict):
            report.errors.append(f"variant {number}: must be a world object")
            continue
        try:
            other = World.from_spec(variant)
        except (ValueError, TypeError) as exc:
            report.errors.append(f"variant {number}: {exc}")
            other = None
        errors = goal_errors(variant.get("goal", data["goal"]), other)
        report.errors += [f"variant {number}: {error}" for error in errors]

    translations = data.get("i18n", {})
    hints = data.get("hints", [])
    for lang, text in translations.items() if isinstance(translations, dict) else []:
        if lang not in LANGS:
            report.errors.append(f"i18n: unknown language {lang!r}")
        elif not isinstance(text, dict):
            report.errors.append(f"i18n.{lang} must be an object")
        elif "hints" in text and len(text["hints"]) != len(hints):
            report.errors.append(f"i18n.{lang}.hints must have {len(hints)} hint(s)")

    constraints = data.get("constraints", {})
    max_lines = constraints.get("maxLines")
    if max_lines is not None and (not isinstance(max_lines, int) or max_lines < 1):
        report.errors.append("constraints.maxLines must be a positive whole number")
    unknown = [
        n
        for n in constraints.get("mustUse", [])
        if n not in ir.NODE_TYPES and n not in PSEUDO_CONCEPTS
    ]
    if unknown:
        report.errors.append(f"constraints.mustUse has unknown node types: {', '.join(unknown)}")

    try:
        need = parse_version(data.get("minPython"))
    except ValueError as exc:
        report.errors.append(f"minPython: {exc}")
        need = None
    if need is not None and not readable(need):
        return report  # this computer's Python can't read the island's code

    starter = data.get("starter", "")
    if not isinstance(starter, str):
        report.errors.append("starter must be Python code as text")
    elif starter and not parse(starter).ok:
        report.errors.append("starter is not valid Python")
    report.errors += _cub_errors(data)
    task = data.get("task")
    if task is not None and task not in TASKS:
        report.errors.append(f"task must be one of {', '.join(TASKS)}")
    elif task in ("fix", "finish") and not starter:
        report.errors.append(f'a "{task}" level needs a starter program')
    elif task in ("build", "predict") and starter and not data.get("cub"):
        report.errors.append(f'a "{task}" level opens empty, so it has no starter')
    if "debug" in data and not isinstance(data["debug"], bool):
        report.errors.append("debug must be true or false")
    report.errors += _ask_errors(data)

    animal = data.get("animal", DEFAULT_ANIMAL)
    if not (ANIMALS_DIR / animal / "pack.json").is_file():
        report.errors.append(f"unknown animal {animal!r}")
        return report
    files = data.get("files", {})
    if not isinstance(files, dict) or not all(
        isinstance(k, str) and k.isidentifier() and isinstance(v, str) and parse(v).ok
        for k, v in files.items()
    ):
        report.errors.append('files must map a helper name to valid Python: {"tricks": "..."}')
    if not data.get("signature"):
        # a core level is re-skinned for every animal, so it may use only the shared world
        uses = [
            tile
            for spec in [data["world"], *[v for v in variants if isinstance(v, dict)]]
            for row in _rows(spec)
            for tile in row
            if tile in TERRAIN
        ]
        if uses or any(block in TRICKS for block in data.get("unlockedBlocks", [])):
            report.errors.append(
                'uses terrain or tricks, so it must be a signature level ("signature": true)'
            )
    return report


def _concept_errors(data: dict[str, Any]) -> list[str]:
    """A level's module is one of the course's, and its concepts come from the concept map.

    In the main course a level may use only ideas its own module or an earlier one teaches.
    The cub modules and the release islands draw on ideas from all over the course.
    """
    module, tags = data.get("module"), data.get("concepts")
    if not isinstance(module, str):
        return ["module must be a module name like loops-1"]
    if not isinstance(tags, list) or not all(isinstance(tag, str) for tag in tags):
        return ['concepts must be a list of concept ids like ["for", "range"]']
    errors = []
    place = concept_map.module_index(module)
    if place is None and not module.startswith(CUB_PREFIX):
        known = ", ".join(concept_map.modules())
        errors.append(f"unknown module {module!r}; the course's modules are: {known}")
    unknown = [tag for tag in tags if not concept_map.is_known(tag)
               and tag not in concept_map.modules()]
    if unknown:
        errors.append(
            f"concepts has ids the concept map doesn't know: {', '.join(unknown)} "
            "(see content/concepts.json)"
        )
    if place is not None and not module.startswith(ISLAND_PREFIX):
        for cid in concept_map.expand([tag for tag in tags if tag not in unknown]):
            concept = concept_map.get(cid)
            later = concept_map.module_index(concept.module) if concept else None
            if later is not None and later > place:
                errors.append(
                    f"concept {cid!r} is first taught in module {concept.module!r}, "
                    f"after this level's module {module!r}"
                )
    return errors


def _cub_errors(data: dict[str, Any]) -> list[str]:
    """A cub level names its step and sits in a cub module; only cub levels do."""
    step = data.get("cub")
    in_cub_module = str(data.get("module", "")).startswith(CUB_PREFIX)
    if step is None:
        return [f'a level in a cub module needs "cub": one of {", ".join(CUB_STEPS)}'] * int(
            in_cub_module
        )
    errors = []
    if step not in CUB_STEPS:
        errors.append(f"cub must be one of {', '.join(CUB_STEPS)}")
    if not in_cub_module:
        errors.append(f'a cub level belongs in a module whose name starts with "{CUB_PREFIX}"')
    if step == "fix" and not data.get("starter"):
        errors.append('a "fix" cub level needs a starter program with one wrong block')
    if step == "predict" and data.get("starter"):
        errors.append('a "predict" cub level shows its solution, so it has no starter')
    return errors


def is_cub(level: Level | dict[str, Any]) -> bool:
    module = level.module if isinstance(level, Level) else str(level.get("module", ""))
    return module.startswith(CUB_PREFIX)


def core_animals(level: Level) -> list[str]:
    """Animals that can play ``level``: only its own for a signature level, else all."""
    if level.signature:
        return [level.animal]
    return animal_names()


def animal_names(root: Path = ANIMALS_DIR) -> list[str]:
    names = sorted(p.parent.name for p in root.glob("*/pack.json"))
    return [DEFAULT_ANIMAL, *[n for n in names if n != DEFAULT_ANIMAL]]


def _rows(spec: dict[str, Any]) -> list[str]:
    tiles = spec.get("tiles")
    if isinstance(tiles, str):
        return tiles.split("\n")
    return [row for row in tiles if isinstance(row, str)] if isinstance(tiles, list) else []
