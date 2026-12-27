"""Levels (the level editor, ``editor.html``) and Game (game mode, ``game.html``): built, but not
in the release yet (IMPLEMENTATION_PLAN.md, "First release: Learn only").

One switch for both, off unless ``CODEZOO_EXTRA_MODES=1`` is set (the tests set it). Off means: no
way in on any page, both addresses lead to the Learn page, their API answers "no such API", and
the offline site is built without them. In the pages' files, whatever leads to one of them carries
the attribute ``data-extra-mode``; ``page`` hides those parts when the page goes out.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

SWITCH = "CODEZOO_EXTRA_MODES"
MARK = "EXTRA_MODES"  # in the offline site's engine, which has no environment: they are on
PAGES = ("editor.html", "game.html")
SCRIPTS = ("editor.js", "editor.css", "game.js", "game.css")  # only these pages use them
HOME = "index.html#"  # the empty # keeps an old share link's #play=… from going along
SHARES = ("level", "game")  # what only these pages can share with the class
API = re.compile(r"/api/(games?|rooms?|levels/check)(/|$)")


def on() -> bool:
    chosen = os.environ.get(SWITCH, "").strip().lower()
    return chosen not in ("", "0", "no", "off") or (Path(__file__).parent / MARK).is_file()


def page(html: str) -> str:
    """The page as it goes out: with the switch off, without the ways into both modes."""
    return html if on() else re.sub(r"\sdata-extra-mode(?=[\s>])", " data-extra-mode hidden", html)


def moved() -> str:
    """The offline site's page in the place of one that isn't in it: on to the Learn page."""
    return (
        '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n'
        f'  <meta http-equiv="refresh" content="0; url={HOME}">\n  <title>CodeZoo</title>\n'
        f'</head>\n<body><a href="{HOME}">CodeZoo</a></body>\n</html>\n'
    )
