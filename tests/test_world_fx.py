"""The movie look's worlds round the board (web/world-fx.js): every animal lives in exactly
one, and it matches the animal's habitat group in the picker ("water" splits into sea, pond
and ice)."""

import json
import re
from pathlib import Path

from mse_codezoo.levels import animal_names

WEB = Path(__file__).parent.parent / "mse_codezoo" / "web"
ANIMALS = Path(__file__).parent.parent / "mse_codezoo" / "content" / "animals"


def worlds() -> dict[str, str]:
    """animal → its world, from GROUPS in world-fx.js"""
    source = (WEB / "world-fx.js").read_text(encoding="utf-8")
    table = re.search(r"const GROUPS = \{(.*?)\n\};", source, re.S).group(1)
    found = {}
    for kind, animals in re.findall(r"(\w+): \[([^\]]*)\]", table):
        for animal in re.findall(r'"(\w+)"', animals):
            assert animal not in found, f"{animal} is in two worlds"
            found[animal] = kind
    return found


def test_every_animal_has_one_world_matching_its_group():
    found = worlds()
    assert set(found) == set(animal_names())
    for animal, kind in found.items():
        group = json.loads((ANIMALS / animal / "pack.json").read_text(encoding="utf-8")).get(
            "group"
        )
        expected = "water" if kind in {"sea", "pond", "ice"} else kind
        assert group == expected, f"{animal}: world {kind}, group {group}"
