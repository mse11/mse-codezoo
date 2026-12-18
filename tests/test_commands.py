"""Building with commands (web/commands.js): what is understood, and that each command does
what it says. The changes to real blocks (web/block-edit.js) need a browser."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[1]
WEB = ROOT / "mse_codezoo" / "web"


@pytest.fixture(scope="module")
def result():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    script = ROOT / "tests" / "js" / "commands.mjs"
    done = subprocess.run(
        [node, str(script)], capture_output=True, text=True, encoding="utf-8", timeout=60
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_typed_commands_are_understood_with_their_word_forms(result):
    slovak = [one["ids"] for one in result["parse"]["sk"]]
    assert slovak == [
        ["step", "3"],
        ["step", "3"],
        ["move", "2", "5"],
        ["repeat", "4"],
        ["left"],  # without accents too
        ["goto", "4"],
        ["step", "2"],  # English is understood everywhere
        ["step"],
        ["if", "not", "blocked"],
        ["say", '"Ahoj, opička!'],  # a text in quotes stays as it is
    ]
    assert result["parse"]["sk"][-3]["unknown"] == ["bum"]
    assert [one["ids"] for one in result["parse"]["en"]] == [
        ["step", "3"],
        ["left"],
        ["grab"],
        ["goto", "12"],
        ["move", "2", "5"],
        ["change", "2", "4"],
    ]


def test_no_word_means_two_commands(result):
    for words in result["words"].values():
        every = [word for forms in words.values() for word in forms]
        assert len(every) == len(set(every))
        assert set(words) == set(result["ids"])


def test_commands_build_a_program(result):
    assert result["built"] == ["step 3", "turn_left", "for_range 4", "grab"]
    assert not result["number"]["ok"]  # a number without anything it could belong to
    assert result["move"] == ["Which block? Say its number.", True, True]
    assert result["moveInside"] == [True, True]
    assert result["change"] == ["step 9", "There is no number to change there."]
    # "step ... 3" is one step for undo, "change 1 to 9" one of its own
    assert result["log"] == ["same step", "same step", "b1 after b3", "b1 into b3", "own step"]


def test_a_wrong_number_can_be_said_again(result):
    wrong, right = result["missing"]
    assert wrong == {"ok": False, "text": "There is no block 8."} and right["ok"]
    assert result["deleted"] == ["step 9", "for_range 4", "grab"]


def test_what_cannot_be_done_is_told(result):
    assert "no block" in result["level"]["text"] and not result["level"]["ok"]
    assert not result["unknown"]["ok"]
    assert result["nevermind"] == ["Never mind.", 3]  # only the question is dropped


def test_only_words_that_make_sense_are_offered(result):
    numbers = {str(n) for n in range(1, 11)}
    start, open_, fresh = (set(result["allowed"][k]) for k in ("start", "open", "fresh"))
    assert not start & numbers and "right" not in start and {"step", "run"} <= start
    assert open_ == numbers | {"undo", "stop"}
    assert numbers <= fresh
    assert result["playing"] == {"allowed": ["stop"], "step": False, "stop": True, "again": False}


def test_questions_go_into_if_and_while(result):
    asked = result["question"]
    assert not asked["early"] and not asked["else"]  # no "if" yet
    assert asked["asked"] == "Added: if ?. Which question? You can say: blocked, here, not"
    assert asked["allowed"] == ["blocked", "here", "not", "undo", "stop"]
    assert not asked["number"] and not asked["missing"]  # the question stays open after these
    assert result["questions"] == ["if not is_blocked", "jump", "while item_here", "say Hi"]
    assert asked["skipped"] == [True, "if ?"]
    assert asked["changed"] == ["if item_here", "own step"]
    assert asked["elseAfter"]
    assert asked["text"] == [False, False]


def test_the_voice_package_knows_the_same_commands(result):
    """packages/mse-voicekit's word list is CodeZoo's: a word taught there must mean something
    here."""
    lists = ROOT / "packages" / "mse-voicekit" / "mse_voicekit" / "web" / "words.json"
    for one in json.loads(lists.read_text("utf-8")):
        assert [c["id"] for c in one["commands"]] == result["ids"]


def test_every_answer_is_in_slovak():
    slovak = (WEB / "i18n.js").read_text("utf-8")
    for name in ("commands.js", "commandbar.js"):
        source = (WEB / name).read_text("utf-8")
        for text in re.findall(r'\bt\("((?:[^"\\]|\\.)+)"', source):
            assert f'  "{text}":' in slovak, text


def test_every_added_block_is_in_the_palette(result):
    palette = (WEB / "blocks.js").read_text("utf-8")
    palette = palette[palette.index("const PALETTE = {") :]
    for key in result["adds"].values():
        assert re.search(rf"^  {key}: {{", palette, re.M), key


def test_whole_sentences_stand_for_commands_in_a_row(result):
    """A heard sentence is said as its commands; only the ones that fit the program are allowed:
    lines that are there, numbers only where a block has one."""
    said = result["sentences"]
    assert said["sk"] == [
        ["change", "3", "4"],
        ["change", "3", "4"],
        ["change", "1", "10"],
        None,  # block 2 ("left") has no number
        ["move", "1", "3"],
        ["move", "1", "inside", "3"],
        ["insert", "1", "left"],
        ["insert", "2", "step", "5"],
        ["delete", "2"],
        None,  # there is no line 4
        ["step", "3"],
        ["repeat", "5"],
        ["if", "not", "blocked"],
        ["while", "blocked"],
        ["undo"],
        None,  # this level has no "else"
        ["left"],
    ]
    assert said["en"] == [
        ["change", "3", "4"],
        ["move", "1", "inside", "3"],
        ["insert", "1", "left"],
        ["delete", "2"],
        ["if", "not", "blocked"],
    ]
    assert said["count"] == said["unique"]  # no sentence means two things
    assert said["playing"] == [
        {"text": "stoj", "ids": ["stop"], "group": "run", "form": "stoj"},
        {"text": "stop", "ids": ["stop"], "group": "run", "form": "stop"},
    ]


def test_the_voice_gallery_knows_each_sentence_s_kind(result):
    """voice-gallery.js shows the sentences by kind, each form with its slots, and examples from
    the program; the kinds and forms come from the same list the voice chooses from."""
    said = result["sentences"]
    assert said["kinds"] == {
        "na riadku 3 zmeň na 4": "change",
        "presuň 1 za 3": "move",
        "spusti": "run",
        "späť": "help",
        "dnu": "place",
        "krok 3": "add",
        "na riadku 1 vlož vľavo": "insert",
    }
    assert said["form"] == "na riadku {numbered} zmeň {count} na {n}"
    for forms in said["forms"].values():
        assert {one["group"] for one in forms} == set(said["groups"])  # every kind has a form
    slovak = [one["form"] for one in said["forms"]["sk"]]
    assert "na riadku {line} vlož {add}" in slovak and "spusti" in slovak


def test_insert_puts_the_next_block_in_a_line_s_place(result):
    assert result["sentences"]["inserted"] == [
        "Before which block? Say its number.",
        "The next block goes before: turn_left",
        "before b2",
        True,
    ]
