"""Realistic animals (web/models-real.js, web/gait.js): each has a skeleton and walks on its
legs. tests/js/rig.mjs builds every animal headless with three.js and walks it one square;
this checks the bones, the feet on the ground and that nothing hops or scales."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from mse_codezoo.levels import animal_names

SCRIPT = Path(__file__).parent / "js" / "rig.mjs"
SPINE = {"pelvis", "spine", "chest", "neck", "head", "jaw", "eye_left", "eye_right"}
LEGS = {f"{part}_{leg}" for leg in ("fl", "fr", "bl", "br") for part in ("foot",)} | {
    f"leg_{leg}_{part}" for leg in ("fl", "fr", "bl", "br") for part in ("upper", "lower")
}


@pytest.fixture(scope="module")
def rigs():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    result = subprocess.run([node, str(SCRIPT)], capture_output=True, text=True, timeout=120)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_every_animal_has_a_rig(rigs):
    assert set(animal_names()) <= set(rigs)
    kinds = {name: rig["type"] for name, rig in rigs.items()}
    others = {
        "biped": {"penguin", "owl", "parrot", "chick", "flamingo"},
        "flyer": {"bee", "butterfly", "ladybug"},
        "crawler": {"octopus", "crab"},
        "swimmer": {"whale", "dolphin", "snail"},
    }
    for kind, names in others.items():
        assert {name for name, k in kinds.items() if k == kind} == names, kind
    assert {name for name, k in kinds.items() if k == "quadruped"} == set(rigs) - set().union(
        *others.values()
    )


@pytest.mark.parametrize("name", ["lion", "elephant", "giraffe", "zebra", "hippo", "fox"])
def test_four_legged_animals_have_spine_legs_ears_and_tail(rigs, name):
    bones = set(rigs[name]["bones"])
    assert SPINE <= bones and LEGS <= bones
    assert {"ear_left", "ear_right"} <= bones and "tail_base" in bones


def test_the_penguin_has_legs_and_flippers(rigs):
    bones = set(rigs["penguin"]["bones"])
    for side in ("l", "r"):
        assert {f"leg_{side}_upper", f"leg_{side}_lower", f"foot_{side}"} <= bones
        assert {f"wing_{side}_upper", f"wing_{side}_lower"} <= bones


STANDING = ["lion", "elephant", "giraffe", "zebra", "hippo", "fox", "penguin", "beaver"]


@pytest.mark.parametrize("name", STANDING)
def test_standing_feet_are_on_the_ground(rigs, name):
    assert all(abs(height) < 0.01 for height in rigs[name]["restFeet"])


def test_walking_keeps_the_feet_on_the_ground_and_the_root_still(rigs):
    for name, rig in rigs.items():
        if "walk" not in rig:
            continue
        walk = rig["walk"]
        assert walk["lowest"] > -0.015, name  # no foot sinks into the ground
        assert walk["lift"] > 0.002, name  # the feet do lift
        assert walk["swing"][0] < -0.15 and walk["swing"][1] > 0.15, name  # the legs swing
        assert rig["rootY"] == 0, name  # the body walks, the root does not bob
        assert walk["slidePerStep"] < 0.03, name  # a standing foot stays (nearly) put


def test_slow_gaits_plant_their_feet(rigs):
    for name in ("elephant", "gorilla", "giraffe"):
        assert rigs[name]["walk"]["slidePerStep"] < 0.002, name


def test_gaits_by_archetype(rigs):
    assert rigs["elephant"]["gait"] == "walk" and rigs["giraffe"]["gait"] == "pace"
    assert rigs["zebra"]["gait"] == "trot" and rigs["penguin"]["gait"] == "waddle"
    # long legs take fewer, longer steps over a square than short ones
    assert rigs["giraffe"]["cyclesPerSquare"] < rigs["hippo"]["cyclesPerSquare"]


def test_nothing_scales(rigs):
    for name, rig in rigs.items():
        assert rig["scaledJoints"] == [], name
        assert rig["rootScale"] == [1, 1, 1], name
