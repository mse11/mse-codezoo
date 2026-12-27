"""`codezoo voice-phrases`: what can be said for each voice command, exported and read back."""

import csv
import io
import json
import shutil

import pytest
from click.testing import CliRunner

from mse_codezoo import voice_phrases as vp
from mse_codezoo.cli import main


@pytest.fixture
def phrases(tmp_path, monkeypatch):
    """A copy of web/voice-phrases.js, so a test can write it."""
    copy = tmp_path / "voice-phrases.js"
    shutil.copy(vp.PHRASES_FILE, copy)
    monkeypatch.setattr(vp, "PHRASES_FILE", copy)
    return copy


def said(action, lang="sk"):
    return next(row[lang] for row in vp.load_phrases() if row["action"] == action)


def edited(action, command=None, aliases=None, lang="sk"):
    """The export with one row changed, as a person would in a spreadsheet."""
    rows = list(csv.DictReader(io.StringIO(vp.export_phrases("csv").lstrip("\ufeff"))))
    row = next(row for row in rows if row["action"] == action)
    if command is not None:
        row[f"{lang} command"] = command
    if aliases is not None:
        row[f"{lang} aliases"] = aliases
    out = io.StringIO()
    writer = csv.DictWriter(out, rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


def test_the_phrases_in_the_game_are_sound():
    rows = vp.load_phrases()
    assert len({row["action"] for row in rows}) == len(rows)
    for lang in vp.LANGS:
        assert vp.clashes(rows, lang) == []
        for row in rows:
            assert row[lang], row["action"]
            for phrase in row[lang]:
                assert vp.phrase_problem(row["action"], phrase) is None, (row["action"], phrase)


@pytest.mark.parametrize("fmt", vp.FORMATS)
def test_an_export_read_back_changes_nothing(phrases, fmt):
    before = phrases.read_bytes()
    report = vp.import_phrases(vp.export_phrases(fmt), fmt)
    assert (report.changed, report.problems, report.unknown) == ([], [], [])
    vp._save(vp.load_phrases(), phrases)
    assert phrases.read_bytes().replace(b"\r\n", b"\n") == before.replace(b"\r\n", b"\n")


def test_every_action_has_its_command_and_aliases(phrases):
    data = {row["action"]: row for row in json.loads(vp.export_phrases("json"))}
    assert len(data) == len(vp.load_phrases())
    assert data["say {add}"]["sk"] == {
        "command": "{add}",
        "aliases": ["pridaj {add}", "pridaj blok {add}", "vlož {add}", "vlož blok {add}"],
    }


def test_the_cli_writes_and_reads_the_file(phrases, tmp_path):
    run = CliRunner().invoke
    file = tmp_path / "phrases.csv"
    done = run(main, ["voice-phrases", "export", str(file)])
    assert done.exit_code == 0 and "say {add}" in file.read_text("utf-8")
    file.write_text(edited("word undo", aliases="naspäť | Vráť  to"), encoding="utf-8")
    dry = run(main, ["voice-phrases", "import", str(file), "--dry-run"])
    assert "Would change 1" in dry.output and said("word undo") == ["späť", "vráť zmenu"]
    done = run(main, ["voice-phrases", "import", str(file)])
    assert done.exit_code == 0, done.output
    assert said("word undo") == ["späť", "naspäť", "vráť to"]
    # one language alone leaves the other
    run(main, ["voice-phrases", "export", str(file), "--lang", "en"])
    assert "späť" not in file.read_text("utf-8")
    assert run(main, ["voice-phrases", "import", str(file)]).exit_code == 0
    assert said("word undo") == ["späť", "naspäť", "vráť to"]


def test_a_spreadsheet_with_semicolons_is_read(phrases):
    rows = list(csv.reader(io.StringIO(edited("word run", aliases="štart"))))
    out = io.StringIO()
    csv.writer(out, delimiter=";").writerows(rows)
    assert vp.import_phrases(out.getvalue(), "csv").written
    assert said("word run") == ["spusti", "štart"]


@pytest.mark.parametrize(
    ("action", "command", "aliases", "why"),
    [
        ("word undo", "", "", "no command"),
        ("say delete {line}", "vymaž", "", "lacks {line}"),
        ("word undo", "späť {n}", "", "can't have {n}"),
        ("word undo", "späť!", "", "only letters"),
        ("word undo", None, "spusti", "would also mean"),
        ("say {add}", None, "riadok {add} | krokuj", "lacks {add}"),
        ("word left", None, "krok", "would also mean"),
        ("number 3", None, "dva", "would also mean"),
    ],
)
def test_what_cannot_be_said_is_refused(phrases, action, command, aliases, why):
    before = said(action)
    report = vp.import_phrases(edited(action, command, aliases), "csv")
    assert any(why in problem for problem in report.problems), report.problems
    assert said(action) == before and not report.written


def test_two_commands_can_swap_their_words(phrases):
    data = json.loads(vp.export_phrases("json", ("sk",)))
    rows = {row["action"]: row for row in data}
    left, right = rows["word left"], rows["word right"]
    left["sk"], right["sk"] = right["sk"], left["sk"]
    report = vp.import_phrases(json.dumps(data), "json")
    assert len(report.changed) == 2 and not report.problems


def test_an_unknown_action_and_a_wrong_file_are_told(phrases, tmp_path):
    text = json.dumps([{"action": "word fry", "sk": {"command": "smaž"}}])
    assert vp.import_phrases(text, "json").unknown == ["word fry"]
    file = tmp_path / "other.csv"
    file.write_text("a,b\n1,2\n", encoding="utf-8")
    done = CliRunner().invoke(main, ["voice-phrases", "import", str(file)])
    assert done.exit_code == 1 and "can't be read" in done.output
    assert "Traceback" not in done.output
