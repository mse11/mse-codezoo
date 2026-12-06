"""Realistic animals as .glb files (web/model-gltf.js, docs/realistic-models.md): every animal
goes through a .glb file and back with the same skeleton, standing and walking the same;
an improved model.glb dropped into an animal's folder is found, served and bundled."""

import base64
import io
import json
import shutil
import subprocess
import threading
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

import pytest

from mse_codezoo import server, webbuild
from mse_codezoo.levels import ANIMALS_DIR, animal_names, load_pack
from mse_codezoo.profiles import ProfileStore

SCRIPT = Path(__file__).parent / "js" / "model_gltf.mjs"
GLB = b"glTF\x02\0\0\0" + b"\0" * 24  # enough of a .glb for the server to send


@pytest.fixture(scope="module")
def trips():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    result = subprocess.run([node, str(SCRIPT)], capture_output=True, text=True, timeout=300)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_every_animal_can_be_saved(trips):
    assert set(animal_names()) <= set(trips) - {"_zip"}


@pytest.mark.parametrize("name", animal_names())
def test_an_animal_comes_back_from_its_file_whole(trips, name):
    trip = trips[name]
    assert trip["missing"] == [], name
    assert trip["meshesBack"] == trip["meshes"]  # every part is in the file
    assert trip["bones"] == trip["bonesBefore"]  # the skeleton, by name
    assert trip["extras"] == name  # the file says which animal it is
    assert trip["feet"] == trip["feetBefore"]  # standing as before
    assert trip["walkFeet"] == trip["walkFeetBefore"]  # and walking as before
    assert trip["tracks"] > 0  # the walk is in the file


def test_all_animals_go_into_one_zip(trips):
    archive = zipfile.ZipFile(io.BytesIO(base64.b64decode(trips["_zip"])))
    assert archive.testzip() is None  # every file's checksum is right
    names = archive.namelist()
    assert names[0] == "README.txt" and archive.read("README.txt").decode() == "CodeZoo ✓"
    assert sorted(names[1:]) == sorted(f"{name}.glb" for name in animal_names())
    assert all(archive.read(name)[:4] == b"glTF" for name in names[1:])
    assert archive.getinfo("lion.glb").file_size == trips["lion"]["bytes"]


def animals_with_model(tmp_path):
    """A copy of the lion's folder with an improved model in it."""
    root = tmp_path / "animals"
    (root / "lion").mkdir(parents=True)
    (root / "lion" / "pack.json").write_text(
        (ANIMALS_DIR / "lion" / "pack.json").read_text(encoding="utf-8"), encoding="utf-8"
    )
    (root / "lion" / "model.glb").write_bytes(GLB)
    return root


def test_an_improved_model_in_the_folder_is_found(tmp_path):
    pack = load_pack("lion", animals_with_model(tmp_path))
    assert pack.model == "model.glb"
    assert pack.public()["model"] == "animal-art/lion/model.glb"


def test_without_one_the_animal_keeps_its_built_in_model():
    assert load_pack("zebra").public()["model"] in ("", "animal-art/zebra/model.glb")


@pytest.fixture
def base_url(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "ANIMALS_DIR", animals_with_model(tmp_path))
    httpd = server.CodeZooServer("127.0.0.1", 0, store=ProfileStore(tmp_path / "home"))
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()
    httpd.server_close()


def test_the_server_sends_the_model(base_url):
    try:
        with urllib.request.urlopen(
            base_url + "/animal-art/lion/model.glb", timeout=10
        ) as response:
            assert response.status == 200
            assert response.headers.get("Content-Type") == "model/gltf-binary"
            assert response.read() == GLB
    except urllib.error.HTTPError as exc:  # pragma: no cover - a failure explains itself
        pytest.fail(f"{exc.code}")


def test_the_offline_site_gets_the_model(tmp_path, monkeypatch):
    monkeypatch.setattr(webbuild, "ANIMALS_DIR", animals_with_model(tmp_path))
    monkeypatch.setattr(webbuild, "animal_names", lambda: ["lion"])
    site = tmp_path / "site"
    assert webbuild.copy_art(site) == 1
    assert (site / "animal-art" / "lion" / "model.glb").read_bytes() == GLB
