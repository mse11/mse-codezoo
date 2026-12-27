"""The looks of the horse and the unicorn (web/breeds.js): every look in the menu has a 3D
model and a Slovak name, and each player's pick is remembered. tests/js/breeds.mjs runs the
module headless in Node."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from mse_codezoo.levels import animal_names

WEB = Path(__file__).parents[1] / "mse_codezoo" / "web"
SCRIPT = Path(__file__).parent / "js" / "breeds.mjs"


def web(name: str) -> str:
    return (WEB / name).read_text(encoding="utf-8")


def breeds() -> dict[str, list[tuple[str, str]]]:
    block = re.search(r"export const BREEDS = \{\n(.*?)\n\};", web("breeds.js"), re.S).group(1)
    animals = re.findall(r"^  (\w+): \[\n(.*?)^  \],", block, re.S | re.M)
    return {animal: re.findall(r'\["(\w*)", "([^"]+)"\]', looks) for animal, looks in animals}


def test_every_look_has_a_model():
    looks = breeds()
    assert set(looks) == {"horse", "unicorn"} <= set(animal_names())
    assert all(found[0][0] == "" for found in looks.values())  # the animal's own look first
    listed = [name for found in looks.values() for name, _ in found if name]
    assert len(listed) == len(set(listed)) == 6
    drawn = re.findall(r"^  (\w+)\(\) \{", web("pony-models.js"), re.M)
    assert set(drawn) == set(listed)


def test_every_look_has_a_slovak_name():
    slovak = web("i18n.js")
    for found in breeds().values():
        for _, name in found:
            assert f'"{name}": "' in slovak, name


def test_the_menu_is_beside_the_animal():
    for page in ("index.html", "game.html"):
        text = web(page)
        start = text.index('class="player-pick"')
        assert 'id="breed-select"' in text[start : text.index("</span>", start)]
    for script in ("app.js", "game.js"):
        assert "setupBreedSelect(" in web(script) and "setBreedPlayer(" in web(script)


def test_the_pick_is_kept_for_each_player(tmp_path):
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    module = tmp_path / "breeds.mjs"
    module.write_text(web("breeds.js").replace("./i18n.js", "./i18n.mjs"), encoding="utf-8")
    (tmp_path / "i18n.mjs").write_text("export const t = (text) => text;\n", encoding="utf-8")
    result = subprocess.run(
        [node, str(SCRIPT), str(module)], capture_output=True, text=True, timeout=60
    )
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == {
        "atLoad": "frost",  # there as soon as the page loads
        "unknown": "",  # a look that is gone: the animal's own
        "noLooks": "",
        "player": ["cocoa", ""],
        "guest": "frost",  # a player's pick doesn't change the guest's
        "kept": ["cocoa", "coral"],
    }
