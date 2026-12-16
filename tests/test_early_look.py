"""The saved "Look and feel" is put on the page before it is first drawn (web/early-look.js),
so a page set to dark colours doesn't flash light while its modules load."""

from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parent.parent / "mse_codezoo" / "web"
PAGES = ["index.html", "editor.html", "game.html", "teacher.html", "check.html"]


@pytest.mark.parametrize("page", PAGES)
def test_every_page_loads_it_first(page):
    html = (WEB / page).read_text(encoding="utf-8")
    tag = '<script src="early-look.js"></script>'
    assert tag in html, page
    head = html[: html.index("</head>")]
    # a plain script (not a module, not deferred) before the styles and every other script
    assert head.index(tag) < head.index('<link rel="stylesheet"')
    others = [i for i in range(len(head)) if head.startswith("<script", i)]
    assert others[0] == head.index(tag)


def test_it_reads_what_look_js_saves():
    early = (WEB / "early-look.js").read_text(encoding="utf-8")
    look = (WEB / "look.js").read_text(encoding="utf-8")
    assert 'const KEY = "codezoo.look";' in look and '"codezoo.look"' in early
    for attribute in ("theme", "text", "easy", "contrast", "targets", "motion", "layout"):
        assert f"root.dataset.{attribute}" in early and f"root.dataset.{attribute}" in look, (
            attribute
        )
    assert "import " not in early and "export " not in early  # a plain script


def test_a_theme_locked_by_the_teacher_wins_before_the_first_paint():
    early = (WEB / "early-look.js").read_text(encoding="utf-8")
    look = (WEB / "look.js").read_text(encoding="utf-8")
    assert 'const LOCK_KEY = "codezoo.look.locked"' in look and '"codezoo.look.locked"' in early
    assert "localStorage.removeItem(LOCK_KEY)" in look  # unlocked: forgotten again


def test_the_dark_themes_are_known_to_both_scripts_and_have_their_colours():
    """Night safari, campfire, ocean and space: dark mode with their own colours, set before
    the page is drawn (early-look.js) and again by look.js, each with its colours in style.css."""
    import re

    look = (WEB / "look.js").read_text(encoding="utf-8")
    early = (WEB / "early-look.js").read_text(encoding="utf-8")
    css = (WEB / "style.css").read_text(encoding="utf-8")

    def listed(pattern, text):
        return re.findall(r'"([a-z-]+)"', re.search(pattern, text).group(1))

    dark = listed(r"const DARK_THEMES = \[(.*?)\];", look)
    light = listed(r"const LIGHT_THEMES = \[(.*?)\];", look)
    assert dark == ["night-safari", "cozy-campfire", "deep-ocean", "cosmic-space"]
    assert light == ["sunny-meadow", "morning-sky", "peach-sorbet", "botanical-mint"]
    assert listed(r"var palettes = \[(.*?)\];", early) == dark
    assert listed(r"var lightPalettes = \[(.*?)\];", early) == light
    themes = dark + light
    for theme in themes:
        assert f':root[data-palette="{theme}"] {{' in css
        assert f'  ["{theme}", "' in look  # a pick under Look and feel, Colours (THEME_SWATCHES)
