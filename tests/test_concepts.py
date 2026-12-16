"""The concept map (content/concepts.json): one list of the ideas the course teaches, used by
the level files, `levels validate`, the grown-up and class reports, the practice suggestion,
the web page's names, the level editor and the translators' export."""

import json
from pathlib import Path

import pytest

from mse_codezoo import concepts
from mse_codezoo.i18n import LANGS, use_lang
from mse_codezoo.levels import (
    CUB_PREFIX,
    Level,
    find_level,
    level_files,
    load_level,
    validate_level_data,
)
from mse_codezoo.profiles import PRACTICE_AFTER, Attempt, ProfileStore
from mse_codezoo.server import dispatch

ROOT = Path(__file__).parents[1] / "mse_codezoo"
WEB = ROOT / "web"
LEVELS = [load_level(p) for p in level_files()]
RAW = {p: json.loads(p.read_text(encoding="utf-8")) for p in level_files()}


def base(**extra):
    data = json.loads(find_level("m01-l01").path.read_text(encoding="utf-8"))
    data.update(extra)
    return data


@pytest.fixture
def store(tmp_path):
    store = ProfileStore(tmp_path)
    store.add("Ada", "fox")
    return store


def record(store, level_id, solved, stars=0):
    level = find_level(level_id)
    store.record("Ada", Attempt(level.id, level.concepts, solved, stars))


# --- the map itself -------------------------------------------------------------------------


def test_the_map_is_valid_and_in_course_order():
    assert concepts.map_errors() == []
    ids = [c.id for c in concepts.all_concepts()]
    assert len(ids) == len(set(ids))
    modules = concepts.modules()
    assert modules[:4] == ("sequences", "loops-1", "zoo-party", "variables")
    assert modules.index("first-project") < modules.index("island-baseline")
    assert modules[-1] == "island-3.15"
    for concept in concepts.all_concepts():
        for need in concept.needs:  # only ideas learned before
            assert ids.index(need) < ids.index(concept.id), concept.id
        assert all(lang in concept.names for lang in LANGS), concept.id


def test_a_broken_map_is_explained(tmp_path):
    path = tmp_path / "concepts.json"
    path.write_text(
        json.dumps(
            {
                "format": "codezoo-concepts",
                "concepts": [
                    {"id": "for", "module": "loops-1", "needs": ["while"], "name": "for loops"},
                    {
                        "id": "for",
                        "module": "loops-1",
                        "needs": [],
                        "name": "again",
                        "i18n": {"sk": {"name": "znova"}},
                    },
                    {
                        "id": "nested loops",
                        "module": "",
                        "name": "x",
                        "i18n": {"sk": {"name": "x"}},
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    errors = " | ".join(concepts.map_errors(path))
    for expected in (
        "must come earlier",
        "used twice",
        "no name in 'sk'",
        "needs a module",
        "id must be a word",
    ):
        assert expected in errors


def test_names_follow_the_language():
    assert concepts.concept_name("for") == "for loops"
    with use_lang("sk"):
        assert concepts.concept_name("for") == "cykly for"
    assert concepts.concept_name("no_such_idea") == "no_such_idea"


def test_prerequisites_are_nearest_first():
    found = concepts.prerequisites("recursion")
    assert found[:3] == ["def", "if", "return"]
    assert "call" in found and "recursion" not in found
    assert concepts.prerequisites("call") == []


# --- the levels --------------------------------------------------------------------------------


def test_every_bundled_level_names_known_ideas_and_a_known_module():
    for path, data in RAW.items():
        assert data["concepts"], path
        unknown = [c for c in data["concepts"] if not concepts.is_known(c)]
        assert not unknown, f"{path}: {unknown}"
        assert len(set(data["concepts"])) == len(data["concepts"]), path
        module = data["module"]
        assert module.startswith(CUB_PREFIX) or concepts.module_index(module) is not None, path


def test_main_course_levels_use_only_ideas_taught_so_far():
    for level in LEVELS:
        place = concepts.module_index(level.module)
        if place is None or level.module.startswith("island-"):
            continue  # the cub modules and the islands draw on the whole course
        for cid in level.concepts:
            assert concepts.module_index(concepts.get(cid).module) <= place, (level.id, cid)


def test_every_main_module_teaches_its_own_ideas():
    used = {c for level in LEVELS for c in level.concepts}
    for module in concepts.modules():
        assert concepts.module_concepts(module), module
    assert {c.id for c in concepts.all_concepts()} == used  # no idea without a level


def test_the_old_loops_module_name_is_gone():
    # m02-l04b said "loops" and so showed as a module of its own
    assert find_level("m02-l04b").module == "loops-1"
    assert {level.module for level in LEVELS if level.id.startswith("m02-")} == {"loops-1"}


def test_validation_names_unknown_ideas_unknown_modules_and_ideas_from_later():
    def errors(**change):
        return " | ".join(validate_level_data(base(**change)).errors)

    assert errors() == ""
    assert "doesn't know: loop" in errors(concepts=["call", "loop"])  # an old tag of m02-l04b
    assert "unknown module 'loops'" in errors(module="loops")
    later = errors(concepts=["call", "while"])
    assert "'while' is first taught in module 'loops-2'" in later
    assert errors(concepts=[]) == ""  # an empty list is allowed (a quick test level)
    assert "concepts must be a list" in errors(concepts="call")
    # the release islands and the cub modules draw on the whole course
    island = json.loads(find_level("i310-l03").path.read_text(encoding="utf-8"))
    assert not [e for e in validate_level_data(island).errors if "concept" in e]


def test_a_module_name_stands_for_its_ideas():
    """The level editor once wrote "concepts": [module]; such levels still load and pass."""
    assert concepts.expand(["loops-1", "debugging", "for"]) == ["for", "range", "debugging"]
    level = Level.from_dict(base(module="loops-1", concepts=["loops-1"]))
    assert level.concepts == ["for", "range"]
    assert validate_level_data(base(module="loops-1", concepts=["loops-1"])).errors == []


def test_the_concept_checks_name_known_ideas():
    data = json.loads((ROOT / "content" / "checks.json").read_text(encoding="utf-8"))
    for module, questions in data["modules"].items():
        for question in questions:
            assert concepts.is_known(question["concept"]), (module, question["id"])


# --- reports and suggestions --------------------------------------------------------------------


def test_the_report_lists_ideas_in_course_order_with_their_names(store):
    record(store, "m02-l01", True, 3)
    report = store.report("Ada", LEVELS)
    rows = report["concepts"]
    ids = [row["concept"] for row in rows]
    assert ids == sorted(ids, key=concepts.order_key)
    assert ids[0] == "call" and rows[0]["name"] == "commands" and rows[0]["module"] == "sequences"
    assert len(rows) == len(concepts.all_concepts())  # one row per idea, not per old tag
    with use_lang("sk"):
        names = {row["concept"]: row["name"] for row in store.report("Ada", LEVELS)["concepts"]}
    assert names["for"] == "cykly for"


def test_a_suggestion_names_the_idea_and_prefers_the_levels_main_idea(store):
    level = find_level("m07-l09")  # "Teach before you use": def, then debugging
    assert level.concepts[0] == "def"
    for _ in range(PRACTICE_AFTER):
        record(store, level.id, False)
    suggestion = store.suggest("Ada", level, LEVELS)
    assert suggestion["concept"] == "def" and suggestion["name"] == "functions"
    assert "def" in find_level(suggestion["level"]).concepts


def test_a_new_idea_offers_practice_with_what_it_builds_on(store):
    level = find_level("m10-l01")  # the first recursion level: no earlier one to practise
    earlier = LEVELS[: [lv.id for lv in LEVELS].index(level.id)]
    assert not any("recursion" in lv.concepts for lv in earlier)
    for _ in range(PRACTICE_AFTER):
        record(store, level.id, False)
    suggestion = store.suggest("Ada", level, LEVELS)
    assert suggestion is not None
    assert suggestion["concept"] in concepts.prerequisites("recursion")
    assert suggestion["concept"] in find_level(suggestion["level"]).concepts
    assert not find_level(suggestion["level"]).module.startswith(CUB_PREFIX)


# --- the web -------------------------------------------------------------------------------------


def test_the_page_gets_the_map_with_every_languages_names(store):
    data = dispatch("GET", "/api/concepts", {}, {}, store)
    assert data["modules"] == list(concepts.modules())
    by_id = {c["id"]: c for c in data["concepts"]}
    assert by_id["nested_loops"] == {
        "id": "nested_loops",
        "module": "loops-2",
        "needs": ["for"],
        "names": {"en": "loops in loops", "sk": "cykly v cykloch"},
    }


def test_the_web_takes_its_names_from_the_map():
    i18n = (WEB / "i18n.js").read_text(encoding="utf-8")
    assert "const CONCEPTS" not in i18n and "export function setConcepts" in i18n
    assert "export function loadConcepts" in (WEB / "api.js").read_text(encoding="utf-8")
    for page in ("players.js", "teacher.js", "editor.js"):
        assert "loadConcepts()" in (WEB / page).read_text(encoding="utf-8"), page
    editor = (WEB / "editor.js").read_text(encoding="utf-8")
    assert 'concepts: [$("module").value],' not in editor  # the ticked ideas, not the module
    assert 'id="concepts"' in (WEB / "editor.html").read_text(encoding="utf-8")
    app = (WEB / "app.js").read_text(encoding="utf-8")
    assert "run.suggestion.name" in app  # "practise for loops", not "practise for"
