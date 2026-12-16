"""Every text a learner or grown-up sees, with its translation, for a translator to review.

``collect()`` gathers the English text and its translation from all the places they live:

- ``engine``  messages of the engine (``locale/<lang>.json``, the ``t()`` calls)
- ``web``     the web interface (the language table in ``web/i18n.js``)
- ``concept`` names of the programming ideas (``content/concepts.json``, the concept map)
- ``level``   level titles, hints and prompts for the grown-up (``i18n`` in each level)
- ``animal``  animal, world and item names of each animal pack, with plural forms
- ``game``    game titles and help texts
- ``checks``  the concept-check questions for pilots

``export_units()`` writes them as CSV (a spreadsheet: fill in the ``reviewed`` column) or
XLIFF 1.2 (for a translator's CAT tool: edit the targets). ``import_review()`` reads such a
file back and puts every changed translation into its source file, after checking that
the placeholders (``{animal}``, ``{B}``) are still there. Standard library only.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import xml.etree.ElementTree as ET
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

PACKAGE = Path(__file__).parent
CONTENT = PACKAGE / "content"
WEB_I18N = PACKAGE / "web" / "i18n.js"
AREAS = ("engine", "web", "concept", "level", "animal", "game", "checks")
FORMATS = ("csv", "xliff")
FEW_LANGS = {"sk", "cs", "pl", "uk", "ru"}  # languages with a separate plural for 2 to 4
CSV_COLUMNS = ("id", "area", "status", "context", "english", "translation", "reviewed", "comment")

# a placeholder the program fills in: {animal}, {max}, {B}, {B.many}; "{{" is a literal brace
PLACEHOLDER = re.compile(r"(?<!\{)\{([A-Za-z_][\w.]*)\}(?!\})")
ITEM = re.compile(r"[A-Z](?:\.(?:one|few|many))?$")

NOTES = {
    "engine": "Engine message. Keep every {placeholder} exactly; Python words and command "
    "names (for, step, grab) stay English.",
    "web": "Web interface text. Keep every {placeholder} exactly.",
    "concept": "Name of a programming idea, shown in lists of levels and progress.",
    "animal": "Name used inside other texts. One = 1, few = 2 to 4, many = 5 and more.",
    "game": "Text of a game that children make and play.",
    "checks": "Pilot concept-check question (same question before and after a module).",
}


@dataclass
class Unit:
    """One text to translate. ``where`` says how to write a new translation back."""

    id: str
    area: str
    source: str
    target: str | None  # None: not translated, the English text is shown
    context: str = ""
    where: dict[str, Any] = field(default_factory=dict, repr=False)

    @property
    def status(self) -> str:
        if self.target is None or self.target == "":
            return "missing"
        if self.target == self.source and re.search(r"[a-z]{3}", self.source):
            return "same as English"
        return ""


def _hash(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:10]


def _rel(path: Path) -> str:
    return path.relative_to(PACKAGE).as_posix()


# --- collecting -----------------------------------------------------------------------


def collect(lang: str = "sk", areas: Iterable[str] = AREAS) -> list[Unit]:
    areas = set(areas)
    units: list[Unit] = []
    if "engine" in areas:
        units += _engine(lang)
    if "web" in areas:
        units += _web(lang)
    if "concept" in areas:
        units += _concepts(lang)
    if "level" in areas:
        units += _levels(lang)
    if "animal" in areas:
        units += _animals(lang)
    if "game" in areas:
        units += _bilingual(sorted((CONTENT / "games").glob("*.json")), lang, "game")
    if "checks" in areas:
        units += _bilingual([CONTENT / "checks.json"], lang, "checks")
    return units


def _engine(lang: str) -> list[Unit]:
    path = PACKAGE / "locale" / f"{lang}.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    return [
        Unit(
            f"engine/{_hash(key)}",
            "engine",
            key,
            value,
            NOTES["engine"],
            {"kind": "pair", "file": _rel(path), "key": key},
        )
        for key, value in data.items()
        if not key.startswith("_")
    ]


JS_PAIR = re.compile(r'^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*"),?\s*(?://.*)?$')


def _js_block(lines: list[str], opening: str) -> tuple[int, int]:
    start = next(i for i, line in enumerate(lines) if line.startswith(opening))
    end = next(i for i in range(start, len(lines)) if lines[i].startswith("};"))
    return start, end


def _web(lang: str) -> list[Unit]:
    """The interface table in web/i18n.js (a JavaScript file)."""
    lines = WEB_I18N.read_text(encoding="utf-8").splitlines()
    table: dict[str, str] = {}  # the last one wins, as in JavaScript
    start, end = _js_block(lines, f"const {lang.upper()} = {{")
    for line in lines[start + 1 : end]:
        match = JS_PAIR.match(line)
        if match:
            table[json.loads(match[1])] = json.loads(match[2])
    return [
        Unit(
            f"web/{_hash(key)}",
            "web",
            key,
            value,
            NOTES["web"],
            {"kind": "js", "file": _rel(WEB_I18N), "key": key},
        )
        for key, value in table.items()
    ]


def _concepts(lang: str) -> list[Unit]:
    """The names of the ideas in the concept map (content/concepts.json)."""
    path = CONTENT / "concepts.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    units = []
    for i, entry in enumerate(data["concepts"]):
        theirs = entry.get("i18n", {}).get(lang, {}).get("name")
        note = f"{NOTES['concept']} Module: {entry.get('module', '')}."
        units.append(
            Unit(
                f"concept/{entry['id']}",
                "concept",
                entry["name"],
                theirs,
                note,
                {"kind": "json", "file": _rel(path), "path": ["concepts", i, "i18n", lang, "name"]},
            )
        )
    return units


def _levels(lang: str) -> list[Unit]:
    units = []
    for path in sorted((CONTENT / "levels").glob("*/*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        own = data.get("i18n", {}).get(lang, {})
        core = not data.get("signature")
        who = (
            "core level: every animal can play it, and only the basic form of the animal's "
            "and items' names is swapped, so prefer {B} or neutral words (zvieratko, kúsok)"
            if core
            else f"signature level: only the {data.get('animal', 'monkey')} plays it"
        )
        title = f'Level {data["id"]} "{data.get("title", "")}"'
        for key in ("title", "coplay", "hints"):
            english = data.get(key)
            if not english:
                continue
            if isinstance(english, str):
                note = (
                    f"{title}: {key}; {who}. {{B}} is the item on tile B "
                    f"({{B.few}}, {{B.many}}: plurals)."
                )
                units.append(
                    Unit(
                        f"level/{data['id']}/{key}",
                        "level",
                        english,
                        own.get(key),
                        note,
                        {"kind": "json", "file": _rel(path), "path": ["i18n", lang, key]},
                    )
                )
                continue
            theirs = own.get(key) or []
            for i, text in enumerate(english):
                note = f"{title}: hint {i + 1} of {len(english)}; {who}."
                units.append(
                    Unit(
                        f"level/{data['id']}/{key}/{i}",
                        "level",
                        text,
                        theirs[i] if i < len(theirs) else None,
                        note,
                        {"kind": "json", "file": _rel(path), "path": ["i18n", lang, key, i]},
                    )
                )
    return units


def _animals(lang: str) -> list[Unit]:
    units = []
    for path in sorted((CONTENT / "animals").glob("*/pack.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        en, own = data["names"].get("en", {}), data["names"].get(lang, {})
        pack = data["id"]
        for key in ("animal", "world"):
            if key in en:
                units.append(
                    Unit(
                        f"animal/{pack}/{key}",
                        "animal",
                        en[key],
                        own.get(key),
                        f"{pack}: name of the {key}. {NOTES['animal']}",
                        {"kind": "json", "file": _rel(path), "path": ["names", lang, key]},
                    )
                )
        for tile, forms in en.get("items", {}).items():
            theirs = own.get("items", {}).get(tile, {})
            # "few" (2 to 4) is a form English doesn't have; its English is the plural
            for form in ("one", "few", "many"):
                english = forms.get(form) or forms.get("many") or forms["one"]
                if form == "few" and lang not in FEW_LANGS and "few" not in theirs:
                    continue
                units.append(
                    Unit(
                        f"animal/{pack}/items/{tile}/{form}",
                        "animal",
                        english,
                        theirs.get(form),
                        f"{pack}: item on tile {tile}, form '{form}'. {NOTES['animal']}",
                        {
                            "kind": "json",
                            "file": _rel(path),
                            "path": ["names", lang, "items", tile, form],
                        },
                    )
                )
    return units


def _bilingual(paths: list[Path], lang: str, area: str) -> list[Unit]:
    """Files where a text is written as {"en": ..., "<lang>": ...} anywhere inside."""
    units = []
    for path in paths:
        data = json.loads(path.read_text(encoding="utf-8"))
        name = data.get("id", path.stem) if area == "game" else "checks"
        for where, pair in _pairs(data, []):
            english, theirs = pair["en"], pair.get(lang)
            texts = english if isinstance(english, list) else [english]
            for i, text in enumerate(texts):
                if not isinstance(text, str) or not text.strip():
                    continue
                indexed = isinstance(english, list)
                target = (
                    (theirs[i] if isinstance(theirs, list) and i < len(theirs) else None)
                    if indexed
                    else theirs
                )
                tail = [i] if indexed else []
                label = "/".join(str(p) for p in [*where, *tail])
                units.append(
                    Unit(
                        f"{area}/{name}/{label}" if area == "game" else f"checks/{label}",
                        area,
                        text,
                        target,
                        f"{name}: {label}. {NOTES[area]}",
                        {
                            "kind": "bilingual",
                            "file": _rel(path),
                            "path": [*where, lang, *tail],
                            "english": text,
                        },
                    )
                )
    return units


def _pairs(node: Any, where: list[Any]) -> Iterable[tuple[list[Any], dict[str, Any]]]:
    if isinstance(node, dict):
        if "en" in node and isinstance(node["en"], (str, list)):
            yield where, node
            return
        for key, value in node.items():
            yield from _pairs(value, [*where, key])
    elif isinstance(node, list):
        for i, value in enumerate(node):
            yield from _pairs(value, [*where, i])


# --- writing a file for the translator ----------------------------------------------


def export_units(units: list[Unit], fmt: str, lang: str = "sk") -> str:
    if fmt == "csv":
        out = io.StringIO()
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(CSV_COLUMNS)
        for u in units:
            writer.writerow([u.id, u.area, u.status, u.context, u.source, u.target or "", "", ""])
        return "﻿" + out.getvalue()  # Excel reads UTF-8 only with the mark
    if fmt == "xliff":
        root = ET.Element("xliff", version="1.2", xmlns="urn:oasis:names:tc:xliff:document:1.2")
        file = ET.SubElement(root, "file", original="codezoo", datatype="plaintext")
        file.set("source-language", "en")
        file.set("target-language", lang)
        body = ET.SubElement(file, "body")
        for area in AREAS:
            group = ET.SubElement(body, "group", id=area, resname=area)
            for u in (u for u in units if u.area == area):
                unit = ET.SubElement(group, "trans-unit", id=u.id, resname=u.id)
                unit.set("xml:space", "preserve")
                ET.SubElement(unit, "source").text = u.source
                target = ET.SubElement(unit, "target")
                target.text = u.target or ""
                target.set("state", "needs-translation" if u.status == "missing" else "translated")
                ET.SubElement(unit, "note").text = u.context
            if not len(group):
                body.remove(group)
        ET.indent(root)
        return (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            + ET.tostring(root, encoding="unicode")
            + "\n"
        )
    raise ValueError(f"unknown format {fmt!r}: use one of {', '.join(FORMATS)}")


# --- reading the review back ------------------------------------------------------------


@dataclass
class Review:
    changed: list[tuple[Unit, str]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)
    comments: list[tuple[str, str]] = field(default_factory=list)
    unknown: list[str] = field(default_factory=list)
    files: list[str] = field(default_factory=list)


def read_review(text: str, fmt: str) -> tuple[dict[str, str], dict[str, str]]:
    """The reviewed translations by id, and the reviewer's comments by id."""
    texts: dict[str, str] = {}
    comments: dict[str, str] = {}
    if fmt == "csv":
        for row in csv.DictReader(io.StringIO(text.lstrip("﻿"))):
            key = (row.get("id") or "").strip()
            if not key:
                continue
            # the 'reviewed' column wins; a translator may also just fix the 'translation'
            # column in place (an unchanged one changes nothing on import)
            if (row.get("reviewed") or "").strip():
                texts[key] = row["reviewed"]
            elif (row.get("translation") or "").strip():
                texts[key] = row["translation"]
            if (row.get("comment") or "").strip():
                comments[key] = row["comment"].strip()
        return texts, comments
    if fmt == "xliff":
        ns = {"x": "urn:oasis:names:tc:xliff:document:1.2"}
        root = ET.fromstring(text)
        for unit in root.iter(f"{{{ns['x']}}}trans-unit"):
            target = unit.find("x:target", ns)
            if target is not None:
                texts[unit.get("id", "")] = "".join(target.itertext())
            notes = [
                n.text or ""
                for n in unit.findall("x:note", ns)
                if n.get("from") not in (None, "developer")
            ]
            if notes:
                comments[unit.get("id", "")] = " ".join(notes).strip()
        return texts, comments
    raise ValueError(f"unknown format {fmt!r}: use one of {', '.join(FORMATS)}")


def placeholder_problem(unit: Unit, new: str) -> str | None:
    """Why ``new`` can't replace the translation of ``unit``, or None."""
    want, got = set(PLACEHOLDER.findall(unit.source)), set(PLACEHOLDER.findall(new))
    if unit.area == "level":  # item names may change their form: {B} -> {B.few}
        strange = {p for p in got if not ITEM.match(p)} - want
        return f"unknown placeholder {{{sorted(strange)[0]}}}" if strange else None
    if got != want:
        missing, extra = sorted(want - got), sorted(got - want)
        parts = [f"missing {{{p}}}" for p in missing] + [f"unknown {{{p}}}" for p in extra]
        return ", ".join(parts)
    return None


def import_review(text: str, fmt: str, lang: str = "sk", *, write: bool = True) -> Review:
    reviewed, comments = read_review(text, fmt)
    units = {u.id: u for u in collect(lang)}
    review = Review(comments=sorted(comments.items()))
    for key, new in reviewed.items():
        unit = units.get(key)
        if unit is None:
            review.unknown.append(key)
            continue
        if new == (unit.target or "") or not new.strip():
            continue
        problem = placeholder_problem(unit, new)
        if problem:
            review.problems.append(f"{key}: {problem}")
            continue
        review.changed.append((unit, new))
    if write and review.changed:
        review.files = _write(review.changed, lang, review.problems)
    return review


def _write(changes: list[tuple[Unit, str]], lang: str, problems: list[str]) -> list[str]:
    by_file: dict[str, list[tuple[Unit, str]]] = {}
    for unit, new in changes:
        by_file.setdefault(unit.where["file"], []).append((unit, new))
    written = []
    for name, items in by_file.items():
        path = PACKAGE / name
        text = path.read_text(encoding="utf-8")
        before = text
        if all(u.where["kind"] == "json" for u, _ in items):
            data = json.loads(text)
            for unit, new in items:
                _set(data, unit.where["path"], new)
            text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        else:
            for unit, new in items:
                changed = _replace(text, unit, new, lang)
                if changed is None:
                    problems.append(f"{unit.id}: could not find it in {name}; change it by hand")
                else:
                    text = changed
        if text != before:
            ending = "\r\n" if b"\r\n" in path.read_bytes() else "\n"  # keep the file's own
            path.write_text(text, encoding="utf-8", newline=ending)
            written.append(name)
    return written


def _set(data: Any, path: list[Any], value: str) -> None:
    node = data
    for i, key in enumerate(path[:-1]):
        if isinstance(node, dict) and key not in node:
            node[key] = [] if isinstance(path[i + 1], int) else {}
        node = node[key]
    last = path[-1]
    if isinstance(node, list):
        while len(node) <= last:
            node.append("")
    node[last] = value


def _lit(text: str) -> str:
    return json.dumps(text, ensure_ascii=False)


def _replace(text: str, unit: Unit, new: str, lang: str) -> str | None:
    """Swap one translation inside a hand-formatted file, touching nothing else."""
    kind, old = unit.where["kind"], unit.target
    if old is None:
        return None  # no place to put it yet: added by hand
    if kind in ("pair", "js"):
        pattern = re.compile(
            rf"({re.escape(_lit(unit.where['key']))}\s*:\s*){re.escape(_lit(old))}"
        )
    else:  # a {"en": ..., "<lang>": ...} pair in a hand-formatted JSON file
        pattern = re.compile(re.escape(_lit(old)))
        if len(pattern.findall(text)) != 1:
            pattern = re.compile(rf"({re.escape(_lit(lang))}\s*:\s*){re.escape(_lit(old))}")
            if len(pattern.findall(text)) != 1:
                return None
        else:
            return pattern.sub(lambda m: _lit(new), text)
    result, count = pattern.subn(lambda m: m[1] + _lit(new), text)
    return result if count else None
