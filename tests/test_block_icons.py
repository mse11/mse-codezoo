"""The block icons for a designer (mse_codezoo/block_icons.py): exported as SVG files, the
designer's files read back, only plain shapes kept."""

import json
import re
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
    assert all(re.fullmatch(r"#[0-9a-f]{6}", icon["colour"]) for icon in icons.values())


def test_the_files_are_drawn_in_the_icons_colours_and_a_new_colour_is_read_back(
    icons_file, tmp_path
):
    folder = tmp_path / "out"
    bi.export_icons(folder)
    step = next(icon for icon in bi.load_icons().values() if icon["name"] == "step")
    colour, ink, _ = bi.icon_colours(step)
    text = (folder / "step.svg").read_text(encoding="utf-8")
    assert f'stroke="{ink}"' in text and f'fill="{colour}"' in text and '"#000"' not in text
    listing = json.loads((folder / "icons.json").read_text(encoding="utf-8"))
    entry = next(e for e in listing if e["file"] == "step.svg")
    assert entry["colour"] == colour
    entry["colour"] = "#E53935"
    (folder / "icons.json").write_text(json.dumps(listing), encoding="utf-8")
    report = bi.import_icons(folder)
    # only the colour changed: the drawing, still in the old colours, reads back as it was
    assert report.changed == [("step colour", colour, "#e53935")]
    now = next(icon for icon in bi.load_icons().values() if icon["name"] == "step")
    assert now["colour"] == "#e53935" and now["draw"] == step["draw"]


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
    # its colours stay (from the class rule, the attribute and the style attribute)
    assert drawn == (
        '<g><path d="M12 21V4M5 11l7-7 7 7" fill="red" stroke="#ff0000" opacity="0.5"/></g>'
    )
    assert not any(
        word in drawn for word in ("script", "style", "onclick", "image", "href", "inkscape")
    )
    assert any("<script>" in note for note in report.notes) and any(
        "<image>" in note for note in report.notes
    )


def test_a_coloured_icon_keeps_its_flat_colours_but_not_a_gradient(icons_file, tmp_path):
    folder = tmp_path / "out"
    folder.mkdir()
    # as Illustrator saves it: class rules in a <style> block; a gradient fill
    (folder / "say.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
        "<defs><style>.cls-1{fill:#4dd0e1;stroke:#00838f;stroke-width:1.5px}"
        ".cls-2, .cls-3 { fill: #FFF }</style>"
        '<linearGradient id="g"><stop offset="0"/></linearGradient></defs>'
        '<path class="cls-1" d="M3 5h12l6 7-6 7H3z"/>'
        '<circle class="cls-2" cx="8" cy="12" r="2"/>'
        '<rect x="1" y="1" width="2" height="2" fill="url(#g)"/>'
        "</svg>",
        encoding="utf-8",
    )
    report = bi.import_icons(folder)
    drawn = next(icon for icon in bi.load_icons().values() if icon["name"] == "say")["draw"]
    assert drawn == (
        '<path d="M3 5h12l6 7-6 7H3z" fill="#4dd0e1" stroke="#00838f" stroke-width="1.5"/>'
        '<circle cx="8" cy="12" r="2" fill="#fff"/>'
        '<rect x="1" y="1" width="2" height="2"/>'
    )
    assert any("flat colour" in note for note in report.notes)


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


def test_the_preview_sheet_fits_drawings_with_the_apps_own_code(tmp_path):
    # blocks.js's fit (centred on the disc, as big as the ring allows) is copied into the sheet
    bi.export_icons(tmp_path)
    sheet = (tmp_path / "preview.html").read_text(encoding="utf-8")
    assert "function fitOf(group)" in sheet and "function enclosingCircle" in sheet
    assert "export " not in sheet.split("<script>", 1)[1]
    assert sheet.count('<g class="fit"') == 2 * sum(
        "draw" in icon for icon in bi.load_icons().values()
    )


def test_a_sign_with_a_badge_goes_out_and_comes_back(icons_file, tmp_path):
    folder = tmp_path / "out"
    bi.export_icons(folder)
    text = (folder / "list-of.svg").read_text(encoding="utf-8")
    assert ">list</text>" in text and ">[0,1..n]</text>" in text and "<circle" in text
    # the designer changes the badge's sign: it is read back as the badge
    (folder / "list-of.svg").write_text(
        text.replace(">[0,1..n]</text>", ">[i]</text>"), encoding="utf-8"
    )
    report = bi.import_icons(folder)
    assert [name for name, _, _ in report.changed] == ["list-of"] and report.problems == []
    icon = bi.load_icons()["list-of"]
    assert (icon["text"], icon["badge"]) == ("list", "[i]")
