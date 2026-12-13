"""What kind of practice a level is (Level.task): "build", "fix" or "finish",
shown to children on the level and to teachers in their level list."""

import json
from pathlib import Path

from mse_codezoo.game import level_to_json
from mse_codezoo.levels import TASKS, Level, find_level, validate_level_data

LEVELS = Path(__file__).parent.parent / "mse_codezoo" / "content" / "levels"


def base(**extra):
    data = json.loads((LEVELS / "m01-sequences" / "l01.json").read_text(encoding="utf-8"))
    data.update(extra)
    return data


def test_a_bug_to_fix_and_a_program_to_build():
    assert find_level("m01-l07").task == "fix"  # "Grabbed too soon": the order is wrong
    assert find_level("m01-l01").task == "build"
    assert find_level("cub1-l04").task == "fix"  # a cub "fix" step


def test_a_starter_without_a_bug_is_to_finish_and_a_level_may_name_its_kind():
    assert Level.from_dict(base(starter="step(1)\n")).task == "finish"
    assert Level.from_dict(base(starter="step(1)\n", concepts=["debugging"])).task == "fix"
    assert Level.from_dict(base(starter="step(1)\n", task="fix")).task == "fix"
    assert find_level("m11-l05").task == "fix"  # named: StopIteration breaks the starter


def test_every_level_has_a_known_kind():
    for path in LEVELS.glob("*/*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        assert Level.from_dict(data).task in TASKS, path


def test_a_named_kind_must_fit_the_level():
    def errors(**extra):
        return validate_level_data(base(**extra)).errors

    assert any("task must be one of" in e for e in errors(task="guess"))
    assert any("task must be one of" in e for e in errors(task="predict"))  # removed
    assert any("needs a starter" in e for e in errors(task="fix"))
    assert any("opens empty" in e for e in errors(task="build", starter="step(1)\n"))
    assert not errors(task="fix", starter="step(1)\n")


def test_the_page_gets_the_kind():
    assert level_to_json(find_level("m01-l07"))["task"] == "fix"
