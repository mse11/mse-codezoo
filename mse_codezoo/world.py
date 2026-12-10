"""Grid world: the animal, walls and items, and the neutral actions that change them.

Actions append events (``move``, ``turn``, ``grab``, ``say``, ``bump``, ``sense`` and the
tricks' ``swing``, ``climb``, ``crack``, ``build``, ``hide``) that clients animate. Sensors
(``is_blocked()``, ``item_here()``, ``item_ahead()``) answer questions about the world, so
programs can make decisions. Animal packs rename actions, name the animal, its world and
its items in each language, and switch on the animal's own tricks; the world stays neutral.

The savanna animals add ``roar`` (guards run away), ``push`` (a rock moves, or fills the
water it falls into) and ``gallop``
(a run that leaps water) events; the giraffe's ``peek()`` is a sensor. More of them:
``smash`` (a rock breaks: the gorilla, and the rhino's ``charge()``), ``jump`` (the gazelle
over a rock), ``drink`` (the hippo empties the water ahead) and moves marked ``sprint``,
``swim`` or ``charge``; the hyena's ``scout()`` and the lemur's ``look_around()`` are sensors.

Tiles: ``.`` ground, ``#`` rock, ``A``-``Z`` items, and terrain that tricks use:
``~`` water or a gap, ``t`` tree, ``-`` thin ice, ``o`` a spot a guard watches,
``=`` a log bridge. Items can also sit on terrain (a coconut up a tree) through the
world's ``items`` list.

Some tricks take time: the octopus's ``await reach(arm)`` stretches one of its eight arms
while the other arms keep working, and ``stretch(arm)`` does the same for threads. A world
can also hold answers for ``input()`` (``inputs``), files for ``open()`` (``data``) and
whether threads share the GIL (``gil``).

Every animal can also have fun, wherever it stands (the "Zoo party" levels and the victory
dance): ``dance("hop")`` (a ``dance`` event; moves in DANCE_MOVES), ``play("C")`` a note
in the animal's own instrument (``note``), ``drum("boom")`` (``drum``) and ``rest()``
(``rest``). They never move the animal off its square, keep the same names for every
animal, and a run may hold at most MAX_FUN of them. Standard library only.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from mse_codezoo.i18n import current, plural, t
from mse_codezoo.interpreter import Awaitable, LearnerError

DIRECTIONS = {"north": (0, -1), "east": (1, 0), "south": (0, 1), "west": (-1, 0)}
CLOCKWISE = ["north", "east", "south", "west"]
ARROWS = {"north": "^", "east": ">", "south": "v", "west": "<"}
EMPTY = "."
WALL = "#"
WATER = "~"
TREE = "t"
THIN_ICE = "-"
WATCHED = "o"
BRIDGE = "="
TERRAIN = (WATER, TREE, THIN_ICE, WATCHED, BRIDGE)
MOVES = ("step", "turn_left", "turn_right", "grab", "say")
SENSORS = ("is_blocked", "item_here", "item_ahead")
NEUTRAL_ACTIONS = MOVES + SENSORS
TRICKS = (
    "swing",
    "climb",
    "slide",
    "build",
    "inventory",
    "sniff",
    "hide",
    "guard_ahead",
    "reach",
    "stretch",
    "fly",
    "roar",
    "push",
    "peek",
    "gallop",
    "smash",
    "scout",
    "look_around",
    "sprint",
    "swim",
    "jump",
    "drink",
    "charge",
)
# the octopus's eight arms, clockwise from north
ARMS = ((0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1))
MAX_FLY = 5
MAX_GALLOP = 5
MISS_LOOK = 5  # how far a missed grab looks for the item the animal was after
# where the item was, seen from the animal, in the order a miss is explained
SIDE_TURN = {"ahead": 0, "behind": 2, "left": -1, "right": 1}
SIDES = (("left", -1), ("ahead", 0), ("right", 1))
MAX_SAY = 200
# --- fun for every animal: dancing and making music --------------------------------------
# Same names for every animal (packs don't rename them), and not in Pack.all_actions(), so
# a program's own `def dance(...)` is still the program's own command in blocks too.
FUN_ACTIONS = ("dance", "play", "drum", "rest")
DANCE_MOVES = ("hop", "spin", "wiggle", "bow")
DRUMS = ("boom", "tick", "clap", "shaker")
# notes from C3 to B5 (about 131 to 988 Hz: comfortable, never shrill); "H" is the Slovak
# name of B. A note is its letter, and its octave when it isn't the middle one: "C", "C5".
NOTE_STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11, "H": 11}
NOTE_OCTAVES = (3, 4, 5)
MAX_BEATS = 4
MAX_FUN = 64  # dances, notes, drums and rests in one run: a long song, not an endless one


def parse_note(value: Any) -> tuple[str, float] | None:
    """``"c5"`` -> ``("C5", 523.25)``; ``"H"`` -> ``("B", 493.88)``; None if it isn't a note."""
    if not isinstance(value, str):
        return None
    text = value.strip().upper()
    if not 1 <= len(text) <= 2 or text[0] not in NOTE_STEPS:
        return None
    octave = 4
    if len(text) == 2:
        if not text[1].isdigit() or int(text[1]) not in NOTE_OCTAVES:
            return None
        octave = int(text[1])
    letter = "B" if text[0] == "H" else text[0]
    midi = 12 * (octave + 1) + NOTE_STEPS[letter]
    freq = round(440 * 2 ** ((midi - 69) / 12), 2)
    return (letter if octave == 4 else f"{letter}{octave}"), freq


class CrackError(Exception):
    """Raised when the ice ahead is too thin; a program can catch it with ``try``."""


CrackError.__module__ = "builtins"


class Timed(Awaitable):
    """A trick that takes time: ``await`` it and other tasks go on meanwhile."""

    KIND = "a trick that takes time"

    def __init__(self, duration: float, start: Callable[[], None], finish: Callable[[], Any]):
        self.duration = duration
        self.start = start
        self.finish = finish
        self.awaited = False
        self.label = "trick"

    def wait(self, runner: Any) -> Any:
        self.awaited = True
        self.start()
        yield ("sleep", self.duration)
        return self.finish()


@dataclass
class Pack:
    """Theme for one animal: names of the animal, its world, its actions and items.

    ``items`` maps a tile letter to the item's id, which is also what ``item_here()``
    returns to programs (``"banana"``), so programs read the same in every language.
    ``names`` holds what people see, per language: ``animal``, ``world`` and per tile
    noun forms ``{"one": ..., "few": ..., "many": ...}``.
    """

    id: str
    animal: str
    world: str
    actions: dict[str, str] = field(default_factory=dict)  # neutral -> themed name
    items: dict[str, str] = field(default_factory=dict)  # tile letter -> item id
    names: dict[str, dict[str, Any]] = field(default_factory=dict)  # lang -> names
    tricks: list[str] = field(default_factory=list)  # neutral names of the animal's own tricks
    emoji: str = ""
    group: str = ""  # habitat group for the animal picker (GROUPS): jungle, forest, ... fantasy
    # a painted picture of the animal (its folder's art.png): the file name, which way the
    # animal looks in it ("left" or "right") and how tall it stands on the 3D board
    art: str = ""
    art_facing: str = "left"
    art_height: float = 0.85

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Pack:
        return cls(
            id=data["id"],
            animal=data.get("animal", data["id"]),
            world=data.get("world", "world"),
            actions=dict(data.get("actions", {})),
            items=dict(data.get("items", {})),
            names=dict(data.get("names", {})),
            tricks=list(data.get("tricks", [])),
            emoji=data.get("emoji", ""),
            group=data.get("group", ""),
            art=str(data.get("art", "")),
            art_facing="right" if data.get("artFacing") == "right" else "left",
            art_height=float(data.get("artHeight", 0.85)),
        )

    def all_actions(self) -> tuple[str, ...]:
        return NEUTRAL_ACTIONS + tuple(trick for trick in TRICKS if trick in self.tricks)

    def action_name(self, neutral: str) -> str:
        return self.actions.get(neutral, neutral)

    def item_name(self, tile: str | None) -> str:
        """The item's id, as programs see it (``"banana"``)."""
        return self.items.get(tile or "", "item")

    def _names(self) -> dict[str, Any]:
        return self.names.get(current()) or self.names.get("en") or {}

    def animal_name(self) -> str:
        return self._names().get("animal", self.animal)

    def world_name(self) -> str:
        return self._names().get("world", self.world)

    def noun(self, tile: str | None, count: int = 1) -> str:
        """The item's name for people, in the right form for ``count``."""
        forms = self._names().get("items", {}).get(tile or "")
        if forms is None:
            name = self.item_name(tile)
            forms = {"one": name, "many": name if name.endswith("s") else name + "s"}
        return plural(count, forms)

    def nouns(self, tile: str | None) -> str:
        """Plural for "all the ...": ``bananas``, ``banány``."""
        return self.noun(tile, 3 if current() == "sk" else 2)

    def public(self) -> dict[str, Any]:
        """What clients need to draw and describe the pack, in the current language."""
        return {
            "id": self.id,
            "animal": self.animal,
            "world": self.world,
            "animalName": self.animal_name(),
            "worldName": self.world_name(),
            "actions": {name: self.action_name(name) for name in self.all_actions()},
            "tricks": list(self.tricks),
            "emoji": self.emoji,
            "group": self.group,
            # where the browser finds the painting (the server and the offline site both
            # serve it at animal-art/), or "" to draw the animal's own 3D model
            "art": f"animal-art/{self.id}/{self.art}" if self.art else "",
            "artFacing": self.art_facing,
            "artHeight": self.art_height,
            "groupName": group_name(self.group),
            "items": self.items,
            "itemNames": {
                tile: {"one": self.noun(tile, 1), "many": self.nouns(tile)} for tile in self.items
            },
        }


# the animal picker's groups, in the order they are shown
GROUPS = ("jungle", "forest", "water", "savanna", "farm", "fantasy")


def group_name(group: str) -> str:
    """The picker's heading for a habitat group, in the current language."""
    match group:
        case "jungle":
            return t("Jungle")
        case "forest":
            return t("Forest and meadow")
        case "water":
            return t("Water and ice")
        case "savanna":
            return t("Savanna")
        case "farm":
            return t("Farm")
        case "fantasy":
            return t("Magic land")
    return t("Other animals")


DEFAULT_PACK = Pack("monkey", "monkey", "jungle", items={"B": "banana"})


class World:
    def __init__(
        self,
        width: int,
        height: int,
        walls: set[tuple[int, int]],
        items: dict[tuple[int, int], str],
        start: tuple[int, int, str],
        pack: Pack = DEFAULT_PACK,
    ) -> None:
        self.width = width
        self.height = height
        self.walls = walls
        self.items = items
        self.x, self.y, self.facing = start
        self.pack = pack
        self.terrain: dict[tuple[int, int], str] = {}
        self.collected: dict[str, int] = {}
        self.used: dict[str, int] = {}  # logs built into the dam, by tile letter
        self.built: dict[str, int] = {}  # by item id: {"oak": 2}
        self.hidden = False
        self.said: list[str] = []
        self.events: list[dict[str, Any]] = []
        self.inputs: list[str] = []  # answers for input()
        self.files: dict[str, str] = {}  # the program's little disk for open()
        self.gil = True
        self.runner: Any = None  # set by the interpreter: tricks that take time use its clock
        self.timed: list[Timed] = []
        self.printed: list[str] = []  # the program's output, filled in after the run
        self.misses: list[dict[str, Any]] = []  # grab() where there was nothing to grab
        self.danced: list[str] = []  # dance moves, in order: ["hop", "spin"]
        self.played: list[str] = []  # notes, drums and rests, in order: ["C", "boom", "rest"]

    @classmethod
    def from_spec(cls, spec: dict[str, Any], pack: Pack = DEFAULT_PACK) -> World:
        """Build from a level's ``world`` object. Raises ``ValueError`` on bad specs."""
        tiles = spec.get("tiles")
        rows = tiles.split("\n") if isinstance(tiles, str) else tiles
        if not rows or not all(isinstance(r, str) and r for r in rows):
            raise ValueError("world.tiles must be a non-empty list of rows")
        width, height = len(rows[0]), len(rows)
        if any(len(row) != width for row in rows):
            raise ValueError("world.tiles rows must all have the same length")
        if "size" in spec and list(spec["size"]) != [width, height]:
            raise ValueError(f"world.size {spec['size']} does not match tiles {width}x{height}")
        walls: set[tuple[int, int]] = set()
        items: dict[tuple[int, int], str] = {}
        terrain: dict[tuple[int, int], str] = {}
        for y, row in enumerate(rows):
            for x, tile in enumerate(row):
                if tile == WALL:
                    walls.add((x, y))
                elif tile.isalpha() and tile.isupper():
                    items[(x, y)] = tile
                elif tile in TERRAIN:
                    terrain[(x, y)] = tile
                elif tile != EMPTY:
                    raise ValueError(f"unknown tile {tile!r} at ({x}, {y})")
        for entry in spec.get("items", []):
            if not (isinstance(entry, list) and len(entry) == 3):
                raise ValueError('world.items entries must be [x, y, "C"]')
            x, y, tile = entry
            if not (0 <= x < width and 0 <= y < height) or (x, y) in walls:
                raise ValueError(f"world.items ({x}, {y}) is outside the grid or on a rock")
            if not (isinstance(tile, str) and len(tile) == 1 and tile.isupper()):
                raise ValueError(f"world.items tile {tile!r} must be a capital letter")
            items[(x, y)] = tile
        start = spec.get("start")
        if not (isinstance(start, list) and len(start) == 3 and start[2] in DIRECTIONS):
            raise ValueError('world.start must be [x, y, "north"|"east"|"south"|"west"]')
        x, y, facing = start
        if not (0 <= x < width and 0 <= y < height) or (x, y) in walls:
            raise ValueError(f"world.start ({x}, {y}) is outside the grid or on a wall")
        if terrain.get((x, y)) in (WATER, TREE):
            raise ValueError(f"world.start ({x}, {y}) is in water or a tree")
        world = cls(width, height, walls, items, (x, y, facing), pack)
        world.terrain = terrain
        inputs = spec.get("inputs", [])
        if not isinstance(inputs, list) or not all(isinstance(a, str) for a in inputs):
            raise ValueError("world.inputs must be a list of answers (text)")
        data = spec.get("data", {})
        if not isinstance(data, dict) or not all(
            isinstance(k, str) and isinstance(v, str) for k, v in data.items()
        ):
            raise ValueError('world.data must map file names to text: {"scores.txt": "..."}')
        world.inputs = list(inputs)
        world.files = dict(data)
        world.gil = bool(spec.get("gil", True))
        return world

    @property
    def elapsed(self) -> float:
        """The simulated clock at the end of the run (tasks and threads)."""
        return float(self.runner.clock) if self.runner is not None else 0.0

    @property
    def forgot_await(self) -> bool:
        """A trick that takes time was started but never awaited, so it never happened."""
        return any(not timed.awaited for timed in self.timed)

    # --- actions (called by learner programs) ----------------------------------

    def actions(self) -> dict[str, Callable[..., Any]]:
        """Callable actions, sensors and tricks under the pack's names, plus ``CrackError``
        and the fun every animal has (``dance``, ``play``, ``drum``, ``rest``)."""
        found: dict[str, Any] = {name: getattr(self, name) for name in FUN_ACTIONS}
        found |= {self.pack.action_name(n): getattr(self, n) for n in self.pack.all_actions()}
        if "slide" in self.pack.tricks or self.terrain_used(THIN_ICE):
            found["CrackError"] = CrackError
        return found

    def terrain_used(self, kind: str) -> bool:
        return kind in self.terrain.values()

    def step(self, n: int = 1) -> None:
        if isinstance(n, bool) or not isinstance(n, int) or n < 1:
            name = self.pack.action_name("step")
            raise LearnerError(
                t("`{name}` needs a whole number of steps, like `{name}(3)`.", name=name),
                kind="type",
            )
        dx, dy = DIRECTIONS[self.facing]
        for _ in range(n):
            nx, ny = self.x + dx, self.y + dy
            if not self._inside(nx, ny):
                self._bump(
                    t(
                        "Bump! The {animal} reached the edge of the {world}.",
                        animal=self.pack.animal_name(),
                        world=self.pack.world_name(),
                    )
                )
            if (nx, ny) in self.walls:
                self._bump(
                    t("Bump! The {animal} walked into a wall.", animal=self.pack.animal_name())
                )
            self._enter(nx, ny)
            self._move_to(nx, ny)

    def _enter(self, x: int, y: int) -> None:
        """Checks for stepping onto terrain; raises before the animal moves."""
        animal = self.pack.animal_name()
        match self.terrain.get((x, y)):
            case "~":
                self._bump(t("Splash! The {animal} can't cross the water there.", animal=animal))
            case "t":
                self._bump(t("Bump! The {animal} walked into a tree.", animal=animal))
            case "-":
                self.events.append({"type": "crack", "at": [x, y]})
                raise LearnerError(
                    t("Crack! The ice ahead is too thin, so the {animal} stopped.", animal=animal),
                    kind="crack",
                    exception=CrackError("the ice ahead is too thin"),
                )
            case "o" if not self.hidden:
                self.events.append({"type": "bump", "at": [self.x, self.y], "facing": self.facing})
                raise LearnerError(
                    t(
                        "A guard saw the {animal}! Call `hide()` before stepping there.",
                        animal=animal,
                    ),
                    kind="bump",
                )

    def _move_to(self, x: int, y: int) -> None:
        self.events.append({"type": "move", "from": [self.x, self.y], "to": [x, y]})
        self.x, self.y = x, y
        self.hidden = False  # hiding lasts for one step

    def _inside(self, x: int, y: int) -> bool:
        return 0 <= x < self.width and 0 <= y < self.height

    def _bump(self, message: str) -> None:
        self.events.append({"type": "bump", "at": [self.x, self.y], "facing": self.facing})
        raise LearnerError(message, kind="bump")

    def turn_left(self) -> None:
        self._turn(-1)

    def turn_right(self) -> None:
        self._turn(1)

    def _turn(self, delta: int) -> None:
        self.facing = CLOCKWISE[(CLOCKWISE.index(self.facing) + delta) % 4]
        self.events.append({"type": "turn", "facing": self.facing})

    def grab(self) -> None:
        tile = self.items.pop((self.x, self.y), None)
        if tile is not None:
            self.collected[tile] = self.collected.get(tile, 0) + 1
            self.events.append({"type": "grab", "at": [self.x, self.y], "item": tile})
            return
        miss = self._nearest_item()
        self.misses.append(miss)
        self.events.append({"type": "grab", "at": [self.x, self.y], "item": None, **miss})

    def _nearest_item(self) -> dict[str, Any]:
        """Where the item a missed grab was after probably is: up in the tree ahead, or the
        closest one in a straight line ahead, behind, left or right (``near: none`` if no
        item is within a few squares)."""
        ahead = self._ahead()
        if self.terrain.get(ahead) == TREE and ahead in self.items:
            return {"near": "up", "distance": 1, "to": list(ahead), "target": self.items[ahead]}
        index = CLOCKWISE.index(self.facing)
        best: dict[str, Any] = {"near": "none"}
        for distance in range(1, MISS_LOOK + 1):
            for side, turn in SIDE_TURN.items():
                dx, dy = DIRECTIONS[CLOCKWISE[(index + turn) % 4]]
                spot = (self.x + dx * distance, self.y + dy * distance)
                if spot in self.items and self.terrain.get(spot) != TREE:
                    return {
                        "near": side,
                        "distance": distance,
                        "to": list(spot),
                        "target": self.items[spot],
                    }
        return best

    def say(self, text: Any = "") -> None:
        said = str(text)[:MAX_SAY]
        self.said.append(said)
        self.events.append({"type": "say", "text": said})

    # --- fun: every animal dances and plays music, right where it stands ----------------

    def _fun(self, event: dict[str, Any]) -> None:
        if len(self.danced) + len(self.played) >= MAX_FUN:
            raise LearnerError(
                t(
                    "What a long show! The {animal} can dance and play {max} times in one go.",
                    animal=self.pack.animal_name(),
                    max=MAX_FUN,
                ),
                kind="other",
            )
        self.events.append(event)

    def _beats(self, example: str, beats: Any) -> int:
        """``example``: the command with 2 beats, as the message shows it."""
        if isinstance(beats, bool) or not isinstance(beats, int) or not 1 <= beats <= MAX_BEATS:
            raise LearnerError(
                t(
                    "A sound lasts 1 to {max} beats, like `{example}`.",
                    max=MAX_BEATS,
                    example=example,
                ),
                kind="type",
            )
        return beats

    def dance(self, move: Any = "hop") -> None:
        """A dance move on the spot: ``dance("spin")``."""
        if move not in DANCE_MOVES:
            raise LearnerError(
                t(
                    '`dance` knows these moves: {moves}. Try `dance("hop")`.',
                    moves=", ".join(f'"{m}"' for m in DANCE_MOVES),
                ),
                kind="type",
            )
        self._fun({"type": "dance", "move": move})
        self.danced.append(move)

    def play(self, note: Any = "C", beats: Any = 1) -> None:
        """One note in the animal's own instrument: ``play("C")``, ``play("G", 2)``."""
        parsed = parse_note(note)
        if parsed is None:
            raise LearnerError(
                t(
                    '`play` needs a note from "C" to "B", like `play("C")`, '
                    'or a lower or higher one like `play("C3")` or `play("C5")`.'
                ),
                kind="type",
            )
        beats = self._beats('play("G", 2)', beats)
        name, freq = parsed
        self._fun({"type": "note", "note": name, "freq": freq, "beats": beats})
        self.played.append(name)

    def drum(self, sound: Any = "boom") -> None:
        """A drum beat: ``drum("boom")``, ``drum("tick")``, ``drum("clap")``, ``drum("shaker")``."""
        if sound not in DRUMS:
            raise LearnerError(
                t(
                    '`drum` knows these sounds: {sounds}. Try `drum("boom")`.',
                    sounds=", ".join(f'"{s}"' for s in DRUMS),
                ),
                kind="type",
            )
        self._fun({"type": "drum", "sound": sound})
        self.played.append(sound)

    def rest(self, beats: Any = 1) -> None:
        """A quiet pause in the music: ``rest()``, ``rest(2)``."""
        beats = self._beats("rest(2)", beats)
        self._fun({"type": "rest", "beats": beats})
        self.played.append("rest")

    # --- tricks: only animals whose pack lists them have these ---------------------------

    def _name(self, neutral: str) -> str:
        return self.pack.action_name(neutral)

    def swing(self) -> None:
        """Monkey: swing on a vine across one square of water or gap."""
        (gx, gy), (lx, ly) = self._ahead(), self._ahead(2)
        if self.terrain.get((gx, gy)) != WATER:
            raise LearnerError(
                t("There's no gap right ahead to `{name}()` across.", name=self._name("swing")),
                kind="bump",
            )
        if (
            not self._inside(lx, ly)
            or (lx, ly) in self.walls
            or self.terrain.get((lx, ly))
            in (
                WATER,
                TREE,
            )
        ):
            self._bump(
                t(
                    "The {animal} has nowhere to land on the other side.",
                    animal=self.pack.animal_name(),
                )
            )
        self.events.append({"type": "swing", "from": [self.x, self.y], "to": [lx, ly]})
        self.x, self.y = lx, ly
        self.hidden = False

    def climb(self) -> None:
        """Monkey: climb the tree right ahead and grab what grows at the top."""
        tree = self._ahead()
        if self.terrain.get(tree) != TREE:
            raise LearnerError(
                t("There's no tree right ahead to `{name}()`.", name=self._name("climb")),
                kind="bump",
            )
        tile = self.items.pop(tree, None)
        if tile is not None:
            self.collected[tile] = self.collected.get(tile, 0) + 1
        self.events.append({"type": "climb", "at": list(tree), "item": tile})

    def slide(self) -> int:
        """Penguin: slide on the belly until something is in the way; returns the squares slid.

        Thin ice ahead stops the slide with a ``CrackError``.
        """
        slid = 0
        while True:
            x, y = self._ahead()
            blocked = not self._inside(x, y) or (x, y) in self.walls
            if blocked or self.terrain.get((x, y)) in (WATER, TREE):
                return slid
            self._enter(x, y)
            self.events.append(
                {"type": "move", "from": [self.x, self.y], "to": [x, y], "slide": True}
            )
            self.x, self.y = x, y
            slid += 1

    def inventory(self) -> dict[str, int]:
        """Beaver: the logs it carries, like ``{"oak": 2, "pine": 1}``."""
        held = {}
        for tile, count in sorted(self.collected.items()):
            left = count - self.used.get(tile, 0)
            if left > 0:
                held[self.pack.item_name(tile)] = left
        return self._sense("inventory", held)

    def build(self, log: Any = None) -> None:
        """Beaver: lay one log (``"oak"``) into the water ahead, making a bridge."""
        by_name = {self.pack.item_name(tile): tile for tile in self.collected}
        tile = by_name.get(str(log)) if isinstance(log, str) else None
        if tile is None or self.collected.get(tile, 0) - self.used.get(tile, 0) <= 0:
            have = ", ".join(f'"{name}"' for name in self.inventory()) or t("none")
            raise LearnerError(
                t(
                    "The {animal} has no {log} log to build with. Logs it carries: {have}.",
                    animal=self.pack.animal_name(),
                    log=repr(log),
                    have=have,
                ),
                kind="type",
                exception=ValueError(f"no {log!r} log"),
            )
        ahead = self._ahead()
        if self.terrain.get(ahead) != WATER:
            raise LearnerError(
                t("`{name}()` needs water right ahead.", name=self._name("build")),
                kind="bump",
            )
        self.used[tile] = self.used.get(tile, 0) + 1
        name = self.pack.item_name(tile)
        self.built[name] = self.built.get(name, 0) + 1
        self.terrain[ahead] = BRIDGE
        self.events.append({"type": "build", "at": list(ahead), "item": tile})

    def sniff(self) -> list[str]:
        """Fox: the open ways from here, among ``"left"``, ``"ahead"``, ``"right"``."""
        index = CLOCKWISE.index(self.facing)
        open_ways = []
        for side, turn in SIDES:
            dx, dy = DIRECTIONS[CLOCKWISE[(index + turn) % 4]]
            x, y = self.x + dx, self.y + dy
            if (
                self._inside(x, y)
                and (x, y) not in self.walls
                and self.terrain.get((x, y)) not in (WATER, TREE)
            ):
                open_ways.append(side)
        return self._sense("sniff", open_ways)

    def hide(self) -> None:
        """Fox: hide, so the next step onto a watched spot goes unseen."""
        self.hidden = True
        self.events.append({"type": "hide", "at": [self.x, self.y]})

    def guard_ahead(self) -> bool:
        """Fox: True when a guard watches the square ahead."""
        return self._sense("guard_ahead", self.terrain.get(self._ahead()) == WATCHED)

    def _arm(self, arm: Any) -> tuple[list[int], tuple[int, int] | None, int]:
        """Where arm number ``arm`` reaches: (tip, square with an item or None, squares)."""
        name = self._name("reach")
        if isinstance(arm, bool) or not isinstance(arm, int) or not 0 <= arm < len(ARMS):
            raise LearnerError(
                t("The octopus has arms 0 to 7: `{name}(3)`, not {arm}.", name=name, arm=repr(arm)),
                kind="type",
                exception=ValueError(f"no arm {arm!r}"),
            )
        dx, dy = ARMS[arm]
        x, y, squares = self.x, self.y, 0
        while True:
            nx, ny = x + dx, y + dy
            if not self._inside(nx, ny) or (nx, ny) in self.walls:
                return [x, y], None, squares
            x, y, squares = nx, ny, squares + 1
            if (x, y) in self.items:
                return [x, y], (x, y), squares

    def _reach_parts(self, arm: Any) -> tuple[float, Callable[[], None], Callable[[], str]]:
        tip, target, squares = self._arm(arm)
        duration = max(2 * squares, 1)  # out and back, one tick per square each way

        def start() -> None:
            tile = self.items.get(target) if target else None
            self.events.append(
                {"type": "reach", "arm": arm, "to": tip, "item": tile, "duration": duration}
            )

        def finish() -> str:
            tile = self.items.pop(target, None) if target else None
            if tile is not None:
                self.collected[tile] = self.collected.get(tile, 0) + 1
            self.events.append({"type": "grab", "at": tip, "item": tile, "arm": arm})
            return self.pack.item_name(tile) if tile else ""

        return duration, start, finish

    def reach(self, arm: Any = 0) -> Timed:
        """Octopus: stretch arm ``arm`` (0-7, clockwise from north) to the first thing in
        that direction and bring it back. ``await`` it; meanwhile other arms can move."""
        duration, start, finish = self._reach_parts(arm)
        timed = Timed(duration, start, finish)
        timed.label = f"arm {arm}"
        self.timed.append(timed)
        return timed

    def stretch(self, arm: Any = 0) -> str:
        """Octopus: like ``reach``, for threads: the thread waits while the arm moves."""
        duration, start, finish = self._reach_parts(arm)
        start()
        found = finish()
        runner = self.runner
        if runner is not None and runner.threads is not None and runner.threads.running:
            runner.pending = ("sleep", duration)
        elif runner is not None:
            runner.clock += duration
        return found

    def fly(self, n: int = 1) -> None:
        """Bee: fly ``n`` squares ahead, over rocks, water and trees; land on open ground."""
        name = self._name("fly")
        if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= MAX_FLY:
            raise LearnerError(
                t(
                    "`{name}` needs a whole number from 1 to {most}, like `{name}(2)`.",
                    name=name,
                    most=MAX_FLY,
                ),
                kind="type",
            )
        x, y = self._ahead(n)
        if not self._inside(x, y):
            self._bump(
                t(
                    "Bump! The {animal} reached the edge of the {world}.",
                    animal=self.pack.animal_name(),
                    world=self.pack.world_name(),
                )
            )
        if (x, y) in self.walls or self.terrain.get((x, y)) in (WATER, TREE):
            self._bump(t("The {animal} has nowhere to land there.", animal=self.pack.animal_name()))
        self.events.append({"type": "fly", "from": [self.x, self.y], "to": [x, y]})
        self.x, self.y = x, y
        self.hidden = False

    def roar(self) -> int:
        """Lion: roar ahead; every guard watching a square in that line runs away, up to
        the first rock or tree. Returns how many guards ran."""
        scared = []
        distance = 1
        while True:
            x, y = self._ahead(distance)
            if not self._inside(x, y) or (x, y) in self.walls or self.terrain.get((x, y)) == TREE:
                break
            if self.terrain.get((x, y)) == WATCHED:
                del self.terrain[(x, y)]
                scared.append([x, y])
            distance += 1
        self.events.append({"type": "roar", "at": [self.x, self.y], "scared": scared})
        return len(scared)

    def push(self) -> None:
        """Elephant: push the rock right ahead one square further. On open ground it stays
        a rock; into water it sinks and fills the water, so the way across is open."""
        rock = self._ahead()
        if rock not in self.walls:
            raise LearnerError(
                t("There's no rock right ahead to `{name}()`.", name=self._name("push")),
                kind="bump",
            )
        x, y = self._ahead(2)
        if (
            not self._inside(x, y)
            or (x, y) in self.walls
            or (x, y) in self.items
            or self.terrain.get((x, y)) == TREE
        ):
            self._bump(t("The rock won't move: something is in the way behind it."))
        self.walls.discard(rock)
        fill = self.terrain.get((x, y)) == WATER
        if fill:
            del self.terrain[(x, y)]
        else:
            self.walls.add((x, y))
        self.events.append({"type": "push", "from": list(rock), "to": [x, y], "fill": fill})

    def peek(self) -> int:
        """Giraffe: look over rocks, trees and water; how many squares ahead the next item
        is, or 0 when there is none in that line."""
        distance = 1
        while True:
            spot = self._ahead(distance)
            if not self._inside(*spot):
                return self._sense("peek", 0)
            if spot in self.items:
                return self._sense("peek", distance)
            distance += 1

    def gallop(self, n: int = 1) -> None:
        """Zebra: gallop ``n`` squares ahead, leaping over water; rocks and trees stop it."""
        name = self._name("gallop")
        if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= MAX_GALLOP:
            raise LearnerError(
                t(
                    "`{name}` needs a whole number from 1 to {most}, like `{name}(2)`.",
                    name=name,
                    most=MAX_GALLOP,
                ),
                kind="type",
            )
        animal = self.pack.animal_name()
        for distance in range(1, n + 1):
            x, y = self._ahead(distance)
            if not self._inside(x, y):
                self._bump(
                    t(
                        "Bump! The {animal} reached the edge of the {world}.",
                        animal=animal,
                        world=self.pack.world_name(),
                    )
                )
            if (x, y) in self.walls or self.terrain.get((x, y)) == TREE:
                self._bump(t("Bump! The {animal} galloped into something.", animal=animal))
        x, y = self._ahead(n)
        if self.terrain.get((x, y)) == WATER:
            self._bump(t("Splash! The {animal} can't land in the water.", animal=animal))
        self._enter(x, y)  # thin ice and guards still count where it lands
        self.events.append({"type": "gallop", "from": [self.x, self.y], "to": [x, y]})
        self.x, self.y = x, y
        self.hidden = False

    def _rock_ahead(self, trick: str) -> tuple[int, int]:
        rock = self._ahead()
        if rock not in self.walls:
            raise LearnerError(
                t("There's no rock right ahead to `{name}()`.", name=self._name(trick)),
                kind="bump",
            )
        return rock

    def smash(self) -> None:
        """Gorilla: smash the rock right ahead to bits, so the way is open."""
        rock = self._rock_ahead("smash")
        self.walls.discard(rock)
        self.events.append({"type": "smash", "at": list(rock)})

    def scout(self) -> int:
        """Hyena: how many things are still lying about in the whole world."""
        return self._sense("scout", self.remaining())

    def look_around(self) -> list[str]:
        """Lemur: the sides with an item in a straight line, among ``"left"``, ``"ahead"``,
        ``"right"`` and ``"behind"`` (rocks block the view)."""
        index = CLOCKWISE.index(self.facing)
        seen = []
        for side, turn in (*SIDES, ("behind", 2)):
            dx, dy = DIRECTIONS[CLOCKWISE[(index + turn) % 4]]
            x, y = self.x + dx, self.y + dy
            while self._inside(x, y) and (x, y) not in self.walls:
                if (x, y) in self.items:
                    seen.append(side)
                    break
                x, y = x + dx, y + dy
        return self._sense("look_around", seen)

    def _run(self, kind: str) -> int:
        """Run ahead until something is in the way (the leopard also stops on an item)."""
        ran = 0
        while True:
            x, y = self._ahead()
            blocked = not self._inside(x, y) or (x, y) in self.walls
            if blocked or self.terrain.get((x, y)) in (WATER, TREE):
                break
            self._enter(x, y)
            self.events.append({"type": "move", "from": [self.x, self.y], "to": [x, y], kind: True})
            self.x, self.y = x, y
            self.hidden = False
            ran += 1
            if kind == "sprint" and (x, y) in self.items:
                break
        return ran

    def sprint(self) -> int:
        """Leopard: sprint ahead and stop on the next item, or before something in the way.
        Returns the squares run."""
        return self._run("sprint")

    def swim(self, n: int = 1) -> None:
        """Tiger: go ``n`` squares ahead, swimming through water; rocks and trees stop it."""
        name = self._name("swim")
        if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= MAX_GALLOP:
            raise LearnerError(
                t(
                    "`{name}` needs a whole number from 1 to {most}, like `{name}(2)`.",
                    name=name,
                    most=MAX_GALLOP,
                ),
                kind="type",
            )
        animal = self.pack.animal_name()
        for _ in range(n):
            x, y = self._ahead()
            if not self._inside(x, y):
                self._bump(
                    t(
                        "Bump! The {animal} reached the edge of the {world}.",
                        animal=animal,
                        world=self.pack.world_name(),
                    )
                )
            if (x, y) in self.walls:
                self._bump(t("Bump! The {animal} walked into a wall.", animal=animal))
            wet = self.terrain.get((x, y)) == WATER
            if not wet:
                self._enter(x, y)
            self.events.append(
                {"type": "move", "from": [self.x, self.y], "to": [x, y], "swim": wet}
            )
            self.x, self.y = x, y
            self.hidden = False

    def jump(self) -> None:
        """Gazelle: leap over the rock right ahead and land behind it."""
        self._rock_ahead("jump")
        x, y = self._ahead(2)
        if (
            not self._inside(x, y)
            or (x, y) in self.walls
            or self.terrain.get((x, y)) in (WATER, TREE)
        ):
            self._bump(
                t(
                    "The {animal} has nowhere to land on the other side.",
                    animal=self.pack.animal_name(),
                )
            )
        self._enter(x, y)
        self.events.append({"type": "jump", "from": [self.x, self.y], "to": [x, y]})
        self.x, self.y = x, y
        self.hidden = False

    def drink(self) -> None:
        """Hippo: drink up the water right ahead, so it can walk there."""
        ahead = self._ahead()
        if self.terrain.get(ahead) != WATER:
            raise LearnerError(
                t("There's no water right ahead to `{name}()`.", name=self._name("drink")),
                kind="bump",
            )
        del self.terrain[ahead]
        self.events.append({"type": "drink", "at": list(ahead)})

    def charge(self) -> int:
        """Rhino: charge ahead until something is in the way; a rock there is smashed.
        Returns the squares run."""
        ran = self._run("charge")
        rock = self._ahead()
        if rock in self.walls:
            self.walls.discard(rock)
            self.events.append({"type": "smash", "at": list(rock)})
        return ran

    # --- sensors -------------------------------------------------------------------

    def _ahead(self, distance: int = 1) -> tuple[int, int]:
        dx, dy = DIRECTIONS[self.facing]
        return self.x + dx * distance, self.y + dy * distance

    def _sense(self, what: str, result: Any) -> Any:
        self.events.append({"type": "sense", "what": what, "result": result})
        return result

    def is_blocked(self) -> bool:
        """True when a wall or the edge of the world is right ahead."""
        x, y = self._ahead()
        blocked = not self._inside(x, y) or (x, y) in self.walls
        return self._sense("is_blocked", blocked or self.terrain.get((x, y)) in (WATER, TREE))

    def item_here(self) -> str:
        """The item on this square (``"banana"``), or ``""`` when there is none."""
        tile = self.items.get((self.x, self.y))
        return self._sense("item_here", self.pack.item_name(tile) if tile else "")

    def item_ahead(self) -> str:
        """The item on the square ahead, or ``""``."""
        tile = self.items.get(self._ahead())
        return self._sense("item_ahead", self.pack.item_name(tile) if tile else "")

    # --- reading the world -------------------------------------------------------

    def drain_events(self) -> list[dict[str, Any]]:
        events, self.events = self.events, []
        return events

    def remaining(self, item: str | None = None) -> int:
        return sum(1 for tile in self.items.values() if item is None or tile == item)

    def render(self) -> str:
        rows = []
        for y in range(self.height):
            row = []
            for x in range(self.width):
                if (x, y) == (self.x, self.y):
                    row.append(ARROWS[self.facing])
                elif (x, y) in self.walls:
                    row.append(WALL)
                else:
                    row.append(self.items.get((x, y), self.terrain.get((x, y), EMPTY)))
            rows.append("".join(row))
        return "\n".join(rows)

    def to_dict(self) -> dict[str, Any]:
        return {
            "size": [self.width, self.height],
            "position": [self.x, self.y],
            "facing": self.facing,
            "items": [[x, y, tile] for (x, y), tile in sorted(self.items.items())],
            "collected": dict(self.collected),
            "said": list(self.said),
            "terrain": [[x, y, kind] for (x, y), kind in sorted(self.terrain.items())],
            "built": dict(self.built),
            "files": dict(self.files),
            "elapsed": self.elapsed,
        }
