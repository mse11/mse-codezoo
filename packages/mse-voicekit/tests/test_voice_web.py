"""The browser side (web/) without a browser: comparing sounds and finding words in Node, and
that the pages keep to themselves."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from mse_voicekit import WEB_DIR, words
from mse_voicekit.policy import POLICY


@pytest.fixture(scope="module")
def result():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    script = Path(__file__).parent / "compare.mjs"
    done = subprocess.run([node, str(script)], capture_output=True, encoding="utf-8", timeout=60)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_a_word_is_known_by_its_recordings_at_any_speed(result):
    assert result["right"] == ["a", "b", "c"]
    assert result["stranger"] == "none"  # a word nobody taught
    assert result["nobody"] == {"status": "none", "id": None}  # nothing taught yet


def test_only_the_words_that_make_sense_now_are_compared(result):
    assert [(one["status"], one["id"]) for one in result["only"]] == [
        ("match", "x"),
        ("match", "y"),
    ]
    # a word that is surely another one isn't forced onto them
    assert result["later"]["status"] == "later" and result["later"]["id"] == "a"


def test_one_bad_recording_is_told_from_words_that_sound_alike(result):
    assert result["bad"] == {"mixed": [], "doubtful": [{"id": "b", "index": 2}]}
    assert result["twins"] == [["x", "y"]]
    assert result["apart"] == []


def test_ready_made_examples_need_no_teaching(result):
    known_a, known_b, stranger = result["ready"]
    assert (known_a["status"], known_a["id"]) == ("match", "a")
    assert (known_b["status"], known_b["id"]) == ("match", "b")
    assert stranger["status"] == "none"  # a word that has no examples (its nearest means nothing)
    said_a, old_b, new_b = result["readyMixed"]
    assert (said_a["status"], said_a["id"]) == ("match", "a")
    assert old_b["id"] != "b"  # its ready-made examples gave way to the taught ones
    assert (new_b["status"], new_b["id"]) == ("match", "b")
    assert "don't fit" in result["readyWrong"]


def test_every_word_has_ready_made_examples():
    """scripts/build_voice_examples.mjs made them for every word of words.json."""
    for one in json.loads((WEB_DIR / "words.json").read_text("utf-8")):
        folder = WEB_DIR / "examples"
        made = json.loads((folder / f"{one['language']}.json").read_text("utf-8"))
        assert [c["say"] for c in one["commands"]] == list(made["words"])
        assert all(len(counts) == 5 for counts in made["words"].values())
        frames = sum(sum(counts) for counts in made["words"].values())
        size = (folder / f"{one['language']}.bin").stat().st_size
        assert size == made["size"] * 4 + frames * made["size"]


def test_silence_and_clicks_are_not_words(result):
    assert result["silence"] is None and result["click"] is None
    assert 0.5 <= result["trimmed"] <= 0.7


def test_hands_free_finds_single_words_and_leaves_talking_out(result):
    assert len(result["words"]) == 3 and all(seconds < 1.6 for seconds in result["words"])
    assert result["talking"] == 1  # the long talking is dropped, the word after it is heard


def test_something_too_long_is_told(result):
    assert len(result["tooLong"]) == 1 and 2.5 < result["tooLong"][0] < 5.5


def test_a_slow_or_soft_voice_is_heard_whole(result):
    """The grown-up's choice per player: a sentence with a pause of a second in it stays one."""
    profile = result["profile"]
    assert profile["pace"] == [2, 1, 1]
    assert profile["soft"] == [0, 1, 0]
    more, normal, less = profile["sure"]
    assert normal == [0.5, 1, 2.5]
    assert all(m > n > few for m, n, few in zip(more, normal, less, strict=True))
    usual = {"pace": "normal", "loud": "normal", "ask": "normal"}
    assert profile["read"] == [usual, usual, {**usual, "pace": "slow"}]  # the unknown is dropped
    long, short = profile["gaps"]  # the sentence model takes a long pause inside for a noise
    assert 1.15 <= long <= 1.25 and short == 1.1
    assert profile["words"] == {}  # without a choice, as it always was


def test_what_is_said_meanwhile_waits_its_turn(result):
    queue = result["queue"]
    assert queue["done"] == ["first", "b", "c", "d"]  # three wait; the oldest gave way, and is told
    assert queue["lost"] == 1 and queue["busy"] == [True, False]
    assert queue["cleared"] == ["first"]
    assert result["over"] == [True, True, False]


def test_nothing_is_loaded_from_outside():
    """Comments may name where things come from; code and pages may not go there."""
    for path in WEB_DIR.glob("*"):
        if path.suffix in (".js", ".html", ".css"):
            code = re.sub(r"^\s*(//|\*|<!--).*$", "", path.read_text("utf-8"), flags=re.M)
            assert not re.search(r"https?://", code), path.name
    page = (WEB_DIR / "index.html").read_text("utf-8")
    meta = re.search(r'Content-Security-Policy" content="([^"]+)"', page)[1]
    # the page's own policy is the server's, less what browsers only take from a server
    assert meta == POLICY.replace("; frame-ancestors 'none'", "")


def test_every_text_of_the_teach_page_is_in_slovak():
    texts = (WEB_DIR / "texts.js").read_text("utf-8")
    known = {json.loads(f'"{m}"') for m in re.findall(r'^  "((?:[^"\\]|\\.)*)":', texts, re.M)}
    page = (WEB_DIR / "index.html").read_text("utf-8")
    used = set(re.findall(r"<[^>]*\bdata-t>([^<]+)<", page))
    used |= set(re.findall(r'\bt\("((?:[^"\\]|\\.)*)"', (WEB_DIR / "teach.js").read_text("utf-8")))
    used |= {"right", "wrong", "not sure", "not understood"}  # RESULT in teach.js
    assert used - known == set()
    assert known - used == set()


def test_the_bundled_words_are_good_lists():
    lists = json.loads((WEB_DIR / "words.json").read_text("utf-8"))
    assert [one["language"] for one in lists] == ["sk", "en"]
    for one in lists:
        assert words.check(one).errors == []
    assert len({tuple(c["id"] for c in one["commands"]) for one in lists}) == 1
