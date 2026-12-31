"""The ScreenRecorder (web/recorder.js) makes a video of the page. recorder.mjs drives the real
module in Node with a pretend browser recorder and clock; this checks what happened."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from mse_mediakit import WEB_DIR

SCRIPT = Path(__file__).parent / "recorder.mjs"


@pytest.fixture(scope="module")
def result():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    run = subprocess.run([node, str(SCRIPT)], capture_output=True, encoding="utf-8", timeout=60)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def test_only_a_safe_address_can_record(result):
    assert result["can"] == {"safe": True, "plainHttp": False}


def test_pauses_are_left_out_of_the_time(result):
    pause = result["pause"]
    assert pause["statuses"] == ["asking", "preparing", "recording", "paused", "recording", "ready"]
    assert pause["seconds"] == 5 and pause["hasSound"] is True
    # only the real recording is in it, not what the encoder was warmed up with
    assert pause["size"] == 4 and pause["released"] is True and pause["unsaved"] is True
    assert re.fullmatch(r"zoo-\d{4}(-\d\d){5}\.webm", pause["name"])


def test_a_video_is_unsaved_until_it_is_written(result):
    assert result["saves"]["saves"] == [["cancelled", True], ["failed", True], ["saved", False]]
    assert result["saves"]["written"] == 4


def test_saying_no_keeps_the_last_video(result):
    assert result["refused"] == {"answer": False, "status": "ready", "kept": True}
    assert result["discarded"] == {"status": "idle", "video": None}


def test_the_browsers_stop_sharing_keeps_the_video(result):
    assert result["stopSharing"] == {"status": "ready", "hasSound": False, "size": 4}


def test_a_recording_stops_at_the_longest_length(result):
    assert result["limit"] == {"before": "recording", "after": "ready", "stoppedAtLimit": True}


def test_the_microphone_is_recorded_only_when_asked_for(result):
    voice = result["voice"]
    assert voice["unasked"] is True
    assert voice["during"] == {"hasVoice": True, "mixed": 2, "last": "mix"}
    assert voice["released"] is True
    # somebody else plays: it goes off, the recording goes on
    off = {"off": True, "status": "recording", "inside": True, "on": False}
    assert voice["switched"] == off
    assert voice["without"] == [True, False, True]  # no microphone: the page all the same


def test_the_clock(result):
    assert result["clock"] == ["0:00", "1:15", "15:00"]


def test_every_word_is_in_both_languages():
    for name in ("menu.js", "codezoo.js"):
        script = (WEB_DIR / name).read_text("utf-8")
        texts = script[script.index("const TEXTS = {") : script.index("\n};")]
        assert len(re.findall(r"\ben:", texts)) == len(re.findall(r"\bsk:", texts)) > 0


def test_only_the_codezoo_part_knows_codezoo():
    for path in WEB_DIR.iterdir():
        if path.name != "codezoo.js":
            assert "codezoo" not in path.read_text("utf-8").lower(), path.name


def test_the_plugin_is_for_both_pages():
    pytest.importorskip("pluggy")
    from mse_mediakit.codezoo_plugin import register_web

    calls = []
    register_web(lambda *args, **options: calls.append((args, options)))
    assert calls == [(("screen-recording", {"": WEB_DIR}), {"module": "codezoo.js", "games": True})]
