"""The savanna animals: the lion's roar, the elephant's push, the giraffe's peek and the
zebra's gallop."""

from mse_codezoo import interpreter
from mse_codezoo.lang_python import parse
from mse_codezoo.levels import LEVELS_DIR, level_files, load_level, load_pack
from mse_codezoo.world import World

SAFARI = ("lion", "elephant", "giraffe", "zebra")


def world(tiles, animal, start=(0, 0, "east")):
    return World.from_spec({"tiles": tiles, "start": list(start)}, load_pack(animal))


def run_in(tiles, source, animal):
    w = world(tiles, animal)
    result = interpreter.run(parse(source).program, world=w)
    return w, result


def test_each_safari_animal_has_its_own_trick_and_a_signature_level():
    tricks = {"lion": "roar", "elephant": "push", "giraffe": "peek", "zebra": "gallop"}
    signature = {load_level(p).animal for p in level_files() if load_level(p).signature}
    for animal, trick in tricks.items():
        pack = load_pack(animal)
        assert pack.world == "savanna" and pack.tricks == [trick] and pack.emoji
        assert trick in world(["."], animal).actions()
        assert trick not in world(["."], "monkey").actions()
        assert animal in signature


def test_lion_roar_scares_every_guard_up_to_a_rock():
    w = world([".o.o#o"], "lion")
    assert w.roar() == 2
    assert w.terrain == {(5, 0): "o"}  # behind the rock nobody heard it
    assert w.drain_events()[-1] == {"type": "roar", "at": [0, 0], "scared": [[1, 0], [3, 0]]}
    _, result = run_in([".o.B"], "step(1)\n", "lion")
    assert result.error is not None and "guard" in result.error.message


def test_elephant_pushes_rocks_and_fills_water():
    w = world([".#.."], "elephant")
    w.push()
    assert w.walls == {(2, 0)}
    w = world([".#~."], "elephant")
    w.push()
    assert w.walls == set() and w.terrain == {}
    assert w.drain_events()[-1]["fill"] is True
    _, result = run_in([".##"], "push()\n", "elephant")
    assert "won't move" in result.error.message
    _, result = run_in(["..#"], "push()\n", "elephant")
    assert "no rock" in result.error.message


def test_giraffe_peeks_over_everything():
    assert world([".#t~B"], "giraffe").peek() == 4
    assert world(["..."], "giraffe").peek() == 0


def test_zebra_gallops_over_water_but_not_rocks():
    w, result = run_in(["..~~.B"], "step(1)\ngallop(3)\nstep(1)\ngrab()\n", "zebra")
    assert result.error is None and w.remaining() == 0
    _, result = run_in([".#.."], "gallop(2)\n", "zebra")
    assert "galloped into" in result.error.message
    _, result = run_in(["..~."], "gallop(2)\n", "zebra")
    assert "can't land" in result.error.message
    _, result = run_in(["......."], "gallop(6)\n", "zebra")
    assert "1 to 5" in result.error.message


def test_safari_levels_live_in_loops_two():
    found = {load_level(LEVELS_DIR / "m06-loops2" / f"l{n}.json").animal for n in range(12, 16)}
    assert found == set(SAFARI)


MORE = {
    "gorilla": "smash",
    "hyena": "scout",
    "lemur": "look_around",
    "leopard": "sprint",
    "tiger": "swim",
    "gazelle": "jump",
    "hippo": "drink",
    "rhino": "charge",
}


def test_the_second_safari_has_its_tricks_and_signature_levels():
    signature = {load_level(p).animal for p in level_files() if load_level(p).signature}
    for animal, trick in MORE.items():
        assert load_pack(animal).tricks == [trick]
        assert trick in world(["."], animal).actions()
        assert animal in signature


def test_every_animal_is_in_a_picker_group():
    from mse_codezoo.levels import animal_names
    from mse_codezoo.world import GROUPS

    for name in animal_names():
        pack = load_pack(name)
        assert pack.group in GROUPS, name
        assert pack.public()["groupName"]


def test_gorilla_smashes_and_rhino_charges_through():
    w = world([".#B"], "gorilla")
    w.smash()
    assert w.walls == set()
    w, result = run_in(["..#..B"], "charge()\ncharge()\ngrab()\n", "rhino")
    assert result.error is None and w.remaining() == 0


def test_hyena_scouts_and_lemur_looks_around():
    assert world(["B.B.B"], "hyena").scout() == 3
    w = world(["..B", ".#.", "..."], "lemur", start=(1, 2, "north"))
    assert w.look_around() == []  # the rock ahead hides the view
    w = world(["B....", ".....", "....B"], "lemur", start=(0, 2, "north"))
    assert w.look_around() == ["ahead", "right"]


def test_leopard_sprints_to_the_next_item():
    w = world(["...B..B#"], "leopard")
    assert w.sprint() == 3 and w.x == 3
    assert w.sprint() == 3 and w.x == 6
    assert w.sprint() == 0


def test_tiger_swims_gazelle_jumps_hippo_drinks():
    w, result = run_in([".~~."], "swim(2)\n", "tiger")
    assert result.error is None and (w.x, w.y) == (2, 0)
    _, result = run_in([".#."], "swim(1)\n", "tiger")
    assert "wall" in result.error.message
    w, result = run_in([".#B"], "jump()\ngrab()\n", "gazelle")
    assert result.error is None and w.remaining() == 0
    _, result = run_in(["..#"], "jump()\n", "gazelle")
    assert "no rock" in result.error.message
    w, result = run_in([".~B"], "drink()\nstep(2)\ngrab()\n", "hippo")
    assert result.error is None and w.remaining() == 0
    _, result = run_in(["..."], "drink()\n", "hippo")
    assert "no water" in result.error.message


def test_every_animals_main_item_is_eaten_when_the_level_is_solved():
    """The 3D stage's celebration eats the food collected: each animal's main item ("B")
    must be in its FOOD list, or that animal only smiles."""
    import re
    from pathlib import Path

    from mse_codezoo.levels import animal_names

    source = (Path(__file__).parent.parent / "mse_codezoo" / "web" / "stage3d.js").read_text(
        encoding="utf-8"
    )
    block = re.search(r"const FOOD = new Set\(\[(.*?)\]\);", source, re.S).group(1)
    food = set(re.findall(r'"([a-z]+)"', block))
    for name in animal_names():
        assert load_pack(name).items["B"] in food, name


def test_every_animal_has_a_realistic_model():
    """The "Realistic" animal style draws models-real.js's animals: every
    pack needs one there, or that animal would fall back to its cartoon model."""
    import re
    from pathlib import Path

    from mse_codezoo.levels import animal_names

    source = (Path(__file__).parent.parent / "mse_codezoo" / "web" / "models-real.js").read_text(
        encoding="utf-8"
    )
    builders = set(re.findall(r"^  ([a-z]+)\(\) \{", source, re.M))
    assert set(animal_names()) <= builders, set(animal_names()) - builders
