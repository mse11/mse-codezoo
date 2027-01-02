"""The child's own helper files: what they cost in stars, which names they can have, and "My
tricks", where a player keeps them for every level (web/documents.js, filemenu.js, tricks.js)."""

import json
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
from http import HTTPStatus
from pathlib import Path

import pytest

from mse_codezoo import stdlib
from mse_codezoo.game import run_level
from mse_codezoo.interpreter import Runner
from mse_codezoo.lang_python import parse
from mse_codezoo.levels import find_level
from mse_codezoo.profiles import MAX_TRICK, MAX_TRICKS, ProfileError, ProfileStore
from mse_codezoo.server import ApiError, dispatch

LEVEL = "m07-l06"  # 5 lines or fewer, must use import; brings its own tricks.py
GO = "def go():\n    grab()\n    step(2)\n    grab()\n    back()\n"
BACK = "def back():\n    turn_left()\n    turn_left()\n    step(4)\n    grab()\n"


def stars(source: str, level: str = LEVEL, **files: str) -> list[tuple[bool, str]]:
    run = run_level(find_level(level), source, modules=files)
    return [(star.earned, star.label) for star in run.check.stars]


# --- stars ---------------------------------------------------------------------------


def test_lines_hidden_in_an_own_file_count():
    earned = stars("from my import go\ngo()\n", my=GO + BACK)
    assert earned[0][0]
    assert earned[1] == (False, "5 lines or fewer (used 12)")  # 2 and 10


def test_the_rest_of_a_long_file_costs_nothing():
    rest = "".join(f"def trick{i}():\n    grab()\n" for i in range(20))
    assert stars("from my import go\ngo()\n", my=GO + BACK + rest) == stars(
        "from my import go\ngo()\n", my=GO + BACK
    )


def test_a_file_that_is_not_imported_costs_nothing():
    assert stars("grab()\n", my=GO + BACK)[1][1].endswith("(used 1)")


def test_the_levels_own_file_is_free():
    source = "from tricks import hop, turn_around\ngrab()\nhop(2)\nturn_around()\nhop(4)\n"
    assert [earned for earned, _ in stars(source)] == [True, True, True]


def test_an_idea_used_in_an_own_file_counts():
    source = "from my import turn_around\nstep(1)\ngrab()\nturn_around()\nstep(2)\ngrab()\n"
    mine = "def turn_around():\n    turn_left()\n    turn_left()\n"
    assert stars(source, "m07-l01", my=mine)[2][0]  # the level asks for a `def`


def test_files_that_import_each_other_are_counted_once():
    earned = stars(
        "from a import x\nx()\n", a="from b import x\n", b="from a import x\ndef x():\n    grab()\n"
    )
    assert earned[1][1].endswith("(used 6)")


# --- the API -------------------------------------------------------------------------


@pytest.fixture
def store(tmp_path):
    return ProfileStore(tmp_path)


def post(store, path, **body):
    return dispatch("POST", path, {}, body, store)


@pytest.mark.parametrize("name", ["tricks", "random", "class"])
def test_names_that_are_taken(store, name):
    with pytest.raises(ApiError) as caught:
        post(store, "/api/run", level=LEVEL, source="grab()\n", modules={name: "grab()\n"})
    assert caught.value.status == HTTPStatus.BAD_REQUEST


def test_the_page_knows_the_reserved_names(store):
    reserved = dispatch("GET", "/api/info", {}, {}, store)["reserved"]
    assert {"random", "math", "class", "import"} <= set(reserved)
    runner = Runner(parse("").program)
    assert all(stdlib.load(runner, name) is not None for name in stdlib.NAMES)


def test_a_file_changes_its_commands_with_the_animal(store):
    body = {"source": "def pick():\n    grab()\n", "from": "monkey", "to": "penguin"}
    penguin = post(store, "/api/reskin", **body)["source"]
    assert "catch()" in penguin
    back = {"source": penguin, "from": "penguin", "to": "monkey"}
    assert "grab()" in post(store, "/api/reskin", **back)["source"]


def test_keep_rename_and_forget(store):
    path = f"/api/profiles/{store.add('Ada', 'fox').id}/tricks"
    post(store, path, name="moves", text="grab()\n", animal="fox")
    post(store, path, name="hops", was="moves", text="step(1)\n", animal="fox")
    assert dispatch("GET", path, {}, {}, store) == {"hops": {"text": "step(1)\n", "animal": "fox"}}
    assert post(store, path, forget="hops") == {}


# --- "My tricks" in the player's data --------------------------------------------------


def test_tricks_have_limits(store):
    player = store.add("Ada", "fox").id
    for i in range(MAX_TRICKS):
        store.keep_trick(player, f"t{i}", "", "fox")
    store.keep_trick(player, "t0", "grab()\n", "fox")  # one that is there can change
    for name, text, animal in (
        ("more", "", "fox"),
        ("t1", "x" * (MAX_TRICK + 1), "fox"),
        ("t1", "", "no-such-animal"),
        ("../x", "", "fox"),
    ):
        with pytest.raises(ProfileError):
            store.keep_trick(player, name, text, animal)
    with pytest.raises(ProfileError):  # never over another file
        store.keep_trick(player, "t2", "", "fox", was="t1")


def test_tricks_go_with_the_player(store):
    player = store.add("Ada", "fox")
    store.keep_trick(player.id, "moves", "grab()\n", "fox")
    data = store.export(player.id)
    data["tricks"]["../bad"] = {"text": "", "animal": "fox"}
    copy = store.import_(data)
    assert store.tricks(copy.id) == {"moves": {"text": "grab()\n", "animal": "fox"}}
    store.remove(player.id)
    assert not (store.root / "tricks" / f"{player.id}.json").exists()
    assert store.tricks(copy.id)


def test_saving_at_the_same_moment_loses_nothing(store):
    """Step pressed several times quickly: the runs and the tricks are saved one by one."""
    player = store.add("Ada", "fox").id
    tricks = f"/api/profiles/{player}/tricks"

    def request(i: int) -> None:
        if i % 2:
            post(store, tricks, name=f"t{i}", text="grab()\n", animal="fox")
        else:
            post(store, "/api/run", level="m01-l01", source="grab()\n", profile=player)

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(request, range(16)))  # raises what a request raised
    assert store.progress(player)["levels"]["m01-l01"]["attempts"] == 8
    assert len(store.tricks(player)) == 8


# --- the steps to undo (web/documents.js) ------------------------------------------------


@pytest.fixture(scope="module")
def steps():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    script = Path(__file__).parent / "js" / "documents.mjs"
    run = subprocess.run([node, str(script)], capture_output=True, encoding="utf-8", timeout=60)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def test_undo_takes_back_typing_and_blocks_in_their_order(steps):
    one, both = "step(1)\n", "step(1)\ngrab()\n"
    assert steps["start"] == [False, False]
    # blocks that only moved aside together are no step
    assert steps["back"] == [[True, one, 1], [True, "", 0], [False, "", 0]]
    assert steps["again"] == [[True, one, 1], [True, both, 2], [False, both, 2]]
    assert steps["newChange"] == [False, one]  # a new change: nothing to do again


def test_each_file_has_its_own_steps(steps):
    assert steps["ownStart"] == [False, ""]
    assert steps["own"] == [True, "", 0]
    text, before, module, names = steps["renamed"]
    assert text == "from jumps import go\ngo()\n"
    assert (before, module, names) == ("from jumps import go\n", "jumps", ["jumps"])
    assert steps["most"] == 100
