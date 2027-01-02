"""A level's helper files: a run says where it is inside them (file and line), and the page
shows them by name in the titles of Blocks and Python (web/filetabs.js)."""

import re
from pathlib import Path

from click.testing import CliRunner

from mse_codezoo.cli import main
from mse_codezoo.game import level_to_json, run_level, run_to_json
from mse_codezoo.levels import find_level

WEB = Path(__file__).parents[1] / "mse_codezoo" / "web"
LEVEL = "m07-l06"  # brings tricks.py: turn_around (lines 1-3), hop (lines 6-8)


def run(source: str, **options) -> dict:
    return run_to_json(run_level(find_level(LEVEL), source, **options))


def place(step: dict) -> tuple:
    return step.get("file"), step.get("file_line"), step["line"]


def test_steps_in_a_helper_file_have_its_name_and_line():
    places = [place(step) for step in run("from tricks import hop\nhop(1)\n")["steps"]]
    assert places == [
        ("tricks", 1, None),  # the import reads the file: its two functions
        ("tricks", 6, None),
        (None, None, 1),
        ("tricks", 6, None),  # the call goes in
        ("tricks", 7, None),
        ("tricks", 8, None),
        (None, None, 2),
    ]


def test_a_program_without_helper_files_is_told_as_before():
    steps = run("grab()\n")["steps"]
    assert steps and all("file" not in step and step["line"] for step in steps)


def test_an_error_in_a_helper_file_says_where():
    error = run('from tricks import hop\nhop("x")\n')["error"]
    assert place(error) == ("tricks", 7, None)
    assert [place(frame) for frame in error["traceback"]] == [
        (None, None, 2),
        ("tricks", 7, None),
    ]


def test_the_learners_own_file_has_places_too():
    steps = run("from mine import go\ngo()\n", modules={"mine": "def go():\n    grab()\n"})["steps"]
    assert ("mine", 2, None) in [place(step) for step in steps]


def test_another_animals_file_has_the_lines_the_page_shows():
    shown = level_to_json(find_level(LEVEL), animal="penguin")["files"]["tricks"].splitlines()
    steps = run("from tricks import hop\nhop(1)\n", animal="penguin")["steps"]
    lines = [shown[step["file_line"] - 1].strip() for step in steps if step.get("file")]
    assert lines[-2:] == ["step(n)", "catch()"]  # the penguin's own word for grab


def test_cli_names_the_helper_file(tmp_path):
    program = tmp_path / "p.py"
    program.write_text('from tricks import hop\nhop("x")\n', encoding="utf-8")
    for command in ("run", "check"):
        output = CliRunner().invoke(main, [command, LEVEL, str(program)]).output
        assert "tricks.py, line 7: " in output
        assert "line None" not in output


def test_both_titles_have_the_names_of_the_files():
    page = (WEB / "index.html").read_text(encoding="utf-8")
    for name in ("blocks", "code"):
        title = page.split(f'class="pane {name}-pane"')[1].split('class="halves"')[0]
        assert 'class="file-picks" hidden' in title
        assert re.findall(r'data-undo="(-?1)"', title) == ["-1", "1"]  # for this pane alone


def test_undo_and_redo_stand_between_the_panes():
    page = (WEB / "index.html").read_text(encoding="utf-8")
    tools = page.split('id="pair-tools"')[1].split('id="split-panes"')[0]
    assert re.findall(r'data-undo="(-?1)"', tools) == ["-1", "1"]


def test_both_panes_can_show_two_files():
    page = (WEB / "index.html").read_text(encoding="utf-8")
    for name in ("blocks", "code"):
        pane = page.split(f'class="pane {name}-pane"')[1].split("</section>")[0]
        assert pane.count('class="half"') == 2 and 'class="half" hidden' in pane


def test_split_and_editing_have_a_menu_like_debugging():
    page = (WEB / "index.html").read_text(encoding="utf-8")
    tools = page.split('id="pair-tools"')[1].split('id="split-panes"')[0]
    for kind in ("split", "edit"):
        button = tools.split(f'id="{kind}-menu"')[1].split("</button>")[0]
        assert re.findall(r'data-part="(\w+)"', button) == ["all", "blocks", "code"]
        switches = re.findall(
            rf'role="switch"[^>]*data-pair="{kind}" data-pair-part="(\w+)"', tools
        )
        assert switches == ["blocks", "code"]
        for part in ("blocks", "code"):  # and a button in each title, for one pane alone
            assert f'id="{kind}-{part}" class="pane-switch pane-pair"' in page


def test_a_helper_file_is_only_read():
    script = (WEB / "filetabs.js").read_text(encoding="utf-8")
    assert "readOnly: true" in script and "textarea.readOnly = true" in script


def test_the_pencil_offers_a_copy_of_a_locked_file():
    app = (WEB / "app.js").read_text(encoding="utf-8")
    assert "files.offerCopy(" in app
    assert "#edit-code" not in (WEB / "style.css").read_text(encoding="utf-8")  # never hidden
