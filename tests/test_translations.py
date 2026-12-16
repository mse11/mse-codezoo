"""Exporting every text for a translator, and reading the review back."""

import csv
import io
import json
import shutil

import pytest
from click.testing import CliRunner

from mse_codezoo import translations as tr
from mse_codezoo.cli import main


@pytest.fixture
def package(tmp_path, monkeypatch):
    """A copy of every file with texts, so a test can write its translations."""
    root = tmp_path / "mse_codezoo"
    shutil.copytree(tr.PACKAGE / "locale", root / "locale")
    (root / "web").mkdir(parents=True)
    shutil.copy(tr.WEB_I18N, root / "web" / "i18n.js")
    for part in ("levels", "animals", "games"):
        shutil.copytree(tr.CONTENT / part, root / "content" / part)
    for name in ("checks.json", "concepts.json"):
        shutil.copy(tr.CONTENT / name, root / "content" / name)
    monkeypatch.setattr(tr, "PACKAGE", root)
    monkeypatch.setattr(tr, "CONTENT", root / "content")
    monkeypatch.setattr(tr, "WEB_I18N", root / "web" / "i18n.js")
    return root


def snapshot(root):
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()}


def test_every_area_is_collected_with_unique_ids():
    units = tr.collect("sk")
    assert {u.area for u in units} == set(tr.AREAS)
    assert len({u.id for u in units}) == len(units)
    assert all(u.source.strip() for u in units)
    by_id = {u.id: u for u in units}
    assert by_id["concept/call"].target == "príkazy"
    assert by_id["animal/crab/items/B/few"].target == "mušle"
    assert by_id["level/m01-l01/hints/0"].context.startswith('Level m01-l01 "One {B}"')


@pytest.mark.parametrize("fmt", tr.FORMATS)
def test_an_untouched_export_reads_back_without_changes(package, fmt):
    before = snapshot(package)
    # an XLIFF comes back with every target, even unchanged ones; a CSV with empty "reviewed"
    review = tr.import_review(tr.export_units(tr.collect("sk"), fmt), fmt)
    assert review.changed == [] and review.problems == [] and review.unknown == []
    assert snapshot(package) == before


def edited_csv(edits, comments=None):
    """A CSV export with some 'reviewed' cells filled in, as a translator would."""
    rows = list(csv.DictReader(io.StringIO(tr.export_units(tr.collect("sk"), "csv").lstrip("﻿"))))
    for row in rows:
        row["reviewed"] = edits.get(row["id"], "")
        row["comment"] = (comments or {}).get(row["id"], "")
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=tr.CSV_COLUMNS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


def test_reviewed_rows_land_in_their_files_and_nothing_else_moves(package):
    units = {u.id: u for u in tr.collect("sk")}
    engine = next(u for u in units.values() if u.area == "engine" and "{animal}" in u.source)
    web = next(u for u in units.values() if u.area == "web" and u.source == "Run")
    game = next(u for u in units.values() if u.area == "game")
    check = next(u for u in units.values() if u.area == "checks" and len(u.source) > 20)
    edits = {
        engine.id: "Nový text pre {animal}.",
        web.id: "Spusti!",
        "concept/call": "povely",
        "level/m01-l01/hints/0": "Spočítaj políčka: {B.few}.",
        "animal/crab/animal": "krabík",
        game.id: game.target + " (opravené)",
        check.id: check.target + " (opravené)",
    }
    before = snapshot(package)
    review = tr.import_review(edited_csv(edits, {web.id: "kratšie je lepšie"}), "csv")
    assert review.problems == [] and len(review.changed) == len(edits)
    assert review.comments == [(web.id, "kratšie je lepšie")]
    after = {u.id: u for u in tr.collect("sk")}
    for key, text in edits.items():
        assert after[key].target == text, key
    changed = {name for name, data in snapshot(package).items() if before[name] != data}
    assert changed == set(review.files)
    # hand-formatted files keep every other line exactly as it was
    for name in ("locale/sk.json", "web/i18n.js", "content/checks.json", "content/concepts.json"):
        raw = (package / name).read_bytes()
        assert (b"\r\n" in raw) == (b"\r\n" in before[name]), f"{name}: line endings changed"
        old, new = before[name].decode().splitlines(), raw.decode().splitlines()
        assert len(old) == len(new)
        edited = sum(1 for unit, _ in review.changed if unit.where["file"] == name)
        assert sum(a != b for a, b in zip(old, new, strict=True)) == edited, name


def test_a_translation_that_loses_a_placeholder_is_refused(package):
    engine = next(u for u in tr.collect("sk") if u.area == "engine" and "{animal}" in u.source)
    before = snapshot(package)
    review = tr.import_review(edited_csv({engine.id: "Bez zvieratka."}), "csv")
    assert review.changed == []
    assert review.problems == [f"{engine.id}: missing {{animal}}"]
    assert snapshot(package) == before


def test_a_level_may_change_the_form_of_an_item_but_not_invent_placeholders():
    unit = next(u for u in tr.collect("sk", ["level"]) if u.id == "level/m01-l01/title")
    assert tr.placeholder_problem(unit, "Jeden kúsok: {B.one}") is None
    assert tr.placeholder_problem(unit, "Jeden {animal}") == "unknown placeholder {animal}"


def test_xliff_targets_are_read_back(package):
    text = tr.export_units(tr.collect("sk", ["concept"]), "xliff")
    text = text.replace(">príkazy<", ">povely<")
    review = tr.import_review(text, "xliff")
    assert [(u.id, new) for u, new in review.changed] == [("concept/call", "povely")]
    assert {u.id: u.target for u in tr.collect("sk", ["concept"])}["concept/call"] == "povely"


def test_cli_exports_and_imports(package, tmp_path):
    runner = CliRunner()
    out = tmp_path / "review.csv"
    result = runner.invoke(main, ["translations", "export", str(out), "--area", "concept"])
    assert result.exit_code == 0, result.output
    assert "texts to" in result.output and "concept" in result.output
    assert out.read_text(encoding="utf-8").startswith("﻿id,area,status")
    review = tmp_path / "back.csv"
    review.write_text(edited_csv({"concept/call": "povely"}), encoding="utf-8")
    dry = runner.invoke(main, ["translations", "import", str(review), "--dry-run"])
    assert dry.exit_code == 0 and "Would change 1" in dry.output
    assert {u.id: u.target for u in tr.collect("sk", ["concept"])}["concept/call"] == "príkazy"
    done = runner.invoke(main, ["translations", "import", str(review)])
    assert done.exit_code == 0 and "Wrote content/concepts.json" in done.output
    data = json.dumps([u.target for u in tr.collect("sk", ["concept"])], ensure_ascii=False)
    assert "povely" in data


def test_a_translation_fixed_in_place_is_read_like_a_reviewed_one():
    from mse_codezoo.translations import read_review

    text = (
        "id,area,status,context,english,translation,reviewed,comment\n"
        "a,engine,,,Hello,Ahoj!,,\n"
        "b,engine,,,Bye,Čau,Dovidenia,\n"
        "c,engine,,,Yes,,,\n"
    )
    texts, _ = read_review(text, "csv")
    assert texts == {"a": "Ahoj!", "b": "Dovidenia"}  # 'reviewed' wins; empty cells: nothing


def test_concept_names_live_in_the_concept_map(package):
    """The names of the ideas come from content/concepts.json, one unit per idea."""
    units = {u.id: u for u in tr.collect("sk", ["concept"])}
    data = json.loads((package / "content" / "concepts.json").read_text(encoding="utf-8"))
    assert list(units) == [f"concept/{c['id']}" for c in data["concepts"]]
    assert units["concept/for"].source == "for loops" and units["concept/for"].target == "cykly for"
    assert "Module: loops-1" in units["concept/for"].context
    review = tr.import_review(edited_csv({"concept/for": "slučky for"}), "csv")
    assert review.problems == [] and review.files == ["content/concepts.json"]
    data = json.loads((package / "content" / "concepts.json").read_text(encoding="utf-8"))
    loops = next(c for c in data["concepts"] if c["id"] == "for")
    assert loops["i18n"]["sk"]["name"] == "slučky for" and loops["name"] == "for loops"


def test_a_concept_without_a_translation_gets_one(package):
    path = package / "content" / "concepts.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    del data["concepts"][0]["i18n"]
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    unit = {u.id: u for u in tr.collect("sk", ["concept"])}["concept/call"]
    assert unit.status == "missing"
    tr.import_review(edited_csv({"concept/call": "príkazy"}), "csv")
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["concepts"][0]["i18n"] == {"sk": {"name": "príkazy"}}
