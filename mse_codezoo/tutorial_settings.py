"""How a tutorial video looks: every visual setting of the page, by name.

The page keeps its settings in the browser (localStorage: Look and feel, the 2D/3D view,
the panes, each part's zoom, the bars between the panes...). A recording starts with an
empty browser, so each setting here is written there before the page opens, and the page
looks as a child would have set it up. A few are not kept by the page (the blocks' size,
the stage's speed): those go to tutor.js in the address.

Settings come from, each over the one before: the defaults here, the script's own
``"settings"`` (``content/tutorials/<level>.json``), a ``--config`` file (a JSON object),
and ``--set name=value`` on the command line. ``codezoo tutorial --list-settings`` prints
them all.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from mse_codezoo.levels import ANIMALS_DIR

PANES = ("blocks", "code", "console")
DARK_THEMES = ("night-safari", "cozy-campfire", "deep-ocean", "cosmic-space")
LIGHT_THEMES = ("sunny-meadow", "morning-sky", "peach-sorbet", "botanical-mint")


class SettingError(ValueError):
    pass


@dataclass(frozen=True)
class Setting:
    name: str
    help: str
    default: Any  # None: the page's own default (nothing is written)
    kind: str = "choice"  # choice, bool, number, panes, size, text
    choices: tuple[str, ...] = ()
    low: float = 0
    high: float = 0
    # where it goes: ("look", key) in Look and feel, ("store", key) its own storage key,
    # ("zoom", part), ("split", bar), ("url", param), ("panes"|"debug", key), ("size",)
    where: tuple[str, ...] = ()

    def parse(self, raw: Any) -> Any:
        """The value from JSON (already typed) or from the command line (text)."""
        text = str(raw).strip()
        if self.kind == "bool":
            if isinstance(raw, bool):
                return raw
            if text.lower() in ("1", "true", "yes", "on"):
                return True
            if text.lower() in ("0", "false", "no", "off"):
                return False
            raise SettingError(f"{self.name}: on or off, not {text!r}")
        if self.kind == "number":
            try:
                value = float(raw)
            except (TypeError, ValueError):
                raise SettingError(f"{self.name}: a number, not {text!r}") from None
            if not self.low <= value <= self.high:
                raise SettingError(
                    f"{self.name}: from {self.low:g} to {self.high:g}, not {value:g}"
                )
            return value
        if self.kind == "panes":
            items = raw if isinstance(raw, list) else [p for p in text.split(",") if p.strip()]
            items = [str(p).strip() for p in items]
            if text.lower() == "none":
                items = []
            wrong = [p for p in items if p not in PANES]
            if wrong:
                raise SettingError(
                    f"{self.name}: panes are {', '.join(PANES)} (or none), not {wrong}"
                )
            return [p for p in PANES if p in items]
        if self.kind == "size":
            try:
                width, height = (int(n) for n in text.lower().split("x"))
            except ValueError:
                raise SettingError(f"{self.name}: like 1920x1080, not {text!r}") from None
            if not (320 <= width <= 3840 and 240 <= height <= 2160):
                raise SettingError(f"{self.name}: from 320x240 to 3840x2160")
            return f"{width}x{height}"
        if self.kind == "text":
            return text
        if text not in self.choices:
            raise SettingError(f"{self.name}: one of {', '.join(self.choices)}, not {text!r}")
        return text

    def describe(self) -> str:
        if self.kind == "bool":
            values = "on | off"
        elif self.kind == "number":
            values = f"{self.low:g} to {self.high:g}"
        elif self.kind == "panes":
            values = f"a list of {', '.join(PANES)}, or none"
        elif self.kind == "size":
            values = "WIDTHxHEIGHT"
        elif self.kind == "text":
            values = "text"
        else:
            values = " | ".join(self.choices)
        default = "the page's own" if self.default is None else _show(self.default)
        return f"{values}  (default: {default})"


def _show(value: Any) -> str:
    if isinstance(value, bool):
        return "on" if value else "off"
    if isinstance(value, list):
        return ",".join(value) or "none"
    if isinstance(value, float):
        return f"{value:g}"
    return str(value)


def _animals() -> tuple[str, ...]:
    return ("level", *sorted(p.name for p in ANIMALS_DIR.iterdir() if (p / "pack.json").is_file()))


def _zoom(part: str, what: str) -> Setting:
    return Setting(
        f"zoom-{part}", f"zoom of {what}", None, "number", low=0.4, high=4, where=("zoom", part)
    )


def _split(bar: str, what: str) -> Setting:
    return Setting(f"split-{bar}", what, None, "number", low=100, high=3000, where=("split", bar))


SETTINGS: dict[str, Setting] = {
    s.name: s
    for s in [
        # the video
        Setting("size", "the video's size (the browser window is this size too)", "1920x1080",
                "size", where=("size",)),
        Setting("view", "the stage in 2D or 3D", "2d", choices=("2d", "3d"),
                where=("store", "codezoo.view")),
        Setting("speed", "how fast the animal moves (the Speed slider)", 3.0, "number",
                low=1, high=5, where=("url", "speed")),
        Setting("blocks", "how big the blocks are (the page's own start is 0.8)", 1.1, "number",
                low=0.3, high=4, where=("url", "blocks")),
        # Look and feel
        Setting("theme", "the colours", "light",
                choices=("system", "light", "dark", *DARK_THEMES, *LIGHT_THEMES),
                where=("look", "theme")),
        Setting("layout", "the goal and result: above the stage, beside it, or by the width",
                "auto", choices=("auto", "above", "side"), where=("look", "layout")),
        Setting("art", "how the 3D animals are drawn", "cartoon", choices=("cartoon", "movie"),
                where=("look", "art")),
        Setting("graphics", "3D detail (auto guesses, and drops when the recording is slow)",
                "high", choices=("auto", "low", "medium", "high"), where=("look", "graphics")),
        Setting("block-colours", "the blocks' colours: filled, a tint, an outline, or the words",
                "bright", choices=("bright", "quiet", "outline", "words"),
                where=("look", "blocks")),
        Setting("text", "the text size", "normal", choices=("normal", "large", "larger"),
                where=("look", "text")),
        Setting("easy-text", "easy-to-read text", False, "bool", where=("look", "easy")),
        Setting("contrast", "high contrast", False, "bool", where=("look", "contrast")),
        Setting("motion", "less motion (reduce) or all of it", "full",
                choices=("full", "reduce", "system"), where=("look", "motion")),
        Setting("big-targets", "bigger blocks and buttons", False, "bool",
                where=("look", "targets")),
        # what is on the screen
        Setting("animal", "the animal (level: the level's own; the script's lines may name it)",
                "level", choices=_animals(), where=("store", "codezoo.animal")),
        Setting("panes", "the panes shown under the stage", list(PANES), "panes",
                where=("panes", "codezoo.panes")),
        Setting("debug", "panes with their debugger switch on", [], "panes",
                where=("debug", "codezoo.debug")),
        Setting("filter", "which blocks the Blocks bar offers", None,
                choices=("solution", "needed", "soFar", "all"),
                where=("store", "codezoo.blockFilter")),
        Setting("python", "the Python version (such as 3.12; empty: the newest)", None, "text",
                where=("store", "codezoo.python")),
        # each part's size (1 = normal)
        _zoom("stage", "the stage pane"),
        _zoom("head", "the goal and result"),
        _zoom("code", "the Python pane's text"),
        _zoom("console", "the console's text"),
        _zoom("titles", "the pane titles"),
        _zoom("bar", "the top bar"),
        # the bars between the panes, in pixels
        _split("left", "the Blocks pane's width"),
        _split("console", "the console's width"),
        _split("stage", "the stage's height"),
        _split("head", "the goal column's width (beside the stage)"),
    ]
}  # fmt: skip


def resolve(*layers: dict[str, Any]) -> dict[str, Any]:
    """Every setting's value: the defaults, then each layer over the one before."""
    values = {name: setting.default for name, setting in SETTINGS.items()}
    for layer in layers:
        for name, raw in (layer or {}).items():
            if name not in SETTINGS:
                raise SettingError(f"no setting called {name!r} (codezoo tutorial --list-settings)")
            values[name] = SETTINGS[name].parse(raw)
    return values


def from_pairs(pairs: list[str] | tuple[str, ...]) -> dict[str, str]:
    """``["view=3d", "theme=dark"]`` (``--set``) as a layer."""
    layer = {}
    for pair in pairs:
        name, sep, value = pair.partition("=")
        if not sep:
            raise SettingError(f"--set wants name=value, not {pair!r}")
        layer[name.strip()] = value.strip()
    return layer


def page_setup(values: dict[str, Any]) -> tuple[dict[str, str], dict[str, str], tuple[int, int]]:
    """What the browser needs: localStorage entries, the address's parameters, the size."""
    storage: dict[str, str] = {}
    look: dict[str, Any] = {}
    zoom: dict[str, float] = {}
    split: dict[str, float] = {}
    params: dict[str, str] = {}
    size = (1920, 1080)
    for name, value in values.items():
        if value is None:
            continue
        where = SETTINGS[name].where
        if where[0] == "look":
            look[where[1]] = value
        elif where[0] == "store":
            if name == "animal" and value == "level":
                continue
            storage[where[1]] = str(value)
        elif where[0] == "zoom":
            zoom[where[1]] = value
        elif where[0] == "split":
            split[where[1]] = value
        elif where[0] == "url":
            params[where[1]] = _show(value)
        elif where[0] == "panes":  # the page keeps the hidden ones
            storage[where[1]] = json.dumps({p: False for p in PANES if p not in value})
        elif where[0] == "debug":
            storage[where[1]] = json.dumps({p: p in value for p in PANES})
        elif where[0] == "size":
            width, height = value.split("x")
            size = (int(width), int(height))
    if look:
        storage["codezoo.look"] = json.dumps(look)
    if zoom:
        storage["codezoo.zoom"] = json.dumps(zoom)
    if split:
        storage["codezoo.layout"] = json.dumps(split)
    return storage, params, size


def listing() -> str:
    width = max(len(name) for name in SETTINGS)
    return "\n".join(
        f"{name:<{width}}  {s.help}\n{'':<{width}}  {s.describe()}" for name, s in SETTINGS.items()
    )
