"""What can be said for each voice command, in one file: to review, to translate, to add aliases.

The phrases live in ``web/voice-phrases.js`` (generated): one row per action, with every way of
saying it in each language, the first the one the page shows, the rest its aliases.
``web/commands.js`` builds the sentences the voice chooses from out of these rows.

``export_phrases`` writes every action with its command and aliases as CSV or JSON;
``import_phrases`` reads a changed file back. An action can't be added or removed there (it needs
code), only said differently. A changed row is refused when it has no command left, lacks or
adds a slot such as ``{line}``, has other signs than letters and digits, or when one of its
sentences would mean two things.
"""

from __future__ import annotations

import csv
import io
import itertools
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

PHRASES_FILE = Path(__file__).parent / "web" / "voice-phrases.js"
EXPORT_KEY = "export const PHRASES = "
LANGS = ("en", "sk")
FORMATS = ("csv", "json")
BETWEEN = " | "  # between aliases in a CSV cell

# the first word of an action -> what it is, for whoever edits the file
KINDS = {
    "word": "a word used inside sentences (and said alone, when it makes sense alone)",
    "number": "a number",
    "say": "a whole sentence",
    "picked": "about the picked lines, or the current line",
    "page": "a button of the page",
    "numbers": "numbers on the buttons",
    "mode": "switches the voice mode",
    "voice": "the microphone takes a break, or listens again",
    "menu": "the name of a menu",
    "open": "opens a menu by its name",
}
# filled in by the program, never said
UNSAID = {"first", "last"}
# may be said or left out: "on line 2 change (step) to 4"
OPTIONAL = {"say change {numbered} {n}": {"count"}}
SLOT = re.compile(r"\{(\w+)\}")
# the actions whose words a slot stands for; every other slot is a number
WORDS_OF = {
    "count": ("step", "repeat"),
    "loop": ("repeat",),
    "test": ("if", "while"),
    "q": ("blocked", "here", "ahead", "guard"),
}
NOT_BLOCKS = {
    *("blocked", "here", "ahead", "guard", "not", "else", "goto", "inside", "outside", "move"),
    *("change", "delete", "undo", "run", "stop", "blocks"),
}
ALONE = ("else", "inside", "outside", "undo", "run", "stop", "blocks")  # commands.js ALONE

Row = dict[str, Any]


def load_phrases(path: Path | None = None) -> list[Row]:
    text = (path or PHRASES_FILE).read_text(encoding="utf-8")
    return json.loads(text[text.index(EXPORT_KEY) + len(EXPORT_KEY) :].strip().removesuffix(";"))


def _save(rows: list[Row], path: Path) -> None:
    head = path.read_text(encoding="utf-8").split(EXPORT_KEY)[0]
    lines = ["  " + json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows]
    path.write_text(
        f"{head}{EXPORT_KEY}[\n" + ",\n".join(lines) + "\n];\n", encoding="utf-8", newline="\n"
    )


def _columns(langs: tuple[str, ...]) -> list[str]:
    return ["action", "what", *(f"{lang} {c}" for lang in langs for c in ("command", "aliases"))]


def export_phrases(fmt: str, langs: tuple[str, ...] = LANGS, rows: list[Row] | None = None) -> str:
    """Every action with its command and aliases in ``langs``."""
    rows = load_phrases() if rows is None else rows
    what = {row["action"]: KINDS[row["action"].split()[0]] for row in rows}
    if fmt == "json":
        data = [
            {
                "action": row["action"],
                "what": what[row["action"]],
                **{lang: {"command": row[lang][0], "aliases": row[lang][1:]} for lang in langs},
            }
            for row in rows
        ]
        return json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if fmt == "csv":
        out = io.StringIO()
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(_columns(langs))
        for row in rows:
            cells = [c for lang in langs for c in (row[lang][0], BETWEEN.join(row[lang][1:]))]
            writer.writerow([row["action"], what[row["action"]], *cells])
        return "\ufeff" + out.getvalue()  # Excel reads UTF-8 only with the mark
    raise ValueError(f"unknown format {fmt!r}: use one of {', '.join(FORMATS)}")


@dataclass
class PhraseReport:
    # (action, language, the phrases before, the phrases now)
    changed: list[tuple[str, str, list[str], list[str]]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)
    unknown: list[str] = field(default_factory=list)
    written: bool = False


def read_phrases(text: str, fmt: str) -> list[tuple[str, str, list[str]]]:
    """(action, language, phrases) for every language the file has; ValueError when unreadable."""
    text = text.lstrip("\ufeff")
    found = []
    if fmt == "csv":
        head = text.split("\n", 1)[0]
        # Excel in a Slovak Windows writes semicolons
        delimiter = ";" if head.count(";") > head.count(",") else ","
        reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
        columns = reader.fieldnames or []
        langs = [lang for lang in LANGS if f"{lang} command" in columns]
        if "action" not in columns or not langs:
            raise ValueError("no columns 'action' and 'en command' or 'sk command'")
        for row in reader:
            action = (row["action"] or "").strip()
            for lang in langs if action else []:
                aliases = (row.get(f"{lang} aliases") or "").split("|")
                found.append((action, lang, [row[f"{lang} command"] or "", *aliases]))
    elif fmt == "json":
        try:
            for row in json.loads(text):
                for lang in LANGS:
                    if lang in row:
                        said = [row[lang]["command"], *row[lang].get("aliases", [])]
                        if not all(isinstance(one, str) for one in said):
                            raise TypeError("a phrase is a text")
                        found.append((str(row["action"]), lang, said))
        except (TypeError, KeyError, AttributeError, json.JSONDecodeError) as error:
            raise ValueError(f"not the JSON of an export ({error})") from error
    else:
        raise ValueError(f"unknown format {fmt!r}: use one of {', '.join(FORMATS)}")
    return found


def _tidy(phrases: list[str]) -> list[str]:
    said = [" ".join(one.lower().split()) for one in phrases]
    return list(dict.fromkeys(one for one in said if one))


def phrase_problem(action: str, phrase: str) -> str | None:
    """Why this can't be said for the action, or None."""
    slots = SLOT.findall(phrase)
    words = SLOT.sub("", phrase)
    if not all(c.isalnum() or c == " " for c in words):
        return "only letters, digits and slots like {n} can be said"
    if any(not re.fullmatch(r"\{\w+\}|[^{}]+", part) for part in phrase.split()):
        return "a slot stands on its own, with spaces around it"
    needed = set(SLOT.findall(action)) - UNSAID
    if missing := needed - set(slots):
        return "it lacks " + ", ".join(f"{{{s}}}" for s in sorted(missing))
    if extra := set(slots) - needed - OPTIONAL.get(action, set()):
        return "it can't have " + ", ".join(f"{{{s}}}" for s in sorted(extra))
    if len(set(slots)) < len(slots):
        return "a slot is there twice"
    return None


def clashes(rows: list[Row], lang: str) -> list[tuple[str, list[str], list[str]]]:
    """(sentence, its actions, the other's actions) for each sentence that would mean two things;
    the first action is the sentence's, the others those of the words in it."""
    by_action = {row["action"]: row[lang] for row in rows}
    words = {a.split()[1]: said for a, said in by_action.items() if a.startswith("word ")}
    menus = {a.split()[1]: said for a, said in by_action.items() if a.startswith("menu ")}
    numbers = {}
    found = []
    meant: dict[str, tuple[Any, list[str]]] = {}

    def take(sentence: str, meaning: Any, actions: list[str]) -> None:
        sentence = " ".join("#" if part in numbers else part for part in sentence.split())
        other = meant.setdefault(sentence, (meaning, actions))
        if other[0] != meaning:
            found.append((sentence, actions, other[1]))

    for action, said in by_action.items():
        if action.startswith("number "):
            for phrase in said:
                if numbers.setdefault(phrase, action) != action:
                    found.append((phrase, [action], [numbers[phrase]]))

    def options(slot: str) -> list[tuple[str, str]]:
        if slot == "menu":
            return [(key, one) for key, said in menus.items() for one in said]
        if slot == "add":
            ids = [key for key in words if key not in NOT_BLOCKS]
        else:
            ids = list(WORDS_OF.get(slot, ()))
        return [(key, one) for key in ids for one in words[key]] or [("#", "#")]

    for action, said in by_action.items():
        kind, _, rest = action.partition(" ")
        if kind in ("number", "menu") or (kind == "word" and rest not in ALONE):
            continue
        for phrase in said:
            slots = SLOT.findall(phrase)
            for chosen in itertools.product(*(options(slot) for slot in slots)):
                sentence = phrase
                for slot, (_, one) in zip(slots, chosen, strict=True):
                    sentence = sentence.replace(f"{{{slot}}}", one)
                optional = OPTIONAL.get(action, set())
                ids = {
                    (slot, key)
                    for slot, (key, _) in zip(slots, chosen, strict=True)
                    if slot not in optional
                }
                used = [
                    f"{'menu' if slot == 'menu' else 'word'} {key}"
                    for slot, (key, _) in zip(slots, chosen, strict=True)
                    if key != "#"
                ]
                take(sentence, (action, frozenset(ids)), [action, *used])
    return found


def _new_clash(
    rows: list[Row], lang: str, changes: dict[tuple[str, str], list[str]]
) -> tuple[str, list[str], list[str], list[str]] | None:
    """The first clash that the changes made, and the changed actions to blame for it."""
    for sentence, mine, other in clashes(rows, lang):
        changed = {a for a in {*mine, *other} if (a, lang) in changes}
        # what only one of the two meanings has is to blame before what both share
        if blamed := sorted(changed & (set(mine) ^ set(other)) or changed):
            return sentence, mine, other, blamed
    return None


def import_phrases(
    text: str, fmt: str, *, path: Path | None = None, write: bool = True
) -> PhraseReport:
    """Put the changed phrases into ``web/voice-phrases.js``; what can't be said is left out."""
    path = path or PHRASES_FILE
    rows = load_phrases(path)
    known = {row["action"]: row for row in rows}
    before = {(row["action"], lang): row[lang] for row in rows for lang in LANGS}
    report = PhraseReport()
    changes: dict[tuple[str, str], list[str]] = {}
    for action, lang, phrases in read_phrases(text, fmt):
        if action not in known:
            if action not in report.unknown:
                report.unknown.append(action)
            continue
        new = _tidy(phrases)
        if not new or not phrases[0].strip():
            report.problems.append(f"{action} ({lang}): it has no command")
            continue
        wrong = [(one, why) for one in new if (why := phrase_problem(action, one))]
        if wrong:
            report.problems += [f"{action} ({lang}): {one!r}: {why}" for one, why in wrong]
            continue
        if new != before[action, lang]:
            changes[action, lang] = new
    for (action, lang), new in changes.items():
        known[action][lang] = new
    # a changed row that makes a sentence ambiguous goes back to what it was
    for lang in LANGS:
        while clash := _new_clash(rows, lang, changes):
            sentence, mine, other, blamed = clash
            report.problems.append(
                f"{', '.join(blamed)} ({lang}): {sentence!r} would also mean something else "
                f"({' + '.join(mine)}; {' + '.join(other)})"
            )
            for action in blamed:
                del changes[action, lang]
                known[action][lang] = before[action, lang]
    report.changed = [(a, lang, before[a, lang], new) for (a, lang), new in changes.items()]
    if report.changed and write:
        _save(rows, path)
        report.written = True
    return report
