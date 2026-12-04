"""How the animals move (web/motion.js): four archetypes (heavy, agile, tall, small) give
each animal its own weight and energy. tests/js/motion.mjs runs the module headless in Node;
this checks the presets and the motion maths."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from mse_codezoo.levels import animal_names

SCRIPT = Path(__file__).parent / "js" / "motion.mjs"


@pytest.fixture(scope="module")
def motion():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    result = subprocess.run([node, str(SCRIPT)], capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_every_animal_has_an_archetype(motion):
    missing = set(animal_names()) - set(motion["species"])
    assert not missing, missing
    assert set(motion["species"].values()) == {"heavy", "agile", "tall", "small"}
    assert motion["motionOf"] == {"hippo": "heavy", "unknown": "agile"}


def test_heavy_animals_are_slower_and_lower_than_agile_ones(motion):
    heavy, agile = motion["archetypes"]["heavy"], motion["archetypes"]["agile"]
    assert heavy["anticipationFrames"] > agile["anticipationFrames"]
    assert heavy["stepBounceY"] < agile["stepBounceY"] and heavy["hopHeight"] < agile["hopHeight"]
    assert heavy["idleFreqMultiplier"] < 1 < agile["idleFreqMultiplier"]
    assert motion["archetypes"]["tall"]["headLagFrames"] >= 4  # the long neck swings late
    assert motion["archetypes"]["small"]["squashFactor"] == max(
        a["squashFactor"] for a in motion["archetypes"].values()
    )


@pytest.mark.parametrize("name", ["heavy", "agile", "tall", "small"])
def test_blinks_come_at_uneven_times_and_sometimes_twice(motion, name):
    blinks = motion[f"blink_{name}"]
    least, most = motion["archetypes"][name]["blinkEverySeconds"]
    assert blinks["deepest"] == pytest.approx(1)  # fully shut (the eyes go to scale 0.12)
    assert blinks["longest"] <= most + 0.6
    assert blinks["doubles"] >= 1  # a double blink now and then
    assert blinks["count"] >= 120 / (most + 0.5)


def test_head_and_tail_follow_the_body_late(motion):
    step = motion["step"]["agile"]
    assert step["roll"]["at"] == pytest.approx(0.5, abs=0.02)
    assert step["head"]["at"] > step["roll"]["at"] and step["tail"]["at"] > step["head"]["at"]
    assert step["y"]["value"] == pytest.approx(0.2)  # the agile step's bounce
    assert motion["step"]["tall"]["head"]["at"] > step["head"]["at"]  # a long neck lags more
    assert motion["step"]["ends"] == {"y": 0, "roll": 0, "headRoll": 0, "headNod": 0, "tail": 0}
    left, right = motion["step"]["side"]
    assert left == -right != 0  # the roll swaps sides every step


def test_idle_rhythms_differ_and_settling_overshoots(motion):
    assert motion["idle"]["breath"] != motion["idle"]["headTilt"]
    assert motion["idle"]["slowerWhenHeavy"]
    assert motion["settle"] == {"start": 0.2, "end": 0, "dipsBelow": True}
