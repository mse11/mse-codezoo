"""The release has the Learn mode only: Levels and Game are hidden (extras.py), though built."""

import json
import re
import threading
import urllib.error
import urllib.request
import zipfile

import pytest

from mse_codezoo import extras, webbuild
from mse_codezoo.classes import ClassStore
from mse_codezoo.gamemode import find_game
from mse_codezoo.hub import Hub
from mse_codezoo.profiles import ProfileStore
from mse_codezoo.server import ApiError, CodeZooServer, dispatch, dispatch_json


@pytest.fixture(params=["off", "on"])
def switch(request, monkeypatch):
    monkeypatch.setenv(extras.SWITCH, "1" if request.param == "on" else "")
    return request.param


@pytest.fixture
def released(monkeypatch):
    monkeypatch.delenv(extras.SWITCH)


@pytest.fixture
def class_hub(tmp_path):
    store = ClassStore(tmp_path)
    info = store.create("4.A", "class")
    child = store.players(info.id).add("Ana", "cat")
    hub = Hub(store, info.id)
    server = CodeZooServer("127.0.0.1", 0, hub=hub)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}", hub, store, info, child
    server.shutdown()
    server.server_close()


class Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def get(url):
    try:
        with urllib.request.build_opener(Stay).open(url, timeout=10) as response:
            return response.status, response.headers, response.read().decode("utf-8")
    except urllib.error.HTTPError as error:
        return error.code, error.headers, ""


def ways_in(page):
    """The parts that lead to Levels or Game, and whether each is hidden."""
    tags = re.findall(r"<(?:nav|a|section|details)[^>]*\sdata-extra-mode[^>]*>", page)
    return [" data-extra-mode hidden" in tag for tag in tags]


def test_pages_show_no_way_into_levels_and_game(class_hub, switch):
    base = class_hub[0]
    for name, parts in (("index.html", 1), ("teacher.html", 3)):
        status, headers, page = get(f"{base}/{name}")
        assert status == 200 and ways_in(page) == [switch == "off"] * parts
        assert headers["Cache-Control"] == "no-store"  # no copy from before the switch
        # every link to them is in one of those parts
        for link in re.finditer(r'href="(?:editor|game)\.html', page):
            assert "data-extra-mode" in page[: link.end() + 60].rsplit("<header", 1)[-1]


def test_their_addresses_lead_to_the_learn_page(class_hub, switch):
    for name in extras.PAGES:
        status, headers, _ = get(f"{class_hub[0]}/{name}")
        if switch == "on":
            assert status == 200
        else:
            assert status == 302 and headers["Location"] == "/index.html#"


def test_their_api_is_closed_and_learn_s_is_open(released, tmp_path):
    store = ProfileStore(tmp_path)
    for method, path in (
        ("GET", "/api/games"),
        ("GET", "/api/games/collect-guard"),
        ("POST", "/api/game/start"),
        ("GET", "/api/rooms"),
        ("POST", "/api/room/open"),
        ("POST", "/api/levels/check"),
    ):
        with pytest.raises(ApiError) as error:
            dispatch(method, path, {}, {}, store)
        assert error.value.status == 404, path
        answer = json.loads(dispatch_json(method, path, "{}", "{}", store, "en"))
        assert answer["status"] == 404
    assert dispatch("GET", "/api/levels", {}, {}, store)
    assert dispatch("GET", "/api/levels/m01-l01", {}, {}, store)["id"] == "m01-l01"


def test_a_class_shares_programs_but_no_games_or_levels(released, class_hub):
    base, hub, store, info, child = class_hub
    game = find_game("dodge-bees")
    old = store.share(
        info.id, child.id, "game", "Bees", {"game": game.to_dict(), "source": game.starter}
    )
    program = store.share(
        info.id, child.id, "program", "Mine", {"level": "m01-l01", "source": "step(1)\n"}
    )
    for share in (old, program):
        store.set_share(info.id, share["id"], "approved")

    def call(path, body=None):
        request = urllib.request.Request(
            base + path, data=json.dumps(body).encode() if body else None
        )
        request.add_header("X-Class-Code", hub.code)
        request.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as error:
            return error.code, {}

    assert [s["title"] for s in call("/api/class/shares")[1]["shares"]] == ["Mine"]
    for kind in extras.SHARES:
        body = {"profile": child.id, "kind": kind, "title": "x", "payload": {"a": 1}}
        assert call("/api/class/share", body)[0] == 404


def test_the_offline_site_is_built_without_them(tmp_path, switch):
    site = tmp_path / "site"
    webbuild.build(site, pyodide_url="pyodide", voices=False)
    worker = (site / "sw.js").read_text(encoding="utf-8")
    with zipfile.ZipFile(site / "engine.zip") as engine:
        marked = f"mse_codezoo/{extras.MARK}" in engine.namelist()
    assert ways_in((site / "index.html").read_text(encoding="utf-8")) == [switch == "off"]
    assert marked == (switch == "on")
    for name in extras.SCRIPTS:
        assert (site / name).is_file() == (switch == "on") == (f'"{name}"' in worker)
    for name in extras.PAGES:
        moved = "url=index.html#" in (site / name).read_text(encoding="utf-8")
        assert moved == (switch == "off")
