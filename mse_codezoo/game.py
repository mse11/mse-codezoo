"""Play one level: parse the learner's code, run it in the world, check the goal.

A level may have several worlds (``variants``): the program runs in the one being shown,
then quietly in all the others, and the level is solved only when it works everywhere.
That is what makes ``if`` worth learning. Standard library only.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from mse_codezoo import interpreter, ir, versions
from mse_codezoo.feelings import Feeling, feeling
from mse_codezoo.goals import CheckResult, check, goal_met
from mse_codezoo.i18n import t
from mse_codezoo.interpreter import RunResult, Step
from mse_codezoo.lang_python import ParseResult, parse, print_program
from mse_codezoo.levels import Level, core_animals, fill_items, load_pack, solution_path
from mse_codezoo.profiles import Attempt, classify_mistakes
from mse_codezoo.world import FUN_ACTIONS, TRICKS, Pack, World

OnStep = Callable[[Step, World, ParseResult], None]


Modules = dict[str, str]


@dataclass
class LevelRun:
    level: Level
    parsed: ParseResult
    world: World | None = None
    result: RunResult | None = None
    check: CheckResult | None = None
    variant: int = 0  # which world was shown: 0 = the main one
    feeling: Feeling | None = None
    animal: str = ""
    version: tuple[int, int] = versions.DEFAULT
    locked: str | None = None  # why the level can't be played here
    modules: Modules = field(default_factory=dict)  # the helper files it could import
    _helpers: dict[str, ParseResult] = field(default_factory=dict, repr=False)

    def line_of(self, node_id: str | None) -> int | None:
        """The line in the program itself; None for a statement of a helper file."""
        span = self.parsed.positions.get(node_id or "")
        return span.line if span else None

    def helper(self, name: str) -> ParseResult:
        """A helper file read, with the ids the interpreter gave it (_parse_module)."""
        if name not in self._helpers:
            self._helpers[name] = parse(self.modules[name], self.version, id_prefix=f"{name}:")
        return self._helpers[name]

    def helper_place(self, node_id: str | None) -> tuple[str, int] | None:
        """The helper file and the line in it ("tricks", 3); None for the program's own."""
        name, colon, _ = (node_id or "").partition(":")
        if not colon or name not in self.modules:
            return None
        span = self.helper(name).positions.get(node_id or "")
        return (name, span.line) if span else None

    def place_json(self, node_id: str | None) -> dict[str, Any]:
        """``line`` in the program, or ``file`` and ``file_line`` in a helper file."""
        place = self.helper_place(node_id)
        if place is None:
            return {"line": self.line_of(node_id)}
        return {"line": None, "file": place[0], "file_line": place[1]}

    @property
    def error_kind(self) -> str | None:
        if not self.parsed.ok:
            return "syntax"
        if self.result is not None and self.result.error is not None:
            return self.result.error.kind
        return None


def pick_animal(level: Level, animal: str | None) -> str:
    """The animal that plays: the one asked for, unless the level is only for its own."""
    if animal and animal in core_animals(level):
        return animal
    return level.animal


def reskin_program(program: ir.Program, source: Pack, target: Pack) -> ir.Program:
    """The same program for another animal: its command names and item names (in place)."""
    actions = {source.action_name(n): target.action_name(n) for n in source.all_actions()}
    items = {
        source.item_name(tile): target.item_name(tile)
        for tile in source.items
        if tile in target.items
    }
    for node in ir.walk(program):
        if isinstance(node, ir.Call) and node.func in actions:
            node.func = actions[node.func]
        elif isinstance(node, ir.Name) and node.name in actions:
            node.name = actions[node.name]
        elif isinstance(node, ir.Const) and isinstance(node.value, str) and node.value in items:
            node.value = items[node.value]
    return program


def reskin_source(text: str, source: Pack, target: Pack) -> str:
    """Python text for another animal; text that doesn't parse is left as it is."""
    if not text or source.id == target.id:
        return text
    parsed = parse(text)
    if not parsed.ok or parsed.program is None:
        return text
    return print_program(reskin_program(parsed.program, source, target)).text


def reskin_text(text: str, source: Pack, target: Pack, lang: str) -> str:
    """A hint for another animal: command names in it, and the animal's and items' names."""
    if source.id == target.id:
        return text
    for neutral in source.all_actions():
        old, new = source.action_name(neutral), target.action_name(neutral)
        if old != new:
            text = re.sub(rf"\b{re.escape(old)}\(", f"{new}(", text)
    pairs: dict[str, str] = {}
    # the language's own names, then the English ones a program uses in its text
    # (`item_here() == "banana"` stays English in a Slovak hint too)
    for names in dict.fromkeys((lang, "en")):
        src, dst = source.names.get(names, {}), target.names.get(names, {})
        for tile, forms in src.get("items", {}).items():
            other = dst.get("items", {}).get(tile)
            if other:
                for k in ("many", "few", "one"):
                    if k in forms:
                        pairs.setdefault(forms[k], other.get(k, other["one"]))
        if names == lang and src.get("animal") and dst.get("animal"):
            pairs.setdefault(src["animal"], dst["animal"])
    for tile, item in source.items.items():
        if tile in target.items:
            pairs.setdefault(item, target.items[tile])
    for old, new in list(pairs.items()):  # "Banán je hore." -> "Mušľa je hore."
        pairs.setdefault(old[:1].upper() + old[1:], new[:1].upper() + new[1:])
    if not pairs:
        return text
    # one pass, longest first, so a swapped-in name is never swapped again
    words = "|".join(re.escape(old) for old in sorted(pairs, key=len, reverse=True))
    return re.sub(rf"\b(?:{words})\b", lambda m: pairs[m[0]], text)


def level_modules(level: Level, extra: Modules | None = None, pack: Pack | None = None) -> Modules:
    """Helper files a program may ``import``: the level's own (for this animal), then the
    learner's own."""
    own = load_pack(level.animal)
    files = {
        name: reskin_source(text, own, pack) if pack else text for name, text in level.files.items()
    }
    return {**files, **(extra or {})}


def _others_outcome(
    level: Level,
    program: ir.Program,
    pack: Pack,
    shown: int,
    max_steps: int,
    modules: Modules | None = None,
    version: tuple[int, int] | None = None,
    seed: int = 0,
) -> tuple[bool, str] | None:
    """Run the program in every world except the shown one; the first failure wins."""
    worlds = level.worlds()
    if len(worlds) == 1:
        return None
    for number, (spec, goal) in enumerate(worlds):
        if number == shown:
            continue
        world = World.from_spec(spec, pack)
        result = interpreter.run(
            program, max_steps=max_steps, modules=modules, world=world, version=version, seed=seed
        )
        world.printed = result.output
        ok, message = (False, result.error.message) if result.error else goal_met(goal, world)
        if not ok:
            return False, t(
                "It works here, but not in world {number}: {message}",
                number=number + 1,
                message=message,
            )
    return True, ""


def level_version(level: Level, python: tuple[int, int] | None = None) -> tuple[int, int]:
    """The Python release a level runs with: the learner's choice (or the newest this
    computer reads), but never older than the level needs."""
    version = python or versions.DEFAULT
    return max(version, level.min_python) if level.min_python and not python else version


def lock_reason(level: Level, python: tuple[int, int] | None = None) -> str | None:
    """Why a release island can't be played here, or ``None`` when it can."""
    need = level.min_python
    if need is None:
        return None
    if not versions.readable(need):
        return t(
            "This island needs Python {need}, but this computer runs Python {host}.",
            need=versions.version_text(need),
            host=versions.version_text(versions.HOST),
        )
    if level_version(level, python) < need:
        return t(
            "This island needs Python {need}; choose Python {need} or newer to play it.",
            need=versions.version_text(need),
        )
    return None


def run_level(
    level: Level,
    source: str,
    *,
    animal: str | None = None,
    variant: int = 0,
    max_steps: int = interpreter.MAX_STEPS,
    on_step: OnStep | None = None,
    seed: int = 0,
    modules: Modules | None = None,
    python: tuple[int, int] | None = None,
    watch: bool = False,
    watch_expressions: list[str] | None = None,
) -> LevelRun:
    """``watch``: every step also carries the variables' values, for the debugger."""
    worlds = level.worlds()
    variant = variant if 0 <= variant < len(worlds) else 0
    version = level_version(level, python)
    locked = lock_reason(level, python)
    if locked is not None:
        from mse_codezoo.lang_python import Diagnostic

        parsed = ParseResult(None, [Diagnostic(1, 0, locked)])
    else:
        parsed = parse(source, version)
    run = LevelRun(level, parsed, variant=variant, version=version, locked=locked)
    pack = load_pack(pick_animal(level, animal))
    run.animal = pack.id
    own = {name for name in modules or {} if name not in level.files}
    run.modules = modules = level_modules(level, modules, pack)
    if not parsed.ok or parsed.program is None:
        run.feeling = feeling(
            animal=pack.animal_name(), parsed=False, solved=False, stars=0, error_kind="syntax"
        )
        return run
    spec, goal = worlds[variant]
    world = World.from_spec(spec, pack)
    callback = (lambda step: on_step(step, world, parsed)) if on_step else None
    result = interpreter.run(
        parsed.program,
        max_steps=max_steps,
        on_step=callback,
        modules=modules,
        world=world,
        version=version,
        seed=seed,
        watch=watch,
        watch_expressions=watch_expressions,
    )
    world.printed = result.output
    also = None
    if result.ok and goal_met(goal, world)[0]:
        also = _others_outcome(
            level, parsed.program, pack, variant, max_steps, modules, version, seed
        )
    run.world = world
    run.result = result
    helpers = {name: run.helper(name).program for name in own}
    run.check = check(
        goal,
        level.constraints,
        parsed.program,
        result,
        world,
        also=also,
        own_files={name: program for name, program in helpers.items() if program},
    )
    run.feeling = feeling(
        animal=pack.animal_name(),
        parsed=True,
        solved=run.check.solved,
        stars=run.check.earned,
        error_kind=run.error_kind,
        debugging=bool(level.starter),
        seed=seed,
        wrong_way=bumped_on_first_move([e for step in result.steps for e in step.events]),
    )
    return run


MOVES = {"move", "jump", "swing", "gallop", "fly"}


def bumped_on_first_move(events: list[dict]) -> bool:
    """True when a run ends in a bump before the animal moved after its last turn (or at
    all): the direction is wrong, not the number of steps."""
    if not events or events[-1]["type"] != "bump":
        return False
    for event in reversed(events[:-1]):
        if event["type"] == "turn":
            return True
        if event["type"] in MOVES:
            return False
    return True


def solution_errors(level: Level, source: str | None = None) -> list[str]:
    """Problems with the level's reference solution; empty when it earns every star.

    ``source`` is the solution's text; by default it is read from the level's folder.
    """
    if source is None:
        if level.path is None:
            return ["level has no file path, so its reference solution can't be found"]
        path = solution_path(level.path)
        try:
            source = path.read_text(encoding="utf-8")
        except OSError as exc:
            return [f"cannot read {path.name}: {exc}"]
    else:
        path = solution_path(level.path or Path("level.json"))
    if level.min_python is not None and not versions.readable(level.min_python):
        return []  # this computer's Python can't read it; see skipped_reason()
    errors: list[str] = []
    for animal in core_animals(level):
        if animal != level.animal:
            # every animal can play a core level: its re-skinned solution must work too
            other = run_level(
                level,
                reskin_source(source, load_pack(level.animal), load_pack(animal)),
                animal=animal,
            )
            if other.check is None or not other.check.solved:
                why = other.check.message if other.check else "does not parse"
                errors.append(f"{path.name} fails for the {animal}: {why}")
    for variant in range(len(level.worlds())):
        run = run_level(level, source, variant=variant)
        if not run.parsed.ok:
            return [f"{path.name}: {d.message}" for d in run.parsed.errors]
        if variant == 0:
            errors += [f"{path.name}: {d.message}" for d in run.parsed.diagnostics]
        assert run.check is not None
        if run.check.earned < len(run.check.stars):
            missing = [star.label for star in run.check.stars if not star.earned]
            where = f" in world {variant + 1}" if variant else ""
            errors.append(
                f"{path.name} earns {run.check.earned}/{len(run.check.stars)} stars{where} "
                f"({run.check.message} Missing: {'; '.join(missing)})"
            )
            break
    if level.starter:
        starter = run_level(level, level.starter)
        if starter.check is not None and starter.check.solved:
            errors.append("the starter program already solves the level; it should need fixing")
    return errors


def skipped_reason(level: Level) -> str | None:
    """Why ``solution_errors`` can't check a level on this computer, if it can't."""
    need = level.min_python
    if need is not None and not versions.readable(need):
        return (
            f"needs Python {versions.version_text(need)} "
            f"(this computer runs {versions.version_text(versions.HOST)})"
        )
    return None


# --- JSON for clients (CLI --json, web server) -----------------------------------


def run_to_json(run: LevelRun) -> dict[str, Any]:
    """Everything a client needs to replay a run: steps with lines, final world, stars."""
    data: dict[str, Any] = {
        "level": run.level.id,
        "animal": run.animal,
        "variant": run.variant,
        "diagnostics": [vars(d) for d in run.parsed.diagnostics],
        "program": ir.to_dict(run.parsed.program) if run.parsed.program else None,
        "feeling": run.feeling.to_dict() if run.feeling else None,
        "python": versions.version_text(run.version),
        "locked": run.locked,
    }
    if run.result is None or run.world is None or run.check is None:
        data["ok"] = False
        return data
    error = run.result.error
    data |= {
        "ok": run.result.ok,
        "error": (
            {
                "message": error.message,
                "kind": error.kind,
                "node_id": error.node_id,
                **run.place_json(error.node_id),
                "exception": type(error.exception).__name__ if error.exception else None,
                "traceback": [
                    {"function": name, **run.place_json(node)} for name, node in error.traceback
                ],
            }
            if error
            else None
        ),
        "output": run.result.output,
        "steps": [{**vars(step), **run.place_json(step.node_id)} for step in run.result.steps],
        "world": run.world.to_dict(),
        "time": run.result.time,
        "lanes": run.result.lanes,
        "files": run.result.files,
        "check": {
            "solved": run.check.solved,
            "message": run.check.message,
            "stars": [vars(star) for star in run.check.stars],
        },
    }
    return data


def world_to_json(spec: dict[str, Any], pack: Pack) -> dict[str, Any]:
    world = World.from_spec(spec, pack)
    return {**world.to_dict(), "walls": sorted([x, y] for x, y in world.walls)}


# "m03-l01" -> 3; cub and other levels have no module number
_MODULE_NUMBER = re.compile(r"^m(\d+)-")
_block_modules: dict[str, int] | None = None


def block_modules() -> dict[str, int]:
    """The module whose levels first unlock each block (palette name -> module number), for
    the gallery's "unlocks in module N". Read once from the bundled levels."""
    global _block_modules
    if _block_modules is None:
        from mse_codezoo.levels import LevelError, level_files, load_level

        found: dict[str, int] = {}
        for path in level_files():
            try:
                level = load_level(path)
            except LevelError:
                continue
            match = _MODULE_NUMBER.match(level.id)
            if not match or level.cub:
                continue
            for block in level.unlocked_blocks:
                found[block] = min(found.get(block, 99), int(match[1]))
        _block_modules = found
    return _block_modules


# (level id, is a cub level, its blocks) for every bundled level, in course order
_course_blocks: list[tuple[str, bool, list[str]]] | None = None


def _course() -> list[tuple[str, bool, list[str]]]:
    global _course_blocks
    if _course_blocks is None:
        from mse_codezoo.levels import LevelError, level_files, load_level

        found = []
        for path in level_files():
            try:
                level = load_level(path)
            except LevelError:
                continue
            found.append((level.id, bool(level.cub), list(level.unlocked_blocks)))
        _course_blocks = found
    return _course_blocks


# --- the blocks a solution uses (the Blocks bar's "solution" filter) --------------------
# IR node -> the Blocks palette's key (blocks.js PALETTE), as blocks.js draws that node.
# Plain numbers and texts are left out: they sit in their block's slot already.
_STMT_BLOCKS = {
    "While": "while",
    "Break": "break",
    "Continue": "continue",
    "Return": "return",
    "Try": "try",
    "Raise": "raise",
    "Import": "import",
    "Global": "global",
    "ClassDef": "class",
    "Comment": "comment",
    "With": "with",
    "Match": "match",
}
_EXPR_BLOCKS = {
    "Name": "var",
    "BinOp": "math",
    "Compare": "compare",
    "List": "list",
    "Dict": "dict",
    "Set": "set_of",
    "Tuple": "tuple_of",
    "Subscript": "index",
    "FString": "fstring",
    "Lambda": "lambda",
    "Yield": "yield",
}
_TEXT_METHODS = {"upper", "lower", "title", "capitalize", "strip"}


def _used_blocks(node: Any, actions: dict[str, str], out: set[str]) -> None:
    """Add the palette keys of ``node`` and everything inside it to ``out``."""
    if isinstance(node, list):
        for item in node:
            _used_blocks(item, actions, out)
        return
    if not hasattr(node, "__dataclass_fields__"):
        return
    kind = type(node).__name__
    if kind in _STMT_BLOCKS:
        out.add(_STMT_BLOCKS[kind])
    elif kind in _EXPR_BLOCKS:
        out.add(_EXPR_BLOCKS[kind])
    elif kind == "Assign":
        out.add("set")
    elif kind == "AugAssign":
        out.add("change")
    elif kind == "If":
        out.add("if_else" if node.orelse else "if")
    elif kind == "For":
        is_range = getattr(node.iter, "func", None) == "range"
        out.add("for_range" if is_range else "for_each")
    elif kind == "FunctionDef":
        out.add("async_def" if node.is_async else "def")
    elif kind == "Await":
        call = node.value
        out.add("reach" if getattr(call, "func", None) == actions.get("reach") else "await")
    elif kind == "Const" and isinstance(node.value, bool):
        out.add("bool" if node.value else "false")
    elif kind == "UnaryOp" and node.op == "not":
        out.add("not")
    elif kind == "BoolOp":
        out.add("logic" if node.op == "and" else "or")
    elif kind == "ExprStmt" and type(node.value).__name__ == "Const":
        if isinstance(node.value.value, str):
            out.add("note")
    elif kind == "Call":
        own = {name: key for key, name in actions.items()}
        if node.func in own:
            out.add(own[node.func])  # step, grab, a trick...
        elif node.func in FUN_ACTIONS:
            out.add(node.func)  # the Zoo party's dance, play, drum, rest
        elif node.func in ("print", "str", "len"):
            out.add(node.func)
        elif node.func != "range":
            out.add("call")
    elif kind == "MethodCall":
        if node.method in ("get", "items", "append"):
            out.add(node.method)
        elif node.method in _TEXT_METHODS:
            out.add("text_method")
    for name in node.__dataclass_fields__:
        if name not in ("id", "comment"):
            _used_blocks(getattr(node, name), actions, out)


def solution_blocks(level: Level) -> list[str] | None:
    """The level's own blocks (unlockedBlocks) that its solution file uses, in that order;
    None when the level has no solution file (a class's level, one from the editor) or
    it doesn't parse."""
    path = getattr(level, "path", None)
    file = solution_path(Path(path)) if path else None
    if file is None or not file.is_file():
        return None
    # the level list asks for every level: each solution is read again only when it changes
    key = (str(file), file.stat().st_mtime_ns, tuple(level.unlocked_blocks))
    if key not in _solution_cache:
        _solution_cache[key] = _read_solution_blocks(level, file)
    found = _solution_cache[key]
    return list(found) if found is not None else None


_solution_cache: dict[tuple[str, int, tuple[str, ...]], list[str] | None] = {}


def _read_solution_blocks(level: Level, file: Path) -> list[str] | None:
    parsed = parse(file.read_text(encoding="utf-8"), level_version(level))
    if not parsed.ok:  # a release island this computer's Python can't read, for one
        return None
    used: set[str] = set()
    _used_blocks(parsed.program.body, load_pack(level.animal).actions, used)
    return [block for block in level.unlocked_blocks if block in used] or None


def level_blocks(level: Level) -> list[str]:
    """The blocks a level is about, for the level list's summary and its command filter
    (app.js): the ones its solution uses, else every block it opens."""
    return solution_blocks(level) or list(level.unlocked_blocks)


def block_sets(level: Level, pack: Pack) -> dict[str, list[str]]:
    """The Blocks bar's filter (app.js): "solution", only the blocks the level's solution
    uses (see solution_blocks); "soFar", every block the course has opened up to
    and with this level (on the same track, cub or not), and "all", every block of the
    course. Other animals' tricks stay out: this animal can't do them."""

    def keep(blocks: list[str], out: list[str]) -> None:
        for block in blocks:
            if block in out or (block in TRICKS and block not in pack.tricks):
                continue
            out.append(block)

    cub = bool(level.cub)
    so_far: list[str] = []
    every: list[str] = []
    found = False
    for level_id, is_cub, blocks in _course():
        keep(blocks, every)
        if is_cub == cub and not found:
            keep(blocks, so_far)
            found = level_id == level.id
    if not found:  # a class's own level or one from the editor: its own blocks
        so_far = []
    keep(level.unlocked_blocks, so_far)
    keep(level.unlocked_blocks, every)
    sets = {"soFar": so_far, "all": every}
    solution = solution_blocks(level)
    if solution is not None:  # no solution file: the filter shows the level's own blocks
        sets["solution"] = [
            block for block in solution if block not in TRICKS or block in pack.tricks
        ]
    return sets


def level_to_json(
    level: Level, animal: str | None = None, python: tuple[int, int] | None = None
) -> dict[str, Any]:
    """A level as a client draws it: the starting worlds plus goal, limits, blocks and hints.

    Titles, hints and names come in the current language (see ``i18n.use_lang``).
    """
    from mse_codezoo.i18n import current

    own = load_pack(level.animal)
    pack = load_pack(pick_animal(level, animal))
    worlds = level.worlds()
    return {
        "id": level.id,
        "title": level.title_for(pack.id),
        "signature": level.signature,
        "minPython": versions.version_text(level.min_python) if level.min_python else None,
        "locked": lock_reason(level, python),
        "python": versions.version_text(level_version(level, python)),
        "animals": core_animals(level),
        "files": level_modules(level, pack=pack),
        "module": level.module,
        "concepts": level.concepts,
        "mode": level.mode,
        "goal": level.goal,
        "goals": [goal for _spec, goal in worlds],
        "constraints": level.constraints,
        "hints": [
            fill_items(reskin_text(h, own, pack, current()), pack)
            for h in level._text("hints", level.hints)
        ],
        "unlockedBlocks": level.unlocked_blocks,
        "blockSets": block_sets(level, pack),  # the Blocks bar's filter (app.js)
        "starter": reskin_source(level.starter, own, pack),
        "cub": level.cub,
        "task": level.task,
        "debug": level.debug,
        "ask": level.ask,  # a debugger question (app.js renderAsk)
        "coplay": coplay_text(level) if level.cub else "",  # for the grown-up (Cub mode)
        "blockModules": block_modules(),  # the gallery's "unlocks in module N"
        "pack": pack.public(),
        "world": world_to_json(level.world, pack),
        "worlds": [world_to_json(spec, pack) for spec, _goal in worlds],
    }


# what a grown-up beside a cub can ask, by the level's step (fix, make)
COPLAY = {
    "fix": (
        "Let the child find the wrong block first. "
        "Ask: what did the animal do, and what should it do?"
    ),
    "make": (
        "Ask the child to tell you the plan first, then build it together, one block at a time."
    ),
}


def coplay_text(level: Level) -> str:
    """The co-play prompt for the grown-up: the level's own, or its cub step's."""
    own = level._text("coplay", level.coplay)
    if own:
        return own
    step = COPLAY.get(level.cub or "")
    return t(step) if step else ""


def attempt_from_run(run: LevelRun, source: str) -> Attempt:
    """What a finished run adds to a learner's progress."""
    if run.check is None:  # the code could not be parsed
        return Attempt(
            run.level.id, run.level.concepts, False, 0, classify_mistakes(False, [], "syntax")
        )
    stars = [(star.earned, star.label) for star in run.check.stars]
    return Attempt(
        run.level.id,
        run.level.concepts,
        run.check.solved,
        run.check.earned,
        classify_mistakes(
            run.check.solved, stars, run.error_kind, bool(run.world and run.world.misses)
        ),
        source,
    )
