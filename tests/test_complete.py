"""Suggestions while a child types Python (web/complete.js)."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from mse_codezoo.lang_python import parse

ROOT = Path(__file__).parents[1]
WEB = ROOT / "mse_codezoo" / "web"


@pytest.fixture(scope="module")
def result():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    script = ROOT / "tests" / "js" / "complete.mjs"
    done = subprocess.run(
        [node, str(script)], capture_output=True, text=True, encoding="utf-8", timeout=60
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_a_word_finds_its_command_in_python_and_in_slovak(result):
    typed = result["typed"]
    assert typed["st|"] == ["step(‹1›)"]
    assert typed["kr|"][0] == "step(‹1›)"
    assert typed["ca|"] == ["catch()"]  # the penguin's own name for grab
    assert typed["gr|"] is None
    assert typed["e|"] == ["else:\n    ", "elif ‹›:\n    "]


def test_only_this_level_s_blocks_are_offered(result):
    assert result["typed"]["ju|"] is None  # jump isn't in it


def test_nothing_is_offered_where_it_would_be_in_the_way(result):
    for text in ("step|(1)", "# st|", 'print("st|")', '"""a\nst|', "def st|"):
        assert result["typed"][text] is None, text


def test_the_program_s_own_names_are_offered(result):
    typed = result["typed"]
    assert typed["fr|"] is None
    assert typed["fruits = []\nfr|"] == ["fruits"]
    assert typed["fruits = []\nfruits.a|"] == ["append(‹1›)"]
    assert typed["def hop(n):\n    step(n)\nho|"] == ["hop(‹›)"]


def test_a_condition_gets_the_questions_first(result):
    assert result["hole"]["question"][:2] == ["is_blocked()", "item_here()"]
    assert result["hole"]["joined"] == ["and ‹›", "or ‹›"]
    assert result["typed"]["if z|:"] is None  # the block's words: from two letters
    assert result["typed"]["if za|:"] == ["is_blocked()"]


def test_the_hole_is_selected_and_the_body_indented(result):
    assert result["filled"] == {"text": "if :\n        ", "start": 3, "end": 3}


def test_every_suggestion_is_a_palette_block_and_good_python(result):
    blocks = (WEB / "blocks.js").read_text("utf-8")
    palette = blocks[blocks.index("const PALETTE = {") :]
    for key in {**result["rows"], **result["values"], **result["dotted"]}:
        assert re.search(rf"^  {key}: {{", palette, re.M), key

    def whole(code):
        code = re.sub(r"@(\w+)", r"\1", code).replace("‹›", "x").replace("‹", "").replace("›", "")
        code = re.sub(r":\n    (?=\n|$)", ":\n    x", code)
        return code.replace("case ", "case 1:\n        x")

    for key, code in result["rows"].items():
        text = whole(code)
        if key in ("break", "continue"):
            text = f"while x:\n    {text}"
        if key in ("return", "yield", "global", "await"):
            text = f"async def f():\n    {text}"
        compile(text, key, "exec")
    for key, code in result["values"].items():
        text = whole(code)
        text = f"x {text}" if key in ("logic", "or") else text
        compile(f"async def f():\n    return {text}", key, "exec")
    # the commands the first levels start with, as the engine reads them
    for key in ("step", "turn_left", "grab", "say", "for_range", "while", "if", "if_else"):
        assert parse(whole(result["rows"][key]) + "\n").ok, key
