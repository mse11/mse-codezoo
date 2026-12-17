"""The CodeZoo plugin: ``codezoo voice-commands ...`` and the teach page inside CodeZoo.

CodeZoo finds it through the entry point in pyproject.toml. It brings pluggy; mse-voicekit by
itself needs neither of the two.
"""

from __future__ import annotations

from typing import Any

import pluggy

from mse_voicekit import WEB_DIR, model
from mse_voicekit.policy import HEADERS

hookimpl = pluggy.HookimplMarker("codezoo")


@hookimpl
def register_commands(cli: Any) -> None:
    from mse_voicekit.cli import main

    cli.add_command(main, "voice-commands")


@hookimpl
def register_web(register: Any) -> None:
    register(
        "voice-commands",
        {
            "": WEB_DIR,
            "model": model.folder("model"),
            "runtime": model.folder("runtime"),
            "sentences": model.folder("sentences"),
        },
        module="codezoo.js",
        headers=HEADERS,
    )
