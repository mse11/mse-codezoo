"""Settings: Export: the AnimationExporter (web/anim-export.js) records the 3D animal's
motion as a JSON clip. tests/js/anim_export.mjs drives the real module headless in Node
with a three.js model and fake frames; this checks what it recorded."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).parent / "js" / "anim_export.mjs"


@pytest.fixture(scope="module")
def recorded():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    result = subprocess.run([node, str(SCRIPT)], capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_the_clip_has_its_metadata(recorded):
    meta = recorded["walk"]["meta"]
    assert meta["format"] == "codezoo-animation" and meta["version"] == 1
    assert meta["fps"] == 30 and meta["clipName"] == "walk test"
    lion = {"characterId": "lion", "name": "lion", "model": "realistic", "style": "realistic"}
    assert meta["character"] == lion
    assert meta["level"]["id"] == "m01-l01"


def test_frames_come_at_the_chosen_rate(recorded):
    walk = recorded["walk"]
    assert 29 <= walk["frameCount"] <= 31  # one second at 30 a second, from ~60 drawn frames
    times = walk["times"]
    assert times[0] == 0 and times == sorted(set(times))


def test_a_frame_has_root_bones_and_state(recorded):
    frame = recorded["walk"]["middle"]
    assert frame["root"]["position"][0] == pytest.approx(frame["time"] * 2, abs=0.01)
    assert frame["root"]["rotation"]["order"] == "YXZ" and "quaternion" not in frame["root"]
    assert set(frame["bones"]) == {"head", "body", "tail", "eye_left", "eye_right"}
    state = frame["state"]
    assert state["velocity"] == [2, 0, 0] and state["speed"] == 2 and state["grounded"] is True
    assert state["square"] == [0, 0] and state["facing"] == "east" and state["action"] == "move"


def test_bones_know_their_parents_and_events_their_time(recorded):
    bones = {b["name"]: b for b in recorded["walk"]["bones"]}
    assert bones["eye_left"]["parent"] == "head" and bones["head"]["parent"] == "root"
    move = {"time": 0.192, "type": "move", "from": [0, 0], "to": [1, 0]}
    assert recorded["walk"]["events"] == [move]


def test_a_part_that_goes_missing_is_left_out(recorded):
    assert recorded["walk"]["lastBones"] == ["head", "body", "tail", "eye_left"]


def test_quaternions_and_a_new_model_halfway(recorded):
    swap = recorded["swap"]
    assert swap["rotationFormat"] == "quaternion"
    assert swap["keys"] == ["position", "quaternion", "scale"]
    assert swap["headKeys"] == ["position", "quaternion", "scale"]  # found again on the new model
    assert 29 <= swap["frameCount"] <= 32  # half a second at 60 a second


def test_a_clip_stops_at_the_longest_length(recorded):
    limit = recorded["limit"]
    assert limit["recording"] is False and limit["stoppedAtLimit"] is True
    assert limit["duration"] == pytest.approx(1.0, abs=0.05)
