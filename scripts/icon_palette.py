"""The block icon palette: one base picture per group, and a badge per block.

Blocks of one group share a picture, so a child sees at a glance which blocks belong
together: every moving block has the feet, every loop the ring, every question the fork.
A block that is a variation of the group's idea shows that picture with a small badge in its
corner saying what it adds: the feet with an arrow to the left is "turn left", the loop ring
with a stop sign is "stop the loop".

    uv run python scripts/icon_palette.py OUT        # SVG files for every icon it designs
    uv run codezoo icons import OUT --dry-run       # what would change
    uv run codezoo icons import OUT                 # into web/block-icons.js

The SVGs are on a 100 × 100 grid (the importer scales them onto the icons' 24 grid). Solid
parts are fill="#000" (the icon's colour on a block), lines take the icon's ink; white is
white. Icons this script doesn't name (print, say's printer, the game's score, the notes…)
are left as they are.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mse_codezoo.block_icons import load_icons  # noqa: E402

# --- placing a drawing ------------------------------------------------------------------
# Drawings are composed with numbers, not transforms: a shape moved or scaled keeps the line
# width every icon shares (an SVG transform would make its lines thinner too).

NUM = re.compile(r"-?\d*\.?\d+(?:e-?\d+)?")


def _fmt(v: float) -> str:
    return f"{round(v, 2):g}"


def _path(d: str, dx: float, dy: float, s: float, flip: bool) -> str:
    """Absolute path data (M L H V C S Q T A Z) moved, scaled and maybe mirrored (x -> 100-x)."""
    out = []
    for cmd, args in re.findall(r"([MLHVCSQTAZ])([^MLHVCSQTAZ]*)", d):
        nums = [float(n) for n in NUM.findall(args)]
        X = lambda x: (100 - x if flip else x) * s + dx  # noqa: E731
        Y = lambda y: y * s + dy  # noqa: E731
        if cmd in "MLCSQT":
            nums = [X(v) if i % 2 == 0 else Y(v) for i, v in enumerate(nums)]
        elif cmd == "H":
            nums = [X(v) for v in nums]
        elif cmd == "V":
            nums = [Y(v) for v in nums]
        elif cmd == "A":
            fixed = []
            for i in range(0, len(nums), 7):
                rx, ry, rot, large, sweep, x, y = nums[i : i + 7]
                if flip:
                    sweep = 1 - sweep
                    rot = -rot
                fixed += [rx * s, ry * s, rot, large, sweep, X(x), Y(y)]
            nums = fixed
        out.append(cmd + " ".join(_fmt(v) for v in nums))
    return " ".join(out)


SHAPE = re.compile(r"<(\w+)([^>]*?)/>")
ATTR = re.compile(r'([\w-]+)="([^"]*)"')


def place(svg: str, dx: float = 0, dy: float = 0, s: float = 1, flip: bool = False) -> str:
    """Shapes (no groups, no transforms but rotate) moved by (dx, dy), scaled by s around 0."""

    def one(m: re.Match) -> str:
        tag, attrs = m.group(1), dict(ATTR.findall(m.group(2)))
        X = lambda x: (100 - float(x) if flip else float(x)) * s + dx  # noqa: E731
        Y = lambda y: float(y) * s + dy  # noqa: E731
        for k in ("cx", "x1", "x2"):
            if k in attrs:
                attrs[k] = _fmt(X(attrs[k]))
        for k in ("cy", "y", "y1", "y2"):
            if k in attrs:
                attrs[k] = _fmt(Y(attrs[k]))
        if "x" in attrs:  # a rect: its left edge, mirrored it is the right one
            x = float(attrs["x"])
            w = float(attrs.get("width", 0))
            attrs["x"] = _fmt(X(x + w) if flip else X(x))
        for k in ("r", "rx", "ry", "width", "height"):
            if k in attrs:
                attrs[k] = _fmt(float(attrs[k]) * s)
        if "d" in attrs:
            attrs["d"] = _path(attrs["d"], dx, dy, s, flip)
        if "points" in attrs:
            vals = [float(v) for v in NUM.findall(attrs["points"])]
            pts = [(X(vals[i]), Y(vals[i + 1])) for i in range(0, len(vals), 2)]
            attrs["points"] = " ".join(f"{_fmt(x)},{_fmt(y)}" for x, y in pts)
        if "transform" in attrs:
            a, cx, cy = (float(v) for v in NUM.findall(attrs["transform"]))
            attrs["transform"] = f"rotate({_fmt(-a if flip else a)} {_fmt(X(cx))} {_fmt(Y(cy))})"
        return f"<{tag} " + " ".join(f'{k}="{v}"' for k, v in attrs.items()) + "/>"

    return SHAPE.sub(one, svg)


# --- the groups' pictures (100 × 100, filling it) ---------------------------------------

FILL = 'fill="#000"'
WHITE = 'fill="#fff"'

BASES = {
    # moving: two footprints, walking
    "feet": (
        f'<ellipse cx="34" cy="68" rx="12" ry="19" transform="rotate(-10 34 68)" {FILL}/>'
        f'<circle cx="24" cy="42" r="3.6" {FILL}/><circle cx="30.5" cy="39" r="3.8" {FILL}/>'
        f'<circle cx="37" cy="39" r="3.6" {FILL}/><circle cx="43" cy="41.5" r="3.2" {FILL}/>'
        f'<ellipse cx="66" cy="40" rx="12" ry="19" transform="rotate(10 66 40)" {FILL}/>'
        f'<circle cx="57" cy="14.5" r="3.2" {FILL}/><circle cx="63" cy="12" r="3.6" {FILL}/>'
        f'<circle cx="69.5" cy="12" r="3.8" {FILL}/><circle cx="76" cy="14.5" r="3.6" {FILL}/>'
    ),
    # the animal's own actions: an open hand (palm, four fingers, thumb), as in ✋; the
    # fingers' edges meet in a line, so each finger reads on its own
    "hand": (
        '<path d="M36 94 Q24 90 20 76 L10 54 Q6 44 14 42 Q20 40 25 48 L30 58 '
        "L30 22 Q30 14 37 14 Q44 14 44 22 L44 48 "
        "L45 14 Q45 6 52 6 Q59 6 59 14 L59 48 "
        "L60 18 Q60 10 67 10 Q74 10 74 18 L74 50 "
        'L75 30 Q75 23 81.5 23 Q88 23 88 30 L88 68 Q88 94 62 94 Z" '
        f'{FILL}/>'
        '<path d="M42 70 Q52 76 64 70" fill="none"/>'
    ),
    # looking around: an eye
    "eye": (
        f'<path d="M8 50 Q50 8 92 50 Q50 92 8 50 Z" {WHITE}/>'
        f'<circle cx="50" cy="50" r="17" {FILL}/><circle cx="50" cy="50" r="6" fill="#fff" stroke="none"/>'
    ),
    # tricks: a four-point sparkle
    "sparkle": (
        f'<path d="M50 8 Q55 45 92 50 Q55 55 50 92 Q45 55 8 50 Q45 45 50 8 Z" {FILL}/>'
    ),
    # loops: a ring that comes round again
    "ring": (
        '<path d="M50 12 A38 38 0 1 1 15 65" fill="none"/>'
        f'<path d="M44 0 L66 12 L44 24 Z" {FILL}/>'
    ),
    # questions and choices: a path forking in two
    "fork": (
        '<path d="M50 92 V54 L18 22 M50 54 L82 22" fill="none"/>'
        '<path d="M14 40 V18 H36" fill="none"/><path d="M64 18 H86 V40" fill="none"/>'
        f'<circle cx="50" cy="54" r="7" {FILL}/>'
    ),
    # variables: a box with a lid, that keeps something
    "box": (
        f'<rect x="12" y="38" width="76" height="52" rx="9" {FILL}/>'
        f'<path d="M30 14 H70 L80 32 H20 Z" {FILL}/>'
        f'<rect x="36" y="54" width="28" height="18" rx="4" {WHITE}/>'
    ),
    # lists: a card of rows
    "list": (
        f'<rect x="14" y="8" width="72" height="84" rx="10" {WHITE}/>'
        f'<circle cx="30" cy="30" r="6" {FILL}/><circle cx="30" cy="50" r="6" {FILL}/>'
        f'<circle cx="30" cy="70" r="6" {FILL}/>'
        '<path d="M44 30 H72 M44 50 H72 M44 70 H66" fill="none"/>'
    ),
    # dictionaries: the containers' card too, each row a key (a tag) and its value
    "dict": (
        f'<rect x="10" y="8" width="80" height="84" rx="10" {WHITE}/>'
        f'<rect x="20" y="22" width="22" height="14" rx="4" {FILL}/>'
        f'<rect x="20" y="43" width="22" height="14" rx="4" {FILL}/>'
        f'<rect x="20" y="64" width="22" height="14" rx="4" {FILL}/>'
        '<path d="M52 29 H78 M52 50 H78 M52 71 H72" fill="none"/>'
    ),
    # commands of your own: a block, as in the palette
    "block": (
        f'<path d="M10 24 H32 L38 32 H54 L60 24 H90 V76 H60 L54 84 H38 L32 76 H10 Z" {FILL}/>'
    ),
    # things that take time (async): a stopwatch
    "stopwatch": (
        f'<circle cx="50" cy="56" r="38" {WHITE}/>'
        f'<rect x="40" y="4" width="20" height="10" rx="3" {FILL}/>'
        '<path d="M50 14 V18 M80 22 L86 16" fill="none"/>'
        '<path d="M50 34 V56 L66 66" fill="none"/>'
        f'<circle cx="50" cy="56" r="5" {FILL}/>'
    ),
    # errors: a warning sign
    "warning": (
        f'<path d="M50 8 L94 86 H6 Z" {FILL}/>'
        '<path d="M50 36 V58" stroke="#fff" stroke-width="4"/>'
        '<circle cx="50" cy="72" r="4" fill="#fff" stroke="none"/>'
    ),
}

# --- the badges: what a block adds to its group's picture (100 × 100, filling it) ------
BADGE_ART = {
    # moving
    "turn-left": (
        '<path d="M66 86 V52 Q66 32 46 32 H30" fill="none"/>'
        f'<path d="M36 14 L14 32 L36 50 Z" {FILL}/>'
    ),
    "turn-right": None,  # turn-left, mirrored
    "go": f'<path d="M14 50 H62" fill="none"/><path d="M56 26 L88 50 L56 74 Z" {FILL}/>',
    # actions
    "fruit": (
        f'<circle cx="50" cy="58" r="30" {FILL}/>'
        f'<path d="M50 28 Q58 12 74 16 Q64 30 50 28 Z" {FILL}/>'
    ),
    "log": (
        f'<rect x="10" y="32" width="80" height="36" rx="18" {FILL}/>'
        f'<circle cx="72" cy="50" r="12" {WHITE}/><circle cx="72" cy="50" r="4" {FILL}/>'
    ),
    "tentacle": (
        '<path d="M14 88 Q20 30 60 22 Q88 20 84 46 Q80 64 62 56 Q50 48 62 40" fill="none"/>'
        f'<circle cx="34" cy="62" r="5" {FILL}/><circle cx="48" cy="40" r="5" {FILL}/>'
    ),
    # sensors
    "wall": (
        f'<rect x="10" y="18" width="80" height="64" rx="4" {FILL}/>'
        '<path d="M10 40 H90 M10 60 H90 M40 18 V40 M66 40 V60 M36 60 V82" '
        'stroke="#fff" fill="none"/>'
    ),
    "here": (
        f'<rect x="14" y="14" width="72" height="72" rx="8" {WHITE}/>'
        f'<circle cx="50" cy="50" r="16" {FILL}/>'
    ),
    "ahead": (
        '<path d="M8 50 H52" fill="none"/><path d="M40 34 L58 50 L40 66" fill="none"/>'
        f'<circle cx="78" cy="50" r="14" {FILL}/>'
    ),
    # loops
    "times": (
        f'<circle cx="22" cy="50" r="11" {FILL}/><circle cx="50" cy="50" r="11" {FILL}/>'
        f'<circle cx="78" cy="50" r="11" {FILL}/>'
    ),
    "question": (
        '<path d="M30 34 Q30 12 50 12 Q72 12 72 32 Q72 46 50 52 V64" fill="none" stroke-width="4"/>'
        f'<circle cx="50" cy="84" r="7" {FILL}/>'
    ),
    "stop": (
        '<polygon points="32,8 68,8 92,32 92,68 68,92 32,92 8,68 8,32" fill="#e2412f"/>'
        '<path d="M28 50 H72" stroke="#fff" stroke-width="4"/>'
    ),
    "skip": (
        '<path d="M10 66 Q40 4 74 52" fill="none"/>'
        f'<path d="M60 52 L82 66 L84 40 Z" {FILL}/>'
        f'<circle cx="26" cy="80" r="8" {FILL}/>'
    ),
    "each": (
        f'<circle cx="22" cy="28" r="9" {FILL}/><path d="M40 28 H86" fill="none"/>'
        f'<circle cx="22" cy="72" r="9" {FILL}/><path d="M40 72 H86" fill="none"/>'
        '<path d="M22 44 V56" fill="none"/>'
    ),
    # questions
    "nope": (
        f'<circle cx="50" cy="50" r="36" {WHITE}/>'
        '<path d="M26 74 L74 26" fill="none"/>'
    ),
    "three": (
        '<path d="M50 92 V40 M50 40 L16 12 M50 40 L84 12 M50 40 V8" fill="none"/>'
        f'<circle cx="50" cy="40" r="8" {FILL}/>'
    ),
    "tag": f'<path d="M10 26 H62 L90 50 L62 74 H10 Z" {FILL}/><circle cx="28" cy="50" r="7" {WHITE}/>',
    "any": (
        '<path d="M50 10 V90 M15 30 L85 70 M15 70 L85 30" fill="none" stroke-width="4"/>'
    ),
    # variables, text, lists
    "into": f'<path d="M50 8 V56" fill="none"/><path d="M26 46 L50 88 L74 46 Z" {FILL}/>',
    "updown": (
        f'<path d="M30 10 L52 40 H8 Z" {FILL}/><path d="M30 40 V86" fill="none"/>'
        f'<path d="M70 90 L48 60 H92 Z" {FILL}/><path d="M70 60 V14" fill="none"/>'
    ),
    "outside": (
        f'<circle cx="50" cy="50" r="40" {WHITE}/>'
        '<path d="M10 50 H90 M50 10 Q24 50 50 90 Q76 50 50 10" fill="none"/>'
    ),
    "letter": (
        f'<path d="M14 90 L42 10 H58 L86 90 H70 L63 68 H37 L30 90 Z" {FILL}/>'
        f'<path d="M42 54 H58 L50 28 Z" {WHITE}/>'
    ),
    "plus": f'<path d="M50 12 V88 M12 50 H88" fill="none" stroke-width="4"/>',
    "count": (
        '<path d="M20 14 V86 M40 14 V86 M60 14 V86 M80 14 V86 M8 64 L92 36" fill="none"/>'
    ),
    "key": (
        f'<circle cx="30" cy="50" r="20" {FILL}/><circle cx="30" cy="50" r="7" {WHITE}/>'
        '<path d="M50 50 H92 M80 50 V68 M92 50 V64" fill="none"/>'
    ),
    "pair": (
        f'<rect x="8" y="22" width="32" height="56" rx="14" {FILL}/>'
        f'<rect x="60" y="22" width="32" height="56" rx="14" {FILL}/><path d="M40 50 H60" fill="none"/>'
    ),
    # commands of your own
    "pencil": (
        f'<path d="M22 92 L8 92 L8 78 L68 18 L82 32 Z" {FILL}/>'
        '<path d="M58 28 L72 42" fill="none"/>'
    ),
    "play": f'<path d="M24 10 L88 50 L24 90 Z" {FILL}/>',
    "bulb": (
        f'<path d="M50 6 A30 30 0 0 1 68 60 V72 H32 V60 A30 30 0 0 1 50 6 Z" {FILL}/>'
        '<path d="M36 84 H64 M42 94 H58" fill="none"/>'
    ),
    "back": (
        '<path d="M86 14 V48 Q86 62 72 62 H22" fill="none"/>'
        f'<path d="M34 40 L8 62 L34 84 Z" {FILL}/>'
    ),
    "lambda": '<path d="M18 12 Q38 10 48 34 L78 92 M50 40 L22 92" fill="none" stroke-width="4"/>',
    "gift": (
        f'<rect x="10" y="36" width="80" height="56" rx="6" {FILL}/>'
        '<path d="M50 36 V92" stroke="#fff"/>'
        '<path d="M50 36 Q30 6 20 22 Q16 34 50 36 Q84 34 80 22 Q70 6 50 36" fill="none"/>'
    ),
    "book": (
        f'<path d="M50 20 Q30 8 8 14 V86 Q30 80 50 92 Q70 80 92 86 V14 Q70 8 50 20 Z" {FILL}/>'
        '<path d="M50 20 V92" stroke="#fff"/>'
    ),
    "bolt": f'<path d="M60 4 L18 56 H46 L36 96 L82 40 H54 Z" {FILL}/>',
    "hourglass": (
        f'<path d="M18 6 H82 L50 50 L82 94 H18 L50 50 Z" {WHITE}/>'
        f'<path d="M32 84 L50 62 L68 84 Z" {FILL}/>'
    ),
    "house": (
        f'<path d="M8 46 L50 8 L92 46 V92 H8 Z" {FILL}/>'
        f'<rect x="38" y="58" width="24" height="34" rx="3" {WHITE}/>'
    ),
    # errors
    "throw": f'<path d="M50 92 V40" fill="none"/><path d="M22 46 L50 6 L78 46 Z" {FILL}/>',
    "shield": (
        f'<path d="M50 6 L88 20 V50 Q88 80 50 94 Q12 80 12 50 V20 Z" {FILL}/>'
        '<path d="M32 50 L46 64 L70 36" stroke="#fff" fill="none"/>'
    ),
}
BADGE_ART["turn-right"] = place(BADGE_ART["turn-left"], flip=True)
# questions: every one ends in True or False, so the group's picture is a question mark
# (as the loop that repeats while something holds asks it too); the badge says which
BASES["question"] = (
    '<path d="M24 30 Q24 6 50 6 Q78 6 78 30 Q78 48 50 56 V70" fill="none" stroke-width="4"/>'
    f'<circle cx="50" cy="88" r="8" {FILL}/>'
)
BADGE_ART["fork"] = place(BASES["fork"], 4, 4, 0.92)
BADGE_ART["compare"] = (
    '<path d="M30 26 L8 50 L30 74 M70 26 L92 50 L70 74 M38 40 H62 M38 60 H62" fill="none"/>'
)
# and / or in the True / False pictures: and is a plus and a plus (both must be True), or a
# plus and a minus (one True is enough)
PLUS = "M{x0} 43 H{a} V28 H{b} V43 H{x1} V57 H{b} V72 H{a} V57 H{x0} Z"


def _plus(cx: float) -> str:
    d = PLUS.format(x0=cx - 22, x1=cx + 22, a=cx - 7, b=cx + 7)
    return f'<path d="{d}" fill="#2e9d4a" stroke="none"/>'


BADGE_ART["and"] = _plus(26) + _plus(74)
BADGE_ART["or"] = _plus(26) + '<rect x="52" y="43" width="44" height="14" rx="3" fill="#d9433a" stroke="none"/>'
# if: the forking path, a plus at the end of the way taken for True (the other way stays
# empty); if … else: a plus on one way and a minus on the other, a way for each answer
FORK_WAYS = (
    '<path d="M50 98 V66 L24 42 M50 66 L76 42" fill="none"/>'
    f'<circle cx="50" cy="66" r="6" {FILL}/>'
)
YES_END = '<path d="M2 14 H14 V2 H30 V14 H42 V30 H30 V42 H14 V30 H2 Z" fill="#2e9d4a" stroke="none"/>'
NO_END = '<rect x="58" y="14" width="40" height="16" rx="3" fill="#d9433a" stroke="none"/>'
BADGE_ART["yes"] = FORK_WAYS + YES_END
BADGE_ART["yes-no"] = FORK_WAYS + YES_END + NO_END


def badge(name: str) -> str:
    """A badge in the lower right corner: a white disc with the modifier inside."""
    cx, cy, r = 70, 70, 30
    inner = place(BADGE_ART[name], cx - r * 0.74, cy - r * 0.74, r * 1.48 / 100)
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" {WHITE}/>{inner}'


def with_badge(base: str, name: str) -> str:
    """The group's picture, smaller in the upper left, and the badge over its corner."""
    return place(BASES[base], 0, 0, 0.66) + badge(name)


# block icon name -> its drawing
DESIGN = {
    # moving: the feet
    "step": BASES["feet"],
    "turn-left": with_badge("feet", "turn-left"),
    "turn-right": with_badge("feet", "turn-right"),
    "go": with_badge("feet", "go"),
    # actions: the hand
    "grab": with_badge("hand", "fruit"),
    "build": with_badge("hand", "log"),
    "reach": with_badge("hand", "tentacle"),
    # looking around: the eye
    "sensor-is-blocked": with_badge("eye", "wall"),
    "sensor-item-here": with_badge("eye", "here"),
    "sensor-item-ahead": with_badge("eye", "ahead"),
    # loops: the ring
    "repeat": BASES["ring"],
    "repeat-while": with_badge("ring", "question"),
    "stop-loop": with_badge("ring", "stop"),
    "skip-turn": with_badge("ring", "play"),  # continue: play on, the next turn
    "for-each": with_badge("ring", "each"),
    # questions and choices: the question mark (each ends in True or False)
    "if": with_badge("question", "yes"),
    "if-else": with_badge("question", "yes-no"),
    "not": with_badge("question", "nope"),
    "compare": with_badge("question", "compare"),  # less, equal, more: all in its menu
    "logic-and": with_badge("question", "and"),
    "logic-or": with_badge("question", "or"),
    # the answers themselves: True a green plus, False a red minus
    "bool-true": '<path d="M38 8 H62 V38 H92 V62 H62 V92 H38 V62 H8 V38 H38 Z" fill="#2e9d4a"/>',
    "bool-false": '<rect x="8" y="38" width="84" height="24" rx="4" fill="#d9433a"/>',
    "match": with_badge("question", "three"),
    "case": with_badge("question", "tag"),
    "case-else": with_badge("question", "any"),
    # variables and values: the box
    "set": with_badge("box", "into"),
    "change": with_badge("box", "updown"),
    "global": with_badge("box", "outside"),
    "text-of": with_badge("box", "letter"),
    # containers: lists are a card of rows
    "append": with_badge("list", "plus"),
    "how-many": with_badge("list", "count"),
    # dictionaries: the card, its rows keys and values
    "get": with_badge("dict", "key"),
    "pairs": with_badge("dict", "pair"),
    # commands of your own: the block
    "teach": with_badge("block", "pencil"),
    "do": with_badge("block", "play"),
    "answer-of": with_badge("block", "bulb"),
    "give-back": with_badge("block", "back"),
    "lambda": with_badge("block", "lambda"),
    "hand-out": with_badge("block", "gift"),
    "import": with_badge("block", "book"),
    "when": with_badge("block", "bolt"),
    # things that take time (async): the stopwatch
    "teach-async": with_badge("stopwatch", "pencil"),
    "wait-for": with_badge("stopwatch", "hourglass"),
    "class": with_badge("block", "house"),
    # errors: the warning sign
    "raise": with_badge("warning", "throw"),
    "try": with_badge("warning", "shield"),
    # tricks: the sparkle
    "trick": BASES["sparkle"],
}

# the group colour each icon wears (the block's own colour family)
COLOURS = {
    "loop": "#59c059",
    "func": "#995ba5",
    "async": "#5c6bc0",
}
RECOLOUR = {
    "stop-loop": COLOURS["loop"],  # the stop badge is red of its own; the icon is a loop's
    "teach-async": COLOURS["async"],
    "wait-for": COLOURS["async"],
    "class": COLOURS["func"],  # a class is a command of your own's kind, not a container
    "raise": "#d65c5c",
}


TRICK_PREFIX = '<g transform="translate(0 12) scale(0.82)">'
TRICK_SPARKLE = '<circle cx="83" cy="17"'


def trick_with_sparkle(draw: str) -> str:
    """A trick's own picture with the tricks' sparkle in its corner (the trick drawings are
    kept as the designer drew them; the sparkle says they all belong together)."""
    inner = draw.removeprefix('<g transform="scale(0.24)">').removesuffix("</g>")
    while inner.startswith(TRICK_PREFIX):  # already has its sparkle: start from its own picture
        inner = inner[len(TRICK_PREFIX) : inner.rindex(TRICK_SPARKLE)].removesuffix("</g>")
    spark = place(BASES["sparkle"], 66, 0, 0.34)
    return (
        f"{TRICK_PREFIX}{inner}</g>"
        f'{TRICK_SPARKLE} r="17" {WHITE}/>{spark}'
    )


# icons that are a sign set in bold rather than a drawing: print writes text, so its
# picture is text
SIGNS = {"print": "abc"}


def sign_svg(text: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
        f'<text x="12" y="12.5" font-weight="700" text-anchor="middle">{text}</text></svg>\n'
    )


def svg(drawing: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none" '
        'stroke="#000" stroke-linecap="round" stroke-linejoin="round">'
        f"{drawing}</svg>\n"
    )


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    icons = load_icons()
    by_name = {icon["name"]: icon for icon in icons.values()}
    listing = []
    for icon in icons.values():
        name = icon["name"]
        drawing = DESIGN.get(name)
        if name in SIGNS:  # a sign set in bold on the disc, instead of a drawing
            (out / f"{name}.svg").write_text(sign_svg(SIGNS[name]), encoding="utf-8", newline="\n")
        if drawing is None and name.startswith("trick-") and "draw" in icon:
            drawing = trick_with_sparkle(icon["draw"])
        colour = RECOLOUR.get(name, icon["colour"])
        listing.append({"file": f"{name}.svg", "colour": colour})
        if drawing is not None:
            (out / f"{name}.svg").write_text(svg(drawing), encoding="utf-8", newline="\n")
    missing = set(DESIGN) - set(by_name)
    if missing:
        raise SystemExit(f"no such icons: {sorted(missing)}")
    (out / "icons.json").write_text(json.dumps(listing, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(list(out.glob('*.svg')))} icons to {out}")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "icon-palette"))
