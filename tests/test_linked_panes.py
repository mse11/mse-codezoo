"""🔗 Blocks and Python show the same place of the program (web/linked.js). tests/js/linked.mjs
asks the real module in Node; this checks its answers."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).parent / "js" / "linked.mjs"
WEB = Path(__file__).parent.parent / "mse_codezoo" / "web"


@pytest.fixture(scope="module")
def answers():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    run = subprocess.run([node, str(SCRIPT)], capture_output=True, encoding="utf-8", timeout=60)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def test_a_line_has_its_place_among_the_blocks_and_back(answers):
    # line 3 lies higher than line 2 (a second column), so it has no place of its own
    assert answers["lines"] == [1, 2, 4, 5]
    assert answers["places"] == [0, 0, 50, 200, 300, 400]
    assert answers["back"] == [1, 1.5, 3, 5]
    assert answers["empty"] is None


def test_both_reach_their_ends_together(answers):
    assert answers["follows"] == [0, 700, 1400]
    assert answers["short"] is None  # nothing to scroll there


def test_the_buttons_for_both_panes_stand_between_them():
    page = (WEB / "index.html").read_text(encoding="utf-8")
    tools = page.split('id="pair-tools"')[1].split('id="split-panes"')[0]
    assert re.search(r'id="link-panes"[^>]*aria-pressed="true"', tools)  # on at first
    menu = tools.split('id="debug-panel"')[1]
    assert 'popovertarget="debug-panel"' in tools and 'id="debug-pair"' in menu
    assert re.findall(r'pair-bug"[^>]*data-debug="(\w+)"', menu) == ["blocks", "code"]
    assert page.index('id="blockly"') < page.index('id="pair-tools"') < page.index('id="code"')
