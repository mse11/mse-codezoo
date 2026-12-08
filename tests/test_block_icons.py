"""The block icons for a designer (mse_codezoo/block_icons.py): exported as SVG files, the
designer's files read back, only plain shapes kept."""

import shutil

import pytest
from click.testing import CliRunner

from mse_codezoo import block_icons as bi
from mse_codezoo.cli import main


@pytest.fixture
def icons_file(tmp_path, monkeypatch):
    """A copy of web/block-icons.js, so a test can write it."""
    copy = tmp_path / "block-icons.js"
    shutil.copy(bi.ICONS_FILE, copy)
    monkeypatch.setattr(bi, "ICONS_FILE", copy)
    return copy


def test_every_icon_has_a_unique_name_and_a_drawing_or_a_sign():
    icons = bi.load_icons()
    names = [icon["name"] for icon in icons.values()]
    assert len(names) == len(set(names)) and len(icons) > 40
    assert all(("draw" in icon) != ("text" in icon) for icon in icons.values())
    assert all(icon["about"] for icon in icons.values())


def test_an_untouched_export_reads_back_without_changes(icons_file, tmp_path):
    before = icons_file.read_bytes()
    folder = tmp_path / "out"
    count = bi.export_icons(folder)
    assert count == len(bi.load_icons())
    assert {"preview.html", "icons.json", "README.txt", "step.svg", "grab.svg"} <= {
        p.name for p in folder.iterdir()
    }
    report = bi.import_icons(folder)
    assert report.changed == [] and report.problems == [] and report.unknown == []
    assert icons_file.read_bytes() == before


def test_a_redrawn_icon_is_read_back_and_only_shapes_are_kept(icons_file, tmp_path):
    folder = tmp_path / "out"
    bi.export_icons(folder)
    # as a design tool might save it: its own attributes, a style, a script, a red stroke
    (folder / "step.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"'
        ' viewBox="0 0 24 24" inkscape:version="1.3">'
        "<script>alert(1)</script><style>.a{fill:red}</style>"
        '<g inkscape:label="Layer 1" onclick="x()">'
        '<path d="M12 21V4M5 11l7-7 7 7" stroke="#ff0000" style="opacity:.5" class="a"/>'
        '<image href="http://example.com/x.png"/>'
        "</g></svg>",
        encoding="utf-8",
    )
    report = bi.import_icons(folder)
    assert [name for name, _, _ in report.changed] == ["step"]
    drawn = next(icon for icon in bi.load_icons().values() if icon["name"] == "step")["draw"]
    assert drawn == '<g><path d="M12 21V4M5 11l7-7 7 7"/></g>'
    assert not any(
        word in drawn for word in ("script", "style", "onclick", "image", "href", "inkscape")
    )
    assert any("<script>" in note for note in report.notes) and any(
        "<image>" in note for note in report.notes
    )


def test_a_drawing_on_another_grid_is_scaled_onto_24(icons_file, tmp_path):
    folder = tmp_path / "out"
    folder.mkdir()
    (folder / "grab.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">'
        '<circle cx="24" cy="24" r="10" fill="black"/></svg>',
        encoding="utf-8",
    )
    bi.import_icons(folder)
    drawn = next(icon for icon in bi.load_icons().values() if icon["name"] == "grab")["draw"]
    assert drawn == '<g transform="scale(0.5)"><circle cx="24" cy="24" r="10" fill="#000"/></g>'


def test_unsafe_or_unknown_files_are_refused(icons_file, tmp_path):
    before = icons_file.read_bytes()
    folder = tmp_path / "out"
    folder.mkdir()
    (folder / "say.svg").write_text(
        '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaa">]>'
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h&a;"/></svg>',
        encoding="utf-8",
    )
    (folder / "print.svg").write_text(
        "<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>", encoding="utf-8"
    )
    (folder / "rocket.svg").write_text(
        "<svg xmlns='http://www.w3.org/2000/svg'><circle r='1'/></svg>", encoding="utf-8"
    )
    report = bi.import_icons(folder)
    assert report.changed == [] and report.unknown == ["rocket.svg"]
    assert any(p.startswith("say.svg") and "DOCTYPE" in p for p in report.problems)
    assert any(p.startswith("print.svg") and "no shapes" in p for p in report.problems)
    assert icons_file.read_bytes() == before


def test_cli_exports_and_imports(icons_file, tmp_path):
    folder = tmp_path / "icons"
    runner = CliRunner()
    exported = runner.invoke(main, ["icons", "export", str(folder)])
    assert exported.exit_code == 0 and "icons" in exported.output
    dry = runner.invoke(main, ["icons", "import", str(folder), "--dry-run"])
    assert dry.exit_code == 0 and "Would change 0 icon(s)" in dry.output
