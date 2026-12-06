"""Every animal of the zoo is the same list everywhere: the packs (content/animals) are the
truth; the player pictures, the picker's emoji, the 3D models, the motion, the voices and
the habitats must all have each animal, so adding one can't leave a place behind."""

import re
from pathlib import Path

from mse_codezoo.levels import animal_names, load_pack
from mse_codezoo.profiles import CLASS_PICTURES, PICTURES
from mse_codezoo.world import GROUPS

WEB = Path(__file__).parents[1] / "mse_codezoo" / "web"


def web(name: str) -> str:
    return (WEB / name).read_text(encoding="utf-8")


def js_object(source: str, name: str) -> dict[str, str]:
    """The ``key: "value"`` pairs of ``const NAME = { ... };`` in a JavaScript file."""
    block = re.search(rf"const {name} = \{{(.*?)\n\}};", source, re.S).group(1)
    return dict(re.findall(r'(\w+): "([^"]*)"', block))


def test_the_pictures_are_the_animals_in_the_pickers_order():
    names = animal_names()
    order = sorted(names, key=lambda n: (GROUPS.index(load_pack(n).group), names.index(n)))
    assert list(PICTURES) == order
    assert CLASS_PICTURES == PICTURES


def test_the_web_faces_are_the_packs_emoji():
    faces = js_object(web("players.js"), "FACES")
    assert list(faces) == list(PICTURES)
    for name in animal_names():
        assert faces[name] == load_pack(name).emoji, name
    stage = js_object(web("stage.js"), "EMOJI")
    for name in animal_names():
        assert stage[name] == load_pack(name).emoji, name


def test_every_animal_has_a_voice_a_motion_and_a_cartoon_model():
    names = set(animal_names())
    voices = set(re.findall(r"^  (\w+)\(s\) \{", web("animal-sounds.js"), re.M))
    assert voices == names
    species = re.search(r"export const SPECIES = \{(.*?)\n\};", web("motion.js"), re.S).group(1)
    assert set(re.findall(r'^  (\w+): "', species, re.M)) == names
    # the cartoon models: stage3d.js's own (buildAnimal), the monkey by default, the rest
    # in models-more.js
    build = re.search(r"function buildAnimal\(kind\) \{(.*?)\n\}", web("stage3d.js"), re.S).group(1)
    drawn = set(re.findall(r'if \(kind === "(\w+)"\) return make\w+\(\);', build)) | {"monkey"}
    listed = re.search(r"MORE_ANIMALS = \[(.*?)\];", web("models-more.js"), re.S).group(1)
    more = set(re.findall(r'"(\w+)"', listed))
    assert drawn | more == names
    assert set(re.findall(r"^  (\w+)\(\) \{", web("models-more.js"), re.M)) == more


def test_every_habitat_has_its_animals_and_a_picker_place():
    groups = {load_pack(name).group for name in animal_names()}
    assert groups == set(GROUPS)
    order = re.search(r"const GROUP_ORDER = \[(.*?)\];", web("stage.js")).group(1)
    assert re.findall(r'"(\w+)"', order) == list(GROUPS)
