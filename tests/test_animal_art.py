"""Painted animals: a painting dropped into an animal's folder (art.png) is found, served at
animal-art/ by the server and copied into the offline site."""

import json
import threading
import urllib.error
import urllib.request

import pytest

from mse_codezoo import server, webbuild
from mse_codezoo.levels import ANIMALS_DIR, load_pack
from mse_codezoo.profiles import ProfileStore

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 32  # enough of a PNG for the server to send


def animals_with_art(tmp_path):
    """A copy of the lion's folder with a painting in it."""
    root = tmp_path / "animals"
    (root / "lion").mkdir(parents=True)
    (root / "lion" / "pack.json").write_text(
        (ANIMALS_DIR / "lion" / "pack.json").read_text(encoding="utf-8"), encoding="utf-8"
    )
    (root / "lion" / "art.png").write_bytes(PNG)
    return root


def test_a_painting_in_the_folder_is_found(tmp_path):
    root = animals_with_art(tmp_path)
    pack = load_pack("lion", root)
    assert pack.art == "art.png" and pack.art_facing == "left"
    public = pack.public()
    assert public["art"] == "animal-art/lion/art.png" and public["artHeight"] == 0.85


def test_a_pack_can_say_its_painting_looks_right(tmp_path):
    root = animals_with_art(tmp_path)
    data = json.loads((root / "lion" / "pack.json").read_text(encoding="utf-8"))
    data.update({"artFacing": "right", "artHeight": 1.3})
    (root / "lion" / "pack.json").write_text(json.dumps(data), encoding="utf-8")
    public = load_pack("lion", root).public()
    assert public["artFacing"] == "right" and public["artHeight"] == 1.3


def test_without_a_painting_the_animal_keeps_its_model():
    assert load_pack("zebra").public()["art"] in ("", "animal-art/zebra/art.png")


@pytest.fixture
def base_url(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "ANIMALS_DIR", animals_with_art(tmp_path))
    httpd = server.CodeZooServer("127.0.0.1", 0, store=ProfileStore(tmp_path / "home"))
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()
    httpd.server_close()


def get(url):
    try:
        with urllib.request.urlopen(url, timeout=10) as response:
            return response.status, response.headers.get("Content-Type"), response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, None, b""


def test_the_server_sends_paintings_and_nothing_else(base_url):
    status, kind, body = get(base_url + "/animal-art/lion/art.png")
    assert status == 200 and kind == "image/png" and body == PNG
    assert get(base_url + "/animal-art/lion/pack.json")[0] == 404  # not an image
    assert get(base_url + "/animal-art/lion/missing.png")[0] == 404
    assert get(base_url + "/animal-art/../levels/m01-sequences/l01.json")[0] == 404


def test_the_offline_site_gets_the_paintings(tmp_path, monkeypatch):
    monkeypatch.setattr(webbuild, "ANIMALS_DIR", animals_with_art(tmp_path))
    site = tmp_path / "site"
    assert webbuild.copy_art(site) == 1
    assert (site / "animal-art" / "lion" / "art.png").read_bytes() == PNG
