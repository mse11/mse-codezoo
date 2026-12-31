"""The 3D things in "My zoo" (web/rewards.js): one for each finished module, the first level and
the star goals."""

import re
from pathlib import Path

from mse_codezoo.levels import level_files, load_level
from mse_codezoo.profiles import STAR_MILESTONES

SCRIPT = (Path(__file__).parents[1] / "mse_codezoo/web/rewards.js").read_text("utf-8")
THINGS = dict(re.findall(r'^  "([a-z]+:[\w.-]+)": \["(\w+)"', SCRIPT, re.MULTILINE))


def test_every_reward_has_a_thing_of_its_own():
    modules = {f"module:{load_level(path).module}" for path in level_files()}
    goals = {f"stars:{count}" for count in STAR_MILESTONES}
    assert set(THINGS) == modules | goals | {"first:solve"}
    assert len(set(THINGS.values())) == len(THINGS)


def test_every_thing_is_drawn():
    build = SCRIPT[SCRIPT.index("const BUILD = {") : SCRIPT.index("// --- which one for what")]
    drawn = set(re.findall(r"^  (\w+)\(\) \{", build, re.MULTILINE))
    assert drawn == set(THINGS.values()) | {"kite"}  # the kite is for the paper cards
