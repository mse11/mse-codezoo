"""The victory dance: a child's own little dance, played again after three stars.

A child makes the dance in a Zoo party level and keeps it (in their browser, never on a
server). After another level is solved with three stars, the page asks the engine to run
the dance once more, on a square of its own: only the fun commands (``dance``, ``play``,
``drum``, ``rest``) and ``say`` are there, nothing moves the animal off its square, and the
show is short (``MAX_VICTORY`` moves and sounds). Nothing is recorded.

Standard library only.
"""

from __future__ import annotations

from typing import Any

from mse_codezoo import interpreter
from mse_codezoo.i18n import t
from mse_codezoo.lang_python import parse
from mse_codezoo.levels import DEFAULT_ANIMAL, animal_names, load_pack
from mse_codezoo.world import FUN_ACTIONS, World

MAX_SOURCE = 2000  # characters: a dance, not a whole program
MAX_VICTORY = 24  # moves and sounds played: about ten seconds at the normal speed
VICTORY_STEPS = 5_000
SHOWN = {"dance", "note", "drum", "rest", "say"}


def victory_dance(source: Any, animal: Any = None) -> dict[str, Any]:
    """Run a kept dance: ``{"events": [...], "error": text or None}``.

    ``events`` holds the moves and sounds to show (at most ``MAX_VICTORY``), also when the
    dance stopped with an error part of the way; ``error`` says why, in the child's words.
    """
    if not isinstance(source, str) or not source.strip():
        return {"events": [], "error": t("There is no dance yet.")}
    if len(source) > MAX_SOURCE:
        return {"events": [], "error": t("This dance is too long to keep.")}
    parsed = parse(source)
    if not parsed.ok or parsed.program is None:
        return {"events": [], "error": t("Python can't read this dance yet.")}
    pack = load_pack(animal if animal in animal_names() else DEFAULT_ANIMAL)
    world = World.from_spec({"tiles": ["."], "start": [0, 0, "south"]}, pack)
    actions = {name: getattr(world, name) for name in FUN_ACTIONS} | {"say": world.say}
    result = interpreter.run(
        parsed.program, actions, world.drain_events, max_steps=VICTORY_STEPS, world=world
    )
    events = [e for step in result.steps for e in step.events if e["type"] in SHOWN]
    error = None
    if result.error is not None:
        error = t(
            "A victory dance can only use {commands} and say. {message}",
            commands=", ".join(f"{name}()" for name in FUN_ACTIONS),
            message=result.error.message,
        )
    elif not any(e["type"] != "say" for e in events):
        error = t("Add a dance move or a sound, then keep it.")
    return {"events": events[:MAX_VICTORY], "error": error}
