"""The animals' recorded voices: every animal animal-sounds.js says has a recording has its
clip, every clip is listed and credited, and every credited source is CC0 (nothing that
would put share-alike or non-commercial terms on CodeZoo)."""

import re
from pathlib import Path

from mse_codezoo.levels import animal_names

WEB = Path(__file__).parent.parent / "mse_codezoo" / "web"
SOUNDS = WEB / "animal-sounds"


def recorded() -> set[str]:
    source = (WEB / "animal-sounds.js").read_text(encoding="utf-8")
    listed = re.search(r"export const RECORDED = new Set\(\[(.*?)\]\);", source, re.S).group(1)
    return set(re.findall(r'"(\w+)"', listed))


def credits() -> dict[str, str]:
    """animal → its licence, from the table in CREDITS.md"""
    table = (SOUNDS / "CREDITS.md").read_text(encoding="utf-8")
    rows = re.findall(r"^\| (\w+) \|.*\| ([^|]+) \|$", table, re.M)
    return {animal: licence.strip() for animal, licence in rows if animal != "Animal"}


def test_every_recording_is_a_known_animal_with_a_clip():
    names = set(animal_names())
    assert recorded() <= names
    clips = {path.stem for path in SOUNDS.glob("*.mp3")}
    assert clips == recorded()
    for path in SOUNDS.glob("*.mp3"):
        assert 2_000 < path.stat().st_size < 120_000, path.name  # short clips, not whole tracks


def test_every_clip_is_credited_and_cc0():
    found = credits()
    assert set(found) == recorded()
    assert set(found.values()) == {"CC0 1.0"}
