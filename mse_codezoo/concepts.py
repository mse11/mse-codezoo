"""The concept map: the programming ideas the course teaches, in course order.

``content/concepts.json`` lists every idea once (``for``, ``lists``, ``recursion``...), with the
module that first teaches it, the ideas it builds on (``needs``) and its name in each language.
A level's ``concepts`` name ids from this map, so the grown-up and class reports, the practice
suggestion and ``codezoo levels validate`` all speak about the same ideas.

Standard library only: the engine must stay importable in Pyodide.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from functools import cache
from pathlib import Path
from typing import Any

from mse_codezoo.i18n import DEFAULT_LANG, LANGS, current

CONCEPTS_FILE = Path(__file__).parent / "content" / "concepts.json"
FORMAT = "codezoo-concepts"


@dataclass(frozen=True)
class Concept:
    id: str
    module: str
    needs: tuple[str, ...] = ()
    names: dict[str, str] = field(default_factory=dict)  # lang -> name

    def name(self, lang: str | None = None) -> str:
        """The idea's name in ``lang`` (default: the current language), else in English."""
        return self.names.get(lang or current()) or self.names.get(DEFAULT_LANG) or self.id

    def public(self) -> dict[str, Any]:
        """What the web client gets: the names in every language, so switching is instant."""
        return {
            "id": self.id,
            "module": self.module,
            "needs": list(self.needs),
            "names": dict(self.names),
        }


def _read(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("concepts"), list):
        raise ValueError(f'{path.name} must be an object with a "concepts" list')
    return data


def _concept(entry: dict[str, Any]) -> Concept:
    names = {DEFAULT_LANG: str(entry.get("name", ""))}
    for lang, text in (entry.get("i18n") or {}).items():
        if isinstance(text, dict) and text.get("name"):
            names[lang] = str(text["name"])
    return Concept(
        id=str(entry.get("id", "")),
        module=str(entry.get("module", "")),
        needs=tuple(str(n) for n in entry.get("needs", [])),
        names={lang: name for lang, name in names.items() if name},
    )


@cache
def _load(path: Path = CONCEPTS_FILE) -> tuple[Concept, ...]:
    return tuple(_concept(e) for e in _read(path)["concepts"] if isinstance(e, dict))


def all_concepts() -> tuple[Concept, ...]:
    """Every concept, in course order."""
    return _load()


@cache
def _by_id() -> dict[str, Concept]:
    return {c.id: c for c in all_concepts()}


def get(concept_id: str) -> Concept | None:
    return _by_id().get(concept_id)


def is_known(concept_id: str) -> bool:
    return concept_id in _by_id()


def concept_name(concept_id: str, lang: str | None = None) -> str:
    """How an idea reads for people: "for loops", "cykly for"; an unknown id stays as it is."""
    found = get(concept_id)
    return found.name(lang) if found else concept_id


@cache
def modules() -> tuple[str, ...]:
    """The course's modules in order: the order in which they first appear in the map."""
    return tuple(dict.fromkeys(c.module for c in all_concepts()))


def module_index(module: str) -> int | None:
    """Where ``module`` sits in the course (0 = first), or None for one the map doesn't know
    (the cub modules, which reuse the main course's ideas)."""
    try:
        return modules().index(module)
    except ValueError:
        return None


def module_concepts(module: str) -> list[str]:
    """The ideas a module teaches first, in course order."""
    return [c.id for c in all_concepts() if c.module == module]


def expand(tags: list[str]) -> list[str]:
    """A level's concept tags as concept ids, each once and in their order.

    A tag that names a module stands for the ideas that module teaches: the level editor once
    wrote ``"concepts": ["loops-1"]``, and levels made then still travel in links and files.
    """
    out: list[str] = []
    for tag in tags:
        ids = module_concepts(tag) if not is_known(tag) and tag in modules() else [tag]
        out += [i for i in ids if i not in out]
    return out


def order_key(concept_id: str) -> tuple[int, str]:
    """Sorts ideas in course order; ones the map doesn't know go last, by name."""
    ids = list(_by_id())
    return (ids.index(concept_id), "") if concept_id in _by_id() else (len(ids), concept_id)


def prerequisites(concept_id: str) -> list[str]:
    """Everything ``concept_id`` builds on, nearest first (its own needs, then theirs...)."""
    out: list[str] = []
    queue = list(get(concept_id).needs) if get(concept_id) else []
    while queue:
        need = queue.pop(0)
        if need in out:
            continue
        out.append(need)
        found = get(need)
        queue += list(found.needs) if found else []
    return out


def map_errors(path: Path = CONCEPTS_FILE) -> list[str]:
    """Problems in the concept map file itself, worded for whoever edits it."""
    try:
        data = _read(path)
    except (OSError, ValueError) as exc:
        return [f"{path.name}: {exc}"]
    errors = []
    if data.get("format") != FORMAT:
        errors.append(f'{path.name}: "format" must be "{FORMAT}"')
    seen: set[str] = set()
    for number, entry in enumerate(data["concepts"], 1):
        if not isinstance(entry, dict):
            errors.append(f"{path.name}: concept {number} must be an object")
            continue
        cid = entry.get("id")
        where = f"{path.name}: concept {cid!r}" if cid else f"{path.name}: concept {number}"
        if not isinstance(cid, str) or not cid.isidentifier():
            errors.append(f"{where}: id must be a word like for or nested_loops")
        elif cid in seen:
            errors.append(f"{where}: the id is used twice")
        if not isinstance(entry.get("module"), str) or not entry.get("module"):
            errors.append(f"{where}: needs a module")
        needs = entry.get("needs", [])
        if not isinstance(needs, list):
            errors.append(f"{where}: needs must be a list of concept ids")
            needs = []
        for need in needs:
            if need == cid or need not in seen:
                errors.append(f"{where}: needs {need!r}, which must come earlier in the file")
        concept = _concept(entry)
        for lang in LANGS:
            if lang not in concept.names:
                errors.append(f"{where}: no name in {lang!r}")
        if isinstance(cid, str):
            seen.add(cid)
    return errors
