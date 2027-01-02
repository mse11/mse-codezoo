"""On-device learner profiles, progress, daily time and grown-up settings.

Everything stays in plain JSON files in the user's data folder; nothing leaves the device.
Parent settings live in their own file, so exporting a child's progress never includes them.
Standard library only.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import json
import os
import re
import secrets
import sys
import threading
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from mse_codezoo import concepts as concept_map
from mse_codezoo.i18n import t

# A player's picture is one of the animals they can play as (content/animals), in the
# animal picker's order: by habitat, as world.GROUPS. A test keeps the two in step.
# Several children may pick the same one ("zebra", "zebra 2").
PICTURES = (
    "monkey", "gorilla", "lemur", "panda", "parrot", "sloth", "tiger",
    "beaver", "bee", "butterfly", "fox", "hedgehog", "koala", "ladybug", "owl", "snail",
    "crab", "dolphin", "flamingo", "frog", "octopus", "penguin", "turtle", "whale",
    "elephant", "gazelle", "giraffe", "hippo", "hyena", "leopard", "lion", "rhino", "zebra",
    "cat", "chick", "dog", "horse", "mouse", "pig", "rabbit",
    "dragon", "unicorn",
)  # fmt: skip
CLASS_PICTURES = PICTURES
MAX_NAME = 24
MAX_SECONDS_PER_TICK = 120
PIN_PATTERN = re.compile(r"^\d{4,8}$")
ID_PATTERN = re.compile(r"^p[0-9a-f]{8}$")
PBKDF2_ROUNDS = 200_000

MISTAKE_KINDS = {
    "bump": "walks into walls or edges",
    "unknown_name": "misspells a command",
    "syntax": "code Python can't read",
    "not_finished": "stops before the goal",
    "too_long": "solves it, but with extra lines",
    "missing_concept": "solves it without the new idea",
    "endless_loop": "loops that never stop",
    "type_mixup": "mixes up numbers, text and yes/no values",
    "endless_recursion": "functions that call themselves without stopping",
    "uncaught_error": "errors that no `except` catches",
    "grab_miss": "grabs on the wrong square",
}
ERROR_KINDS = {  # LearnerError.kind (or "syntax") -> mistake kind
    "bump": "bump",
    "unknown_name": "unknown_name",
    "syntax": "syntax",
    "too_many_steps": "endless_loop",
    "type": "type_mixup",
    "too_deep": "endless_recursion",
    "raised": "uncaught_error",
    "crack": "uncaught_error",
    "key": "type_mixup",
}
# the cub modules every cub plays; conditions, tricks and story are extras
CUB_CORE = ("cub-sequences", "cub-loops")
MODULE_EMOJI = {
    "cub-sequences": "🐾",
    "cub-loops": "🔂",
    "cub-conditions": "❓",
    "cub-tricks": "🐧",
    "cub-story": "📖",
    "sequences": "👣",
    "loops-1": "🔁",
    "zoo-party": "🎉",
    "variables": "📦",
    "text": "🔤",
    "conditions": "🚦",
    "loops-2": "🌀",
    "functions": "🧩",
    "errors": "🩹",
    "collections": "🎒",
    "recursion": "🪆",
}
STAR_MILESTONES = {10: "⭐", 30: "🌟", 60: "💫", 100: "🏆"}
# what the animals can wear: how many stickers it needs, its picture on the button (and, in 2D,
# over the animal), where it is worn. web/wardrobe.js draws them in 3D.
OUTFITS = {
    "none": (0, "", ""),
    "hat": (1, "🎩", "head"),
    "cap": (2, "🧢", "head"),
    "sunhat": (3, "👒", "head"),
    "flowers": (4, "🌸", "head"),
    "party": (6, "🥳", "head"),
    "graduate": (8, "🎓", "head"),
    "crown": (10, "👑", "head"),
    "wizard": (12, "🧙", "head"),
    "round": (2, "👓", "face"),
    "glasses": (5, "🕶️", "face"),
    "bow": (1, "🎀", "neck"),
    "scarf": (3, "🧣", "neck"),
    "medal": (7, "🏅", "neck"),
    "cape": (9, "🦸", "back"),
    "wings": (4, "🦋", "back"),
}
PLACES = ("head", "face", "neck", "back")
COLOUR = re.compile(r"^[0-9a-f]{6}$")
PART = re.compile(r"^(?:([a-z]+):)?[0-9a-f]{6}$")  # a colour of the animal, or "hat:2b2b3a"
MAX_COLOURS = 80  # an animal's parts and all its clothes have fewer
DRAWN = ("wings", "cape")  # clothes with a drawing (web/drawing.js), kept as its lines
TOOLS = ("brush", "pencil", "spray")  # what a line was drawn with; without one, the crayon
MAX_LINES = 150
MAX_POINTS = 6000  # of all lines of one drawing
MAX_DABS = 2500  # of all lines on the animal itself (web/bodypaint.js), 7 numbers each
MAX_HABITAT = 100
MAX_TRICKS = 10  # files in "My tricks"
MAX_TRICK = 8000  # characters in one of them
TRICK_NAME = re.compile(r"^[a-z][a-z0-9_]{0,23}$")
PRACTICE_AFTER = 3  # failed tries on one level before a practice level is suggested


class ProfileError(Exception):
    """A request that can't be done, worded for the person using the app."""


class PinError(ProfileError):
    """The grown-up PIN is missing or wrong."""


def default_home() -> Path:
    """Where CodeZoo keeps its files: ``CODEZOO_HOME`` or the OS user-data folder."""
    if env := os.environ.get("CODEZOO_HOME"):
        return Path(env)
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA") or Path.home() / "AppData" / "Roaming")
        return base / "CodeZoo"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "CodeZoo"
    base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    return base / "codezoo"


def today() -> str:
    return dt.date.today().isoformat()


@dataclass
class Profile:
    id: str
    name: str
    picture: str
    created: str
    cub: bool = False  # Cub mode (ages 6-8): icon blocks, read aloud, the cub levels


@dataclass
class ParentSettings:
    daily_minutes: int | None = None  # None = no limit
    private_mode: bool = False
    pilot: bool = False  # "take part in a pilot": record the pilot metrics (pilot.py)
    pin_salt: str | None = None
    pin_hash: str | None = None

    @property
    def has_pin(self) -> bool:
        return self.pin_hash is not None

    def public(self) -> dict[str, Any]:
        return {
            "dailyMinutes": self.daily_minutes,
            "privateMode": self.private_mode,
            "pilot": self.pilot,
            "hasPin": self.has_pin,
        }


@dataclass
class Attempt:
    """What a finished run tells the progress store."""

    level_id: str
    concepts: list[str]
    solved: bool
    stars: int
    mistakes: list[str] = field(default_factory=list)
    source: str | None = None


def _hash_pin(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), PBKDF2_ROUNDS).hex()


def _clean_trick(name: Any, trick: Any) -> dict[str, str] | None:
    """A file of "My tricks" as it is kept, or None when something in it is wrong."""
    from mse_codezoo.levels import animal_names  # here: levels are read only when they are needed

    if not isinstance(name, str) or not TRICK_NAME.match(name) or not isinstance(trick, dict):
        return None
    text, animal = trick.get("text"), trick.get("animal")
    if not isinstance(text, str) or len(text) > MAX_TRICK or animal not in animal_names():
        return None
    return {"text": text, "animal": animal}


def _clean_look(animal: Any, look: Any, stickers: int) -> dict[str, Any] | None:
    """An animal's clothes and paint as they are kept, or None when something in it is wrong
    (or needs more stickers)."""
    from mse_codezoo.levels import animal_names  # here: levels are read only when they are needed

    if not isinstance(look, dict) or animal not in animal_names():
        return None
    wear, paint = look.get("wear") or {}, look.get("paint") or {}
    if not isinstance(wear, dict) or not isinstance(paint, dict) or len(paint) > MAX_COLOURS:
        return None
    for place, name in wear.items():
        needs, _, where = OUTFITS.get(name, (0, "", "")) if isinstance(name, str) else (0, "", "")
        if place not in PLACES or where != place or stickers < needs:
            return None
    for part, colour in paint.items():
        found = PART.match(part)
        if not found or (found[1] and found[1] not in OUTFITS):
            return None
        if not isinstance(colour, str) or not COLOUR.match(colour):
            return None
    clean = {"wear": dict(wear), "paint": dict(paint)}
    drawings = look.get("draw") or {}
    if not isinstance(drawings, dict) or any(
        name not in DRAWN or not _are_lines(lines, 2, MAX_POINTS, range(256))
        for name, lines in drawings.items()
    ):
        return None
    drawings = {name: _lines(lines) for name, lines in drawings.items() if lines}
    if drawings:
        clean["draw"] = drawings
    marks = look.get("marks") or []
    if not _are_lines(marks, 7, MAX_DABS, range(-9999, 10000)) or not all(m["c"] for m in marks):
        return None
    if marks:
        clean["marks"] = _lines(marks)
    return clean


def _lines(lines: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{key: line[key] for key in ("c", "s", "t", "p") if key in line} for line in lines]


def _are_lines(lines: Any, fields: int, most: int, values: range) -> bool:
    """[{"c": colour or "" (rubbed out), "s": 1-3, "t"?: tool, "p": [...]}]: `fields` whole
    numbers for each point, `most` points in all of them together."""
    if not isinstance(lines, list) or len(lines) > MAX_LINES:
        return False
    points = 0
    for line in lines:
        if not isinstance(line, dict):
            return False
        colour, size, spots = line.get("c"), line.get("s"), line.get("p")
        if not isinstance(colour, str) or (colour and not COLOUR.match(colour)):
            return False
        if type(size) is not int or size not in (1, 2, 3):
            return False
        if "t" in line and line["t"] not in TOOLS:
            return False
        if not isinstance(spots, list) or not spots or len(spots) % fields:
            return False
        if any(type(spot) is not int or spot not in values for spot in spots):
            return False
        points += len(spots) // fields
    return points <= most


def classify_mistakes(
    solved: bool, stars: list[tuple[bool, str]], error_kind: str | None, missed: bool = False
) -> list[str]:
    """Turn a run's outcome into mistake kinds for the grown-up report.

    ``error_kind`` is the run's ``LearnerError.kind``, or ``"syntax"`` when Python could
    not read the program, or ``None`` when it ran to the end.
    """
    kinds = []
    if error_kind:
        if error_kind in ERROR_KINDS:
            kinds.append(ERROR_KINDS[error_kind])
    elif not solved:
        kinds.append("grab_miss" if missed else "not_finished")
    if solved and len(stars) >= 3:
        if not stars[1][0]:
            kinds.append("too_long")
        if not stars[2][0]:
            kinds.append("missing_concept")
    return kinds


class ProfileStore:
    def __init__(self, root: Path | None = None, pictures: tuple[str, ...] = PICTURES) -> None:
        self.root = Path(root) if root is not None else default_home()
        self.pictures = pictures  # a class has more pictures than a family (see classes.py)
        # the web server answers several requests at once: each holds this while it reads and
        # changes the files (server.py), or one would lose or block what another one saves
        self.lock = threading.RLock()

    # --- files -----------------------------------------------------------------

    def _read(self, path: Path, default: Any) -> Any:
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return default
        except (OSError, json.JSONDecodeError) as exc:
            raise ProfileError(t("Can't read {name}: {why}", name=path.name, why=exc)) from None

    def _write(self, path: Path, data: Any) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        tmp.replace(path)  # atomic: a crash never leaves half a file

    @property
    def _profiles_path(self) -> Path:
        return self.root / "profiles.json"

    @property
    def _parent_path(self) -> Path:
        return self.root / "parent.json"

    def _progress_path(self, profile_id: str) -> Path:
        if not ID_PATTERN.match(profile_id):
            raise ProfileError(t("That player doesn't exist."))
        return self.root / "progress" / f"{profile_id}.json"

    # --- profiles --------------------------------------------------------------

    def profiles(self) -> list[Profile]:
        data = self._read(self._profiles_path, {"profiles": []})
        return [Profile(**p) for p in data.get("profiles", [])]

    def _save_profiles(self, profiles: list[Profile]) -> None:
        self._write(self._profiles_path, {"profiles": [asdict(p) for p in profiles]})

    def add(
        self, name: str, picture: str, *, any_picture: bool = False, cub: bool = False
    ) -> Profile:
        """A new player; ``any_picture`` also takes a class picture (for imported files);
        ``cub`` starts them in Cub mode (ages 6-8)."""
        name = " ".join(str(name).split())
        if not name:
            raise ProfileError(t("Please type a name."))
        if len(name) > MAX_NAME:
            raise ProfileError(t("Names can be at most {count} letters long.", count=MAX_NAME))
        if picture not in (CLASS_PICTURES if any_picture else self.pictures):
            raise ProfileError(
                t("Pick one of these pictures: {names}.", names=", ".join(self.pictures))
            )
        profiles = self.profiles()
        if any(p.name.casefold() == name.casefold() for p in profiles):
            raise ProfileError(t("There is already a player called {name}.", name=name))
        profile = Profile(f"p{secrets.token_hex(4)}", name, picture, today(), bool(cub))
        self._save_profiles([*profiles, profile])
        return profile

    def find(self, ref: str) -> Profile:
        """A profile by id or by name (any letter case)."""
        for profile in self.profiles():
            if profile.id == ref or profile.name.casefold() == str(ref).casefold():
                return profile
        raise ProfileError(t("No player called {name}.", name=repr(ref)))

    def rename(self, ref: str, name: str) -> Profile:
        profile = self.find(ref)
        name = " ".join(str(name).split())
        if not name:
            raise ProfileError(t("Please type a name."))
        if len(name) > MAX_NAME:
            raise ProfileError(t("Names can be at most {count} letters long.", count=MAX_NAME))
        profiles = self.profiles()
        if any(p.name.casefold() == name.casefold() and p.id != profile.id for p in profiles):
            raise ProfileError(t("There is already a player called {name}.", name=name))
        profile.name = name
        self._save_profiles([profile if p.id == profile.id else p for p in profiles])
        return profile

    def set_picture(self, ref: str, picture: str) -> Profile:
        """A player's new picture, from the same choice as for a new player."""
        profile = self.find(ref)
        if picture not in self.pictures:
            raise ProfileError(
                t("Pick one of these pictures: {names}.", names=", ".join(self.pictures))
            )
        profile.picture = picture
        self._save_profiles([profile if p.id == profile.id else p for p in self.profiles()])
        return profile

    def set_cub(self, ref: str, on: bool) -> Profile:
        """Cub mode on or off for one player; a grown-up decides (no age rule)."""
        profile = self.find(ref)
        profile.cub = bool(on)
        self._save_profiles([profile if p.id == profile.id else p for p in self.profiles()])
        return profile

    def remove(self, ref: str) -> Profile:
        profile = self.find(ref)
        self._save_profiles([p for p in self.profiles() if p.id != profile.id])
        self._progress_path(profile.id).unlink(missing_ok=True)
        self._tricks_path(profile.id).unlink(missing_ok=True)
        return profile

    # --- progress --------------------------------------------------------------

    def progress(self, ref: str) -> dict[str, Any]:
        profile = self.find(ref)
        data = self._read(self._progress_path(profile.id), {})
        data.setdefault("levels", {})
        data.setdefault("mistakes", {})
        data.setdefault("time", {})
        return data

    def _save_progress(self, profile_id: str, data: dict[str, Any]) -> None:
        self._write(self._progress_path(profile_id), data)

    def record(self, ref: str, attempt: Attempt) -> dict[str, Any]:
        """Store a finished run. Private mode keeps only stars and solved levels."""
        profile = self.find(ref)
        data = self.progress(profile.id)
        private = self.parent().private_mode
        entry = data["levels"].setdefault(attempt.level_id, {"stars": 0, "solved": False})
        entry["concepts"] = attempt.concepts
        if attempt.stars >= entry["stars"]:
            entry["stars"] = attempt.stars
            if attempt.source is not None and not private:
                entry["bestProgram"] = attempt.source
        entry["solved"] = entry["solved"] or attempt.solved
        if not private:
            entry["attempts"] = entry.get("attempts", 0) + 1
            entry["lastPlayed"] = today()
            entry["fails"] = 0 if attempt.solved else entry.get("fails", 0) + 1
            for kind in attempt.mistakes:
                data["mistakes"][kind] = data["mistakes"].get(kind, 0) + 1
        self._save_progress(profile.id, data)
        return entry

    def add_time(self, ref: str, seconds: float) -> dict[str, Any]:
        profile = self.find(ref)
        seconds = max(0.0, min(float(seconds), MAX_SECONDS_PER_TICK))
        data = self.progress(profile.id)
        day = today()
        if self.parent().private_mode:
            data["time"] = {day: data["time"].get(day, 0)}  # today only, for the limit
        data["time"][day] = round(data["time"].get(day, 0) + seconds, 1)
        self._save_progress(profile.id, data)
        return self.today_status(profile.id)

    def today_status(self, ref: str) -> dict[str, Any]:
        data = self.progress(ref)
        minutes = data["time"].get(today(), 0) / 60
        limit = self.parent().daily_minutes
        return {
            "minutesToday": round(minutes, 1),
            "limitMinutes": limit,
            "over": limit is not None and minutes >= limit,
        }

    def export(self, ref: str) -> dict[str, Any]:
        profile = self.find(ref)
        return {
            "format": "codezoo-profile",
            "version": 1,
            "profile": asdict(profile),
            "progress": self.progress(profile.id),
            "tricks": self.tricks(profile.id),
        }

    def import_(self, data: dict[str, Any]) -> Profile:
        if not isinstance(data, dict) or data.get("format") != "codezoo-profile":
            raise ProfileError(t("This is not a CodeZoo profile file."))
        info = data.get("profile") or {}
        progress = data.get("progress") or {}
        name = str(info.get("name", ""))
        if any(p.name.casefold() == name.casefold() for p in self.profiles()):
            name = f"{name} (2)"
        picture = info.get("picture")
        if picture not in CLASS_PICTURES:
            picture = self.pictures[0]
        profile = self.add(name, picture, any_picture=True, cub=info.get("cub") is True)
        clean = {key: progress.get(key, {}) for key in ("levels", "mistakes", "time", "habitat")}
        stickers = progress.get("stickers", [])
        if not all(isinstance(value, dict) for value in clean.values()) or not (
            isinstance(stickers, list) and all(isinstance(s, dict) for s in stickers)
        ):
            self.remove(profile.id)
            raise ProfileError(t("The progress in this file is damaged."))
        clean["stickers"] = [
            {"id": str(s.get("id")), "date": str(s.get("date", ""))}
            for s in stickers
            if s.get("id")
        ]
        if progress.get("outfit") in OUTFITS:
            clean["outfit"] = progress["outfit"]
        count = len(clean["stickers"])
        looks = progress.get("looks")
        clean["looks"] = {
            animal: look
            for animal, wanted in (looks.items() if isinstance(looks, dict) else ())
            if (look := _clean_look(animal, wanted, count)) is not None
        }
        self._save_progress(profile.id, clean)
        tricks = data.get("tricks")
        kept = {
            name: trick
            for name, wanted in (tricks.items() if isinstance(tricks, dict) else ())
            if (trick := _clean_trick(name, wanted)) is not None
        }
        if kept:
            self._write(self._tricks_path(profile.id), dict(list(kept.items())[:MAX_TRICKS]))
        return profile

    # --- "My tricks": helper files kept for every level ------------------------------
    # In a file of their own, apart from the progress: they are saved while the child types,
    # which may be just when a run is recorded.

    def _tricks_path(self, profile_id: str) -> Path:
        return self._progress_path(profile_id).parent.parent / "tricks" / f"{profile_id}.json"

    def tricks(self, ref: str) -> dict[str, dict[str, str]]:
        """{name: {"text", "animal"}}; the animal is the one whose commands the text uses."""
        return self._read(self._tricks_path(self.find(ref).id), {})

    def keep_trick(
        self, ref: str, name: str, text: str, animal: str, *, was: str | None = None
    ) -> dict[str, dict[str, str]]:
        """Keep a file, or its new text; ``was``: the name it had until now."""
        profile = self.find(ref)
        tricks = self.tricks(profile.id)
        if was is not None and was != name:
            if name in tricks:
                raise ProfileError(t("My tricks already has {name}.py.", name=name))
            tricks = {name if key == was else key: value for key, value in tricks.items()}
        trick = _clean_trick(name, {"text": text, "animal": animal})
        if trick is None:
            raise ProfileError(t("This file can't be kept in My tricks."))
        tricks[name] = trick
        if len(tricks) > MAX_TRICKS:
            raise ProfileError(t("My tricks is full ({n} files). Delete one first.", n=MAX_TRICKS))
        self._write(self._tricks_path(profile.id), tricks)
        return tricks

    def forget_trick(self, ref: str, name: str) -> dict[str, dict[str, str]]:
        profile = self.find(ref)
        tricks = self.tricks(profile.id)
        if tricks.pop(name, None) is not None:
            self._write(self._tricks_path(profile.id), tricks)
        return tricks

    # --- stickers, habitat, outfit -------------------------------------------------

    def stickers(self, ref: str) -> list[dict[str, Any]]:
        """Earned stickers, each with its picture and name, oldest first."""
        return [sticker_info(s["id"]) | {"date": s.get("date")} for s in self._stickers(ref)]

    def _stickers(self, ref: str) -> list[dict[str, Any]]:
        return list(self.progress(ref).get("stickers", []))

    def _give(self, data: dict[str, Any], sticker_id: str) -> bool:
        earned = data.setdefault("stickers", [])
        if any(s["id"] == sticker_id for s in earned):
            return False
        earned.append({"id": sticker_id, "date": today()})
        return True

    def award(self, ref: str, levels: list[Any]) -> list[dict[str, Any]]:
        """Give any stickers the progress now earns; returns the new ones."""
        profile = self.find(ref)
        data = self.progress(profile.id)
        solved = {lid for lid, entry in data["levels"].items() if entry.get("solved")}
        stars = sum(entry.get("stars", 0) for entry in data["levels"].values())
        wanted = []
        if solved:
            wanted.append("first:solve")
        modules: dict[str, list[str]] = {}
        for level in levels:
            modules.setdefault(level.module, []).append(level.id)
        wanted += [f"module:{m}" for m, ids in modules.items() if all(i in solved for i in ids)]
        wanted += [f"stars:{n}" for n in STAR_MILESTONES if stars >= n]
        new = [sticker for sticker in wanted if self._give(data, sticker)]
        if new:
            self._save_progress(profile.id, data)
        return [sticker_info(sticker) for sticker in new]

    def unlock_card(self, ref: str, card: Any) -> dict[str, Any]:
        """Give the sticker for a card whose code the child typed or scanned."""
        profile = self.find(ref)
        data = self.progress(profile.id)
        new = self._give(data, card.sticker)
        self._save_progress(profile.id, data)
        return {"sticker": sticker_info(card.sticker), "new": new}

    def habitat(self, ref: str) -> dict[str, Any]:
        data = self.progress(ref)
        count = len(data.get("stickers", []))
        return {
            "stickers": self.stickers(ref),
            "placed": data.get("habitat", {}),
            "outfit": data.get("outfit", "none"),
            "outfits": [
                {
                    "id": name,
                    "emoji": emoji,
                    "place": place,
                    "needs": needs,
                    "open": count >= needs,
                }
                for name, (needs, emoji, place) in OUTFITS.items()
            ],
            # how each animal is dressed and painted: {animal: {"wear": {place: id}, "paint":
            # {colour: colour}}}
            "looks": data.get("looks", {}),
        }

    def set_habitat(
        self,
        ref: str,
        placed: dict[str, Any] | None = None,
        outfit: str | None = None,
        look: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Where stickers sit in the habitat (0-100 across and down) and what the animal wears:
        `outfit` for every animal (before there were looks), or one animal's `look`
        ({"animal", "wear", "paint"})."""
        profile = self.find(ref)
        data = self.progress(profile.id)
        earned = {s["id"] for s in data.get("stickers", [])}
        if placed is not None:
            if not isinstance(placed, dict) or len(placed) > MAX_HABITAT:
                raise ProfileError(t("Those sticker places don't look right."))
            clean = {}
            for sticker, spot in placed.items():
                ok = (
                    sticker in earned
                    and isinstance(spot, list)
                    and len(spot) == 2
                    and all(isinstance(v, int | float) and 0 <= v <= 100 for v in spot)
                )
                if not ok:
                    raise ProfileError(t("Those sticker places don't look right."))
                clean[sticker] = [round(float(spot[0]), 1), round(float(spot[1]), 1)]
            data["habitat"] = clean
        if outfit is not None:
            needs = OUTFITS.get(outfit, (None, "", ""))[0]
            if needs is None or len(earned) < needs:
                raise ProfileError(t("Earn more stickers to wear that."))
            data["outfit"] = outfit
        if look is not None:
            animal = look.get("animal")
            fine = _clean_look(animal, look, len(earned))
            if fine is None:
                raise ProfileError(t("That look can't be saved."))
            data.setdefault("looks", {})[animal] = fine
        self._save_progress(profile.id, data)
        return self.habitat(profile.id)

    def suggest(self, ref: str, level: Any, levels: list[Any]) -> dict[str, Any] | None:
        """After several failed tries, an easier level that practises the same idea.

        The child can still pick any level; this is only a friendly offer.
        """
        data = self.progress(ref)
        entry = data["levels"].get(level.id, {})
        if entry.get("solved") or entry.get("fails", 0) < PRACTICE_AFTER:
            return None
        order = [lv.id for lv in levels]
        if level.id not in order:
            return None
        cub = level.module.startswith("cub-")  # cubs practise on cub levels, others never do
        before = [
            lv for lv in levels[: order.index(level.id)] if lv.module.startswith("cub-") == cub
        ]

        def rank(candidate: Any) -> tuple[int, int]:
            stars = data["levels"].get(candidate.id, {}).get("stars", 0)
            return (stars, -order.index(candidate.id))  # fewest stars, then the closest

        # the level's own ideas first (its main idea is listed first), then what they build
        # on, nearest first (content/concepts.json "needs"): a level whose idea is new still
        # gets an offer to practise the idea underneath it
        wanted = list(level.concepts)
        wanted += [
            n for c in level.concepts for n in concept_map.prerequisites(c) if n not in wanted
        ]
        for concept in dict.fromkeys(wanted):
            shared = [lv for lv in before if concept in lv.concepts]
            if shared:
                best = min(shared, key=rank)
                return {
                    "level": best.id,
                    "title": best.shown_title,
                    "concept": concept,
                    "name": concept_map.concept_name(concept),
                }
        return None

    # --- grown-ups ---------------------------------------------------------------

    def parent(self) -> ParentSettings:
        data = self._read(self._parent_path, {})
        known = {
            k: data[k]
            for k in ("daily_minutes", "private_mode", "pilot", "pin_salt", "pin_hash")
            if k in data
        }
        return ParentSettings(**known)

    def check_pin(self, pin: str | None) -> None:
        settings = self.parent()
        if not settings.has_pin:
            return
        if pin is None or settings.pin_salt is None or settings.pin_hash is None:
            raise PinError(t("This needs the grown-up PIN."))
        if not hmac.compare_digest(_hash_pin(str(pin), settings.pin_salt), settings.pin_hash):
            raise PinError(t("That PIN is not right."))

    def update_parent(
        self,
        *,
        pin: str | None = None,
        daily_minutes: int | None | str = "keep",
        private_mode: bool | None = None,
        new_pin: str | None = None,
        clear_pin: bool = False,
        pilot: bool | None = None,
    ) -> ParentSettings:
        """Change grown-up settings. If a PIN is set, ``pin`` must match it."""
        self.check_pin(pin)
        settings = self.parent()
        if daily_minutes != "keep":
            if daily_minutes is not None and (
                isinstance(daily_minutes, bool)
                or not isinstance(daily_minutes, int)
                or not 1 <= daily_minutes <= 600
            ):
                raise ProfileError(t("The daily limit must be between 1 and 600 minutes, or none."))
            settings.daily_minutes = daily_minutes
        if private_mode is not None:
            settings.private_mode = bool(private_mode)
        if pilot is not None:
            settings.pilot = bool(pilot)
        if clear_pin:
            settings.pin_salt = settings.pin_hash = None
        if new_pin is not None:
            if not PIN_PATTERN.match(str(new_pin)):
                raise ProfileError(t("A PIN is 4 to 8 digits."))
            settings.pin_salt = secrets.token_hex(16)
            settings.pin_hash = _hash_pin(str(new_pin), settings.pin_salt)
        self._write(self._parent_path, asdict(settings))
        return settings

    def report(self, ref: str, levels: list[Any]) -> dict[str, Any]:
        """Concept report for grown-ups: met, practised, mastered; common mistakes; time."""
        profile = self.find(ref)
        data = self.progress(profile.id)
        concepts: dict[str, dict[str, int]] = {}
        # a cub's ideas come from the cub levels, everyone else's from the main course
        own_course = [lv for lv in levels if lv.module.startswith("cub-") == profile.cub]
        for level in own_course or levels:
            entry = data["levels"].get(level.id)
            for concept in level.concepts:
                row = concepts.setdefault(
                    concept, {"levels": 0, "tried": 0, "solved": 0, "three": 0}
                )
                row["levels"] += 1
                if entry:
                    row["tried"] += 1
                    row["solved"] += int(entry.get("solved", False))
                    row["three"] += int(entry.get("stars", 0) >= 3)
        rows = []
        for concept, row in sorted(concepts.items(), key=lambda kv: concept_map.order_key(kv[0])):
            if row["three"] >= min(2, row["levels"]):
                status = "mastered"
            elif row["solved"]:
                status = "practised"
            elif row["tried"]:
                status = "met"
            else:
                status = "not yet"
            found = concept_map.get(concept)
            rows.append(
                {
                    "concept": concept,
                    "name": concept_map.concept_name(concept),
                    "module": found.module if found else "",
                    "status": status,
                    **row,
                }
            )
        mistakes = sorted(data["mistakes"].items(), key=lambda kv: -kv[1])
        # ready for the main course: the two core cub modules (the extras are for fun)
        cub_ids = [lv.id for lv in levels if lv.module in CUB_CORE]
        cub_solved = sum(1 for i in cub_ids if data["levels"].get(i, {}).get("solved"))
        week = [(dt.date.today() - dt.timedelta(days=d)).isoformat() for d in range(7)]
        return {
            "profile": asdict(profile),
            "concepts": rows,
            "mistakes": [
                {"kind": k, "text": t(MISTAKE_KINDS.get(k, k)), "count": n} for k, n in mistakes[:3]
            ],
            "levelsSolved": sum(1 for e in data["levels"].values() if e.get("solved")),
            "stars": sum(e.get("stars", 0) for e in data["levels"].values()),
            "minutesThisWeek": round(sum(data["time"].get(day, 0) for day in week) / 60, 1),
            # Cub mode: the grown-up decides when to move on; "ready" once every cub level
            # is solved (nothing is said to the child)
            "cub": {
                "on": profile.cub,
                "solved": cub_solved,
                "levels": len(cub_ids),
                "ready": profile.cub and bool(cub_ids) and cub_solved == len(cub_ids),
            },
        }


def module_name(module: str) -> str:
    names = {
        "cub-sequences": t("Cub: steps and turns"),
        "cub-loops": t("Cub: repeat"),
        "cub-conditions": t("Cub: look first (age 7+)"),
        "cub-tricks": t("Cub: the penguin slides"),
        "cub-story": t("Cub: tell a story"),
        "sequences": t("Sequences"),
        "loops-1": t("Loops"),
        "zoo-party": t("Zoo party"),
        "variables": t("Variables"),
        "text": t("Types and text"),
        "conditions": t("Conditions"),
        "loops-2": t("Loops II"),
        "functions": t("Functions"),
        "errors": t("Errors and debugging"),
        "collections": t("Collections"),
        "recursion": t("Recursion"),
        "comprehensions-and-generators": t("Comprehensions and generators"),
        "objects": t("Objects"),
        "decorators": t("Decorators"),
        "concurrency": t("Concurrency"),
        "first-project": t("First real project"),
        "island-baseline": t("Python island: 3.10 and 3.11"),
    }
    if module.startswith("island-3."):
        return t("Python island: {version}", version=module.removeprefix("island-"))
    return names.get(module, module)


def sticker_info(sticker_id: str) -> dict[str, Any]:
    """A sticker's picture and name, for the habitat and the "new sticker!" message."""
    kind, _, rest = sticker_id.partition(":")
    if kind == "module":
        return {
            "id": sticker_id,
            "emoji": MODULE_EMOJI.get(rest, "🏅"),
            "name": t("Finished: {module}", module=module_name(rest)),
        }
    if kind == "stars" and rest.isdigit():
        return {
            "id": sticker_id,
            "emoji": STAR_MILESTONES.get(int(rest), "⭐"),
            "name": t("{count} stars", count=int(rest)),
        }
    if kind == "card":
        animal = rest.split("-", 1)[0]
        from mse_codezoo.levels import animal_names, load_pack  # levels loads slowly

        emoji = (load_pack(animal).emoji or "🐒") if animal in animal_names() else "🃏"
        return {"id": sticker_id, "emoji": emoji, "name": t("Card played away from the screen")}
    return {"id": sticker_id, "emoji": "🎉", "name": t("First level solved")}
