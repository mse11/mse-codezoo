"""The medal shelf in "My zoo" (web/medals.js): a medal for each solved level, from its stars.
tests/js/medals.mjs asks the real module in Node; this checks its answers."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from mse_codezoo.server import dispatch_json

SCRIPT = Path(__file__).parent / "js" / "medals.mjs"


@pytest.fixture(scope="module")
def answers():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    run = subprocess.run([node, str(SCRIPT)], capture_output=True, encoding="utf-8", timeout=60)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def test_a_solved_level_has_a_medal_from_its_stars(answers):
    assert answers["medals"] == [0, 0, 1, 1, 2, 3]
    assert answers["names"] == ["no medal yet", "bronze medal", "silver medal", "gold medal"]


def test_a_place_has_the_number_of_the_level_list(answers):
    assert answers["numbers"] == ["4", "10", "7"]


def test_the_level_list_names_the_modules(tmp_path):
    from mse_codezoo.profiles import ProfileStore

    answer = dispatch_json("GET", "/api/levels", "{}", "{}", ProfileStore(tmp_path), "sk")
    levels = json.loads(answer)["data"]
    first = next(level for level in levels if level["module"] == "sequences")
    assert first["moduleName"] == "Postupnosti" and first["moduleEmoji"] == "👣"
    assert all(level["moduleName"] for level in levels)
