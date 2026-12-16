"""Word lists: the commands an app knows, as JSON.

    {"language": "sk",
     "commands": [{"id": "step", "say": "krok"}, {"id": "3", "say": "tri", "group": "number"}]}

``id`` is what the app gets back, ``say`` the word a person starts with (each can choose
another). ``group`` is optional: words that can come at the same moment, so the page can test
them against each other only.
"""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

LANGUAGE = re.compile(r"^[a-z]{2,3}$")
ID = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
LONGEST = 30  # letters of a word; the teach page's field takes no more
MOST = 60  # words one person can be asked to say three times


class WordListError(Exception):
    """A word list that can't be used; the text lists every problem."""


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)  # the list can't be used
    warnings: list[str] = field(default_factory=list)  # it can, but these words will be hard


def _letters(word: str) -> str:
    """A word as it is compared here: small letters without accents and spaces."""
    plain = unicodedata.normalize("NFD", word.casefold())
    return "".join(c for c in plain if c.isalnum())


def _edits(a: str, b: str) -> int:
    """How many letters to change to get from one word to the other."""
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        before, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            before, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, before + (x != y))
    return row[-1]


def check(data: Any) -> Report:
    report = Report()
    wrong = report.errors.append
    if not isinstance(data, dict):
        wrong('the list must be an object: {"language": "sk", "commands": [...]}')
        return report
    if not isinstance(data.get("language"), str) or not LANGUAGE.match(data["language"]):
        wrong('"language" must be a code such as "sk" or "en"')
    commands = data.get("commands")
    if not isinstance(commands, list) or not commands:
        wrong('"commands" must be a list with at least one command')
        return report
    if len(commands) > MOST:
        wrong(f"{len(commands)} commands are too many to teach (at most {MOST})")

    ids: set[str] = set()
    words: list[tuple[str, str, str]] = []  # (word, its letters, group)
    for number, command in enumerate(commands, 1):
        if not isinstance(command, dict):
            wrong(f"command {number} must be an object with id and say")
            continue
        name, say, group = command.get("id"), command.get("say"), command.get("group", "")
        if not isinstance(name, str) or not ID.match(name):
            wrong(f"command {number}: id must be 1-40 letters, digits, _ or -")
        elif name in ids:
            wrong(f"command {number}: the id {name!r} is there twice")
        else:
            ids.add(name)
        if not isinstance(group, str):
            wrong(f"command {number}: group must be a text")
            group = ""
        if not isinstance(say, str) or not _letters(say):
            wrong(f"command {number}: say must be a word")
        elif len(say) > LONGEST:
            wrong(f"command {number}: {say!r} is longer than {LONGEST} letters")
        else:
            words.append((say, _letters(say), group))

    for i, (word, letters, group) in enumerate(words):
        if len(letters) <= 2:
            report.warnings.append(f"{word!r} is very short: short words are hard to hear")
        for other, its_letters, its_group in words[:i]:
            if word.casefold() == other.casefold():
                wrong(f"{word!r} is there twice")
            elif group == its_group and _edits(letters, its_letters) <= 1:
                report.warnings.append(f"{other!r} and {word!r} are nearly the same word")
    return report


def load(path: Path) -> dict[str, Any]:
    """A word list from a file; WordListError when it can't be used."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise WordListError(f"{path}: {exc.strerror or exc}") from None
    except ValueError as exc:
        raise WordListError(f"{path} isn't JSON: {exc}") from None
    errors = check(data).errors
    if errors:
        raise WordListError("\n".join(f"{path}: {error}" for error in errors))
    return data
