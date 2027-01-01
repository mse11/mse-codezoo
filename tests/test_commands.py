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


def test_a_change_taken_back_is_done_again(result):
    """ "vráť naspäť" after "späť", also the ↪️ button."""
    nothing, undone, before, again, after, more = result["redo"]
    assert (nothing, undone, again) == ("There is nothing to redo.", "Undone.", "Done again.")
    assert before == ["step 3"] and after == ["step 3", "turn_left"] and not more
    assert 'id="redo-blocks"' in (WEB / "index.html").read_text("utf-8")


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
        ["step"],  # "pridaj" as children say it
        ["repeat", "4"],
    ]
    assert said["en"] == [
        ["change", "3", "4"],
        ["move", "1", "inside", "3"],
        ["insert", "1", "left"],
        ["delete", "2"],
        ["if", "not", "blocked"],
    ]
    assert said["count"] == said["unique"]  # no sentence means two things
    # "krok" is one step anyway: the same meaning, so a voice doesn't ask which of the two
    assert said["oneStep"] == [
        ["step"],
        ["step"],
        ["step"],
        ["insert", "2", "step"],
        ["repeat", "1"],
        ["change", "1", "1"],
    ]
    # while the animal walks: stop, back to the start, and its speed
    assert [(one["text"], one["ids"]) for one in said["playing"]] == [
        ("stoj", ["stop"]),
        ("stop", ["stop"]),
        ("znova", ["reset"]),
        ("od začiatku", ["reset"]),
        ("rýchlejšie", ["faster"]),
        ("pomalšie", ["slower"]),
    ]


def test_the_voice_gallery_knows_each_sentence_s_kind(result):
    """voice-gallery.js shows the sentences by kind, each form with its slots, and examples from
    the program; the kinds and forms come from the same list the voice chooses from."""
    said = result["sentences"]
    assert said["kinds"] == {
        "na riadku 3 zmeň na 4": "whole",
        "presuň 1 za 3": "whole",
        "spusti": "run",
        "späť": "help",
        "dnu": "place",
        "krok 3": "add",
        "na riadku 1 vlož vľavo": "whole",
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


def test_adding_a_block_has_aliases(result):
    """ "pridaj krok", "pridaj blok krok", "vlož krok" and "vlož blok krok" are "krok"; the gallery
    draws forms that mean the same in one row (the same `same`)."""
    aliases = result["sentences"]["aliases"]
    assert aliases["sk"] == [["step"]] * 5 + [["step", "3"]] * 5
    assert aliases["en"] == [["step"]] * 5 + [["step", "3"]] * 5
    forms = result["sentences"]["forms"]["sk"]
    same = next(one["same"] for one in forms if one["form"] == "{add}")
    assert [one["form"] for one in forms if one.get("same") == same] == [
        "{add}",
        "pridaj {add}",
        "pridaj blok {add}",
        "vlož {add}",
        "vlož blok {add}",
    ]


def test_line_first_picks_a_block_then_short_sentences_act_on_it(result):
    """ "riadok 2" picks that block (it lights up, the next block goes after it); then "vymaž",
    "zmeň na 4", "presuň za 3" are about it, and "zruš" lets it go. Adding, deleting
    or inserting lets it go too; a new sentence doesn't."""
    picked = result["selection"]
    # nothing picked: they are about the current line ("opakuj 3"); only "zruš" needs a pick
    assert picked["before"] == [True, True, False]
    assert picked["picked"][:2] == [["select", "2"], "select"]
    assert picked["line"] == [2, 2]
    assert picked["log"] == ["after b2", "pick b2"]
    assert picked["short"] == [
        ["dropPicked"],
        None,  # "vľavo" has no number to change
        ["movePicked", "3"],
        ["movePicked", "inside", "3"],
        ["step"],  # "vlož krok" is "pridaj krok": after the picked line
        ["unselect"],
    ]
    assert picked["unique"]
    assert picked["changed"][1:] == [[["numberPicked", "4"], "select", "step 4"], [1, 1], "step 4"]
    assert picked["moved"] == [["movePicked", "3"], [1, 1]]
    assert picked["cancelled"] == [
        [["unselect"], "select", "Nothing is picked now."],
        None,
        "pick null",
    ]
    assert picked["deleted"][1:] == ["Deleted: for_range 3", None, ["step 4", "turn_left"]]
    assert picked["added"][1:] == [["step"], None, ["after b1", "pick b1", "pick null"]]
    assert picked["kept"] == [2, 2]
    assert picked["forgotten"] is None
    assert picked["english"] == [
        ["dropPicked"],
        ["numberPicked", "4"],
        ["left"],
        ["unselect"],
    ]


def test_with_nothing_picked_the_current_line_is_meant(result):
    """Like a cursor's line: the block added last. "krok 4", then "zmeň na 5" or "vymaž" is about
    it; then the one before it is current. "presuň za riadky 1 až 2" moves it after the row."""
    current = result["current"]
    assert current["line"] == [4, None]  # the current line, nothing picked
    assert current["offered"] == [True, True, False, True]
    assert current["changed"] == [[["numberPicked", "5"], "step 5"], "step 5"]
    assert current["deleted"] == ["Deleted: step 5", ["step 2", "turn_left", "for_range 3"], 3]
    assert current["rows"] == [["movePicked", "rows", "1", "2"], "b3-b3 after b2"]
    # "presuň do riadky 1 až 2": in place of those lines, which are gone
    assert current["replaced"] == [
        [["movePicked", "inside", "rows", "1", "2"], "In place of lines 1 to 2: for_range 3"],
        ["for_range 3"],
    ]
    # "vlož pred krok" goes before the picked line, "vlož za krok" after it
    assert current["before"] == ["insert", "1", "step"]
    assert current["after"][0] == ["goto", "1", "step"]


def test_several_lines_and_the_rest_of_the_language(result):
    """ "riadky 2 až 4" (or "riadok 1", "až 2") picks blocks one under the other; then they can be
    deleted, moved, copied (the copy is picked) or wrapped in a loop or an "if". One block can
    also become another ("zmeň na vpravo", its number stays), get another question, or its text
    typed."""
    lines = result["lines"]
    assert lines["range"][:2] == [["selectRange", "2", "4"], "lines"]
    assert lines["picked"] == [[2, 4], ["after b4", "pick b2-b4"]]
    # said aloud: only the line, not the list of what can be done with it
    assert lines["spoken"].startswith("Line 2: ") and "Say what" not in lines["spoken"]
    # several lines: delete, move, wrap, copy, cancel; no number, no other block, no "až"
    assert lines["short"] == [True, True, True, True, True, False, False, False]
    wrapped = "for_range 3 [turn_left, turn_right, step]"
    assert lines["wrapped"] == [
        [["wrapPicked", "repeat", "3"], "lines", wrapped],
        [2, 2],  # the loop is picked
        ["step 2", wrapped],
    ]
    assert lines["loopNumber"][1] == "for_range 5 [turn_left, turn_right, step]"
    assert lines["extend"][1:] == [["extendPicked", "2"], [1, 2]]
    assert lines["copied"][:2] == ["Copied: Lines 1 to 2", [3, 4]]
    assert len(lines["copied"][2]) == 4
    assert lines["moved"] == ["Moved: Lines 3 to 4", "b6-b7 after b1"]
    assert lines["dropped"][:2] == ["Deleted: Lines 3 to 4", None]
    assert lines["swapped"][1:] == ["Changed to: turn_right", [1, 1], "turn_right"]
    assert lines["noNumber"] is False  # "vpravo" has no number
    assert lines["question"][1:] == [[True, True, False], "if not item_here"]
    assert lines["text"][1:] == ["Type the text, then press Enter.", "type b10"]
    assert lines["wrapIf"][1] == "if item_here [turn_right]"
    assert lines["english"] == [True, True, True]


def test_the_language_map_has_the_current_line_one_line_and_several(result):
    """The voice gallery's Bloky cards: what is picked, then the block commands; a move's two
    targets (one line or a row of them) are one command, said either way."""
    rows = result["map"]
    assert [(row["pick"], row["group"]) for row in rows] == [
        (None, "current"),
        ("riadok {pick}", "select"),
        ("riadky {pick} až {to}", "lines"),
    ]
    assert rows[0]["actions"] == rows[1]["actions"]  # the same block commands
    assert "zruš" not in rows[1]["actions"] and "zruš" in rows[2]["actions"]
    assert ["presuň za {to}", "presuň za riadky {pick} až {to}"] in rows[2]["actions"]
    assert "obal do {loop} {n}" in rows[2]["actions"] and "obal do {test} {q}" in rows[2]["actions"]


def test_each_sentence_says_what_a_wrong_guess_would_cost(result):
    """A voice asks before a "high" sentence unless it is very sure (deleting, moving, wrapping,
    picking several lines, leaving the level) and does a "low" one even when less sure."""
    assert result["risk"] == {
        "dropPicked": "high",
        "delete 2": "high",
        "selectRange 2 5": "high",
        "movePicked 3": "high",
        "wrapPicked repeat 3": "high",
        "nextLevel": "high",
        "step 3": "normal",
        "select 2": "normal",
        "insert 1 left": "normal",
        "undo": "low",
        "unselect": "low",
        "stop": "low",
        "mode menu": "low",
    }


def test_a_break_from_listening_starts_and_ends_by_voice(result):
    """Only with a plugin that can take one; in every mode, and while the animal walks."""
    breaks = result["breaks"]
    assert breaks["without"] == [[], False]
    assert breaks["awake"] == ["oddýchni si", "daj si pauzu"]
    text, resting, offered = breaks["rest"]
    assert "“wake”" in text and resting and offered == ["počúvaj", "počúvaj ma"]
    assert breaks["playing"] == [["počúvaj", "počúvaj ma"], True, False]
    assert breaks["modes"] == ["code", "menu"] and breaks["risk"] == "high"


def test_sentences_press_the_page_s_buttons(result):
    """Running, its speed, the next level and the panes, by sentence: only what makes sense now
    is offered (a level that is there, a pane to show only when it is hidden)."""
    page = result["page"]
    running = ["spusti", "stoj", "stop", "krokuj", "znova", "od začiatku", "rýchlejšie", "pomalšie"]
    assert page["offered"] == [*running, "ďalší level", "skry python", "ukáž konzolu"]
    assert page["answers"] == [
        "One step.",
        "Back to the start.",
        "Faster.",
        "That is the fastest.",  # the slider's end
        "Level: Za roh",
        "There is no level there.",
        "Shown: Console",
        "Hidden: Python",
    ]
    after = page["after"]
    assert after["speed"] == 5 and after["log"] == ["step", "reset"]
    assert after["shown"] == {"code": False, "console": True}
    assert after["offered"][-2:] == ["ukáž python", "skry konzolu"]
    # while the animal walks only stop, "znova" (it stops and goes back, like the button) and
    # the speed count
    playing = page["playing"]
    assert playing["offered"] == ["stoj", "stop", "znova", "od začiatku", "rýchlejšie", "pomalšie"]
    assert playing["slower"] and playing["reset"] and playing["speed"] == 4
    assert playing["log"] == "stop, reset" and not playing["still"]


def test_numbers_on_the_buttons(result):
    """numbers.js: "ukáž čísla", then a number presses its button; while they are shown only
    numbers, hiding them and closing an open menu are offered (the fewer the surer)."""
    numbers = result["page"]["numbers"]
    assert numbers["before"] == ["ukáž čísla"]
    assert numbers["show"] == "Say the number of a button."
    offered = dict(numbers["offered"])
    assert offered["skry čísla"] == "hideNumbers"
    assert offered["dva"] == offered["stlač 2"] == offered["klikni dve"] == "press 2"
    scrolls = {"scrollUp", "scrollDown", "scrollLeft", "scrollRight"}
    assert set(offered.values()) == {"hideNumbers", "press 1", "press 2", "press 3", *scrolls}
    assert offered["číslo dva"] == "press 2"
    assert numbers["pressed"] == [
        "Which number?",
        "Pressed: Zvuky a hlasy",
        "Which number?",
        "There is no number 7.",
    ]
    assert numbers["menuOpen"] == ["close", "close", "close"] and numbers["close"] == "Closed."
    assert numbers["hide"] == ["The numbers are gone.", False, False]


def test_the_menu_mode_has_small_numbers_by_itself(result):
    """A menu is opened by its number, with no "ukáž čísla" first; what else can be said in the
    menu mode stays."""
    small = result["page"]["small"]
    assert small["code"] is False and small["none"] == "There are no numbers to press."
    assert small["offered"] == [True, True, True, True, True, True, False]
    assert small["pressed"] == ["Which number?", "Pressed: Zvuky a hlasy"]


def test_a_level_is_picked_from_a_numbered_list(result):
    said, answer, busy = result["page"]["chooseLevel"]
    assert said == ["vyber level"] and answer == "Say the number of a level." and busy is False
    # a chapter at a time; a level that is also in "Today" is there once
    assert result["chapters"] == [
        ["m01", ["m01-l02", "m01-l01"]],
        ["m02", ["m02-l04b"]],
        ["cub-loops", ["cub-loops-l01"]],
    ]


def test_the_view_is_moved_by_voice(result):
    down, left, up, scrolled, offered = result["page"]["scroll"]
    assert down == "Moved the view." and left
    assert up == {"ok": False, "text": "There is nothing more that way."}
    assert scrolled == [[0, 1], [-1, 0], [0, -1]]
    assert offered == ["posuň hore", "posuň dole", "posuň naľavo", "posuň napravo"]


def test_a_text_is_said_after_change_the_text(result):
    """With a plugin that writes said texts; without one the text is typed."""
    before, asked, waits, wrote, program, after, left, command, last = result["writing"]
    assert (before, waits, after, left, command) == (False, True, False, False, False)
    assert "zruš písanie" in asked
    assert wrote == "say Ako sa máš?" and program == [wrote]
    assert last == ["say Ako sa máš?", "step 1"]
    assert result["typing"] == ["Type the text, then press Enter.", False]


def test_numbers_are_said_as_words_up_to_sixty(result):
    said = result["page"]["said"]
    assert said["sk21"][:2] == ["dvadsaťjeden", "dvadsaťjedna"] and "dvadsať jeden" in said["sk21"]
    assert said["sk21"][-1] == "21"
    assert said["sk40"] == ["štyridsať", "40"]
    assert said["en35"] == ["thirty five", "35"]
    assert said["sk2"] == ["dva", "dve", "2"]


def test_two_voice_modes_the_program_and_the_menu(result):
    """Like Vim's modes: building and running the program in one, the top bar's menus in the
    other; stop, undo, numbers and the modes' names in both."""
    modes = result["page"]["modes"]
    assert modes["start"] == "code"
    assert {"add", "run", "around"} <= set(modes["codeGroups"])
    assert "menus" not in modes["codeGroups"]
    assert modes["switch"] == [True, "Mode: Menu", "menu", ["menu"]]
    assert "menus" in modes["menuGroups"]
    assert not {"add", "select", "lines", "run", "around"} & (
        set(modes["menuGroups"]) - {"run"}  # "stoj" is everywhere
    )
    assert modes["all"]  # every mode's sentences, for a sentence of another mode said clearly
    every = ["code", "menu"]
    assert modes["of"] == {
        "step": ["code"],
        "run": ["code"],
        "stop": every,
        "nextLevel": ["code"],
        "openMenu sounds": ["menu"],
        "mode menu": every,
        "press 3": every,
        "blocks": ["code"],
    }
    # one name each, the one shown; not "kód", it sounds like "krok"
    assert modes["names"] == [
        ["mode program", "mode code"],
        ["mode menu", "mode menu"],
    ]


def test_a_hint_by_voice_in_every_mode(result):
    """ "prehraj nápovedu" shows and reads the level's next hint, the last one again at the end;
    it works in every voice mode (here the menu)."""
    hint = result["page"]["hint"]
    assert hint["offered"] == ["prehraj nápovedu", "prehraj radu", "nápoveda", "poraď mi"]
    assert hint["answers"] == ["Hint: Choď dvakrát.", "Hint: Potom chyť.", "Hint: Potom chyť."]


def test_the_task_read_aloud_by_voice_in_every_mode(result):
    goal = result["page"]["goal"]
    assert goal["offered"] == ["prehraj zadanie", "prečítaj zadanie", "čo mám robiť"]
    assert goal["answer"] == "Task: Zober banán."
