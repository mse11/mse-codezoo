import json

import pytest

from mse_codezoo.game import (
    block_sets,
    level_to_json,
    lock_reason,
    run_level,
    solution_blocks,
    solution_errors,
)
from mse_codezoo.levels import (
    LevelError,
    find_level,
    level_files,
    load_level,
    load_pack,
    solution_path,
    validate_level,
)

BUNDLED = level_files()


def test_at_least_five_levels_ship():
    assert len(BUNDLED) >= 5


@pytest.mark.parametrize("path", BUNDLED, ids=lambda p: f"{p.parent.name}/{p.name}")
def test_bundled_level_is_valid_and_its_solution_earns_every_star(path):
    assert validate_level(path).errors == []
    assert solution_errors(load_level(path)) == []


def test_level_ids_are_unique():
    ids = [load_level(path).id for path in BUNDLED]
    assert len(ids) == len(set(ids))


def test_find_level_by_id_and_by_path():
    by_id = find_level("m01-l01")
    assert by_id.shown_title == "One banana"
    assert find_level(str(by_id.path)).id == "m01-l01"
    with pytest.raises(LevelError, match="No level called"):
        find_level("m99-l99")


def test_load_pack():
    assert load_pack("monkey").item_name("B") == "banana"
    with pytest.raises(LevelError, match="No animal pack"):
        load_pack("kraken")


def test_run_level_reports_parse_errors_without_running():
    run = run_level(find_level("m01-l01"), "step(\n")
    assert not run.parsed.ok
    assert run.result is None and run.check is None


def test_run_level_line_of_error():
    run = run_level(find_level("m01-l01"), "step(1)\n\nstep(9)\n")
    assert run.line_of(run.result.error.node_id) == 3


def write_level(tmp_path, data, solution="step(1)\ngrab()\n"):
    path = tmp_path / "l01.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    if solution is not None:
        (tmp_path / "l01.solution.py").write_text(solution, encoding="utf-8")
    return path


GOOD = {
    "id": "t-l01",
    "module": "sequences",
    "concepts": [],
    "world": {"tiles": [".B"], "start": [0, 0, "east"]},
    "goal": {"type": "collect_all", "item": "B"},
}


def test_validate_reports_structural_problems(tmp_path):
    bad = {
        **GOOD,
        "world": {"tiles": [".B"], "start": [0, 0, "up"]},
        "goal": {"type": "no such goal"},
        "constraints": {"maxLines": 0, "mustUse": ["Teleport"]},
        "animal": "kraken",
    }
    errors = " | ".join(validate_level(write_level(tmp_path, bad, solution=None)).errors)
    for expected in (
        "missing reference solution",
        "world.start",
        "goal.type",
        "maxLines",
        "Teleport",
        "unknown animal",
    ):
        assert expected in errors


def test_validate_goal_item_must_exist(tmp_path):
    data = {**GOOD, "goal": {"type": "collect_all", "item": "Z"}}
    assert "does not appear" in validate_level(write_level(tmp_path, data)).errors[0]


def test_solution_that_misses_a_star_is_reported(tmp_path):
    data = {**GOOD, "constraints": {"maxLines": 1}}
    errors = solution_errors(load_level(write_level(tmp_path, data)))
    assert "earns 2/3 stars" in errors[0]


STARTERS = [load_level(p) for p in BUNDLED if load_level(p).starter]


def test_some_levels_open_with_a_starter_program():
    assert len(STARTERS) >= 3


@pytest.mark.parametrize("level", STARTERS, ids=lambda lvl: lvl.id)
def test_debugging_starters_need_fixing(level):
    run = run_level(level, level.starter)
    assert run.parsed.ok
    assert run.check is not None and run.check.earned < 3, "the starter already solves the level"


def test_modules_one_and_two_have_about_twelve_levels():
    ids = [load_level(p).id for p in BUNDLED]
    assert sum(i.startswith("m01-") for i in ids) >= 10
    assert sum(i.startswith("m02-") for i in ids) >= 10


def test_validate_rejects_a_starter_that_is_not_python(tmp_path):
    data = {**GOOD, "starter": "step(\n"}
    assert "starter is not valid Python" in validate_level(write_level(tmp_path, data)).errors


def test_the_solution_filter_shows_only_the_blocks_the_solution_uses():
    level = find_level("m03-l01")  # steps = 4 / step(steps) / grab()
    assert solution_blocks(level) == ["step", "grab", "set", "var"]
    sets = block_sets(level, load_pack(level.animal))
    assert sets["solution"] == ["step", "grab", "set", "var"]
    assert set(sets["solution"]) <= set(level.unlocked_blocks)
    # another animal's names (the penguin catch()es) give the same blocks
    assert level_to_json(level, "penguin")["blockSets"]["solution"] == sets["solution"]


def test_every_bundled_solution_gives_the_solution_filter_some_blocks():
    for path in level_files():
        level = load_level(path)
        if solution_path(path).is_file() and lock_reason(level) is None:
            assert solution_blocks(level), level.id


def test_the_level_list_names_each_levels_commands():
    from mse_codezoo.server import list_levels

    by_id = {level["id"]: level for level in list_levels()}
    assert by_id["m03-l01"]["blocks"] == ["step", "grab", "set", "var"]  # its solution's
    assert all(level["blocks"] for level in by_id.values())  # every level names some
