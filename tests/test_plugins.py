"""Plugins (plugins.py): found through entry points, left out when they fail, served with the
page and copied into the offline build."""

import json
import threading
import types
import urllib.error
import urllib.request
from pathlib import Path

import click
import pytest

from mse_codezoo import plugins as module
from mse_codezoo import webbuild
from mse_codezoo.plugins import SWITCH, Plugins, WebPart, listing
from mse_codezoo.profiles import ProfileStore
from mse_codezoo.server import CodeZooServer


@pytest.fixture
def web(tmp_path):
    folder = tmp_path / "plugin" / "web"
    folder.mkdir(parents=True)
    (folder / "main.js").write_text("export function setup() {}")
    (tmp_path / "plugin" / "secret.txt").write_text("no")
    return folder


def plugin(**hooks):
    import pluggy

    made = types.ModuleType("plugin")
    for name, hook in hooks.items():
        setattr(made, name, pluggy.HookimplMarker("codezoo")(hook))
    return made


@pytest.fixture
def install(monkeypatch):
    """Pretend these plugins are installed: {name: plugin, or an error when it is loaded}."""

    def pretend(**installed):
        class Entry:
            dist = types.SimpleNamespace(name="some-package", version="1.0")

            def __init__(self, name):
                self.name = name

            def load(self):
                found = installed[self.name]
                if isinstance(found, Exception):
                    raise found
                return found

        entries = [Entry(name) for name in installed]
        monkeypatch.setattr("importlib.metadata.entry_points", lambda group: entries)
        monkeypatch.delenv(SWITCH, raising=False)

    return pretend


def test_the_tests_run_without_plugins():
    assert Plugins().load().packages == {}


def test_a_plugin_adds_commands_and_pages(install, web):
    @click.command()
    def hello():
        pass

    def register_commands(cli):
        cli.add_command(hello)

    def register_web(register):
        register("hello", {"": web}, module="main.js", headers={"X-Test": "1"})

    install(hello=plugin(register_commands=register_commands, register_web=register_web))
    loaded = Plugins().load()
    cli = click.Group()
    loaded.add_commands(cli)
    assert loaded.packages == {"hello": "some-package 1.0"} and "hello" in cli.commands
    parts = loaded.web_parts()
    assert listing(parts) == [{"name": "hello", "module": "plugins/hello/main.js"}]
    assert loaded.errors == []


def test_a_plugin_can_ask_for_the_games_page_too(install, web):
    def register_web(register):
        register("hello", {"": web}, module="main.js", games=True)

    install(hello=plugin(register_web=register_web))
    parts = Plugins().load().web_parts()
    assert listing(parts) == [{"name": "hello", "module": "plugins/hello/main.js", "games": True}]


def test_a_broken_plugin_does_not_stop_the_others(install, web):
    def broken(register):
        raise RuntimeError("oops")

    def fine(register):
        register("fine", {"": web})

    def bad_name(register):
        register("../up", {"": web})

    install(
        a=ImportError("no module"),
        b=plugin(register_web=broken),
        c=plugin(register_web=bad_name),
        d=plugin(register_web=fine),
    )
    told = []
    loaded = Plugins().load(told.append)
    assert [part.name for part in loaded.web_parts()] == ["fine"]
    assert len(told) == 3 and "a was left out: no module" in told[0] and "oops" in told[1]


def test_the_switch_names_the_plugins_to_load(install, web, monkeypatch):
    nothing = plugin()
    install(a=nothing, b=plugin())
    monkeypatch.setenv(SWITCH, "b, c")
    loaded = Plugins().load()
    assert list(loaded.packages) == ["b"] and loaded.errors == [
        "Plugin c was left out: not installed"
    ]
    monkeypatch.setenv(SWITCH, "")
    assert Plugins().load().packages == {}


def get(url):
    try:
        with urllib.request.urlopen(url) as answer:
            return answer.status, answer.read(), answer.headers
    except urllib.error.HTTPError as error:
        return error.code, b"", error.headers


def test_the_server_gives_out_a_plugins_files_and_no_others(web, tmp_path):
    own = {"X-Test": "1", "Cross-Origin-Embedder-Policy": "require-corp"}
    part = WebPart("hello", {"": web, "model": tmp_path / "not yet"}, "main.js", own)
    server = CodeZooServer("127.0.0.1", 0, store=ProfileStore(tmp_path / "data"), plugins=[part])
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}/plugins/"
    try:
        assert json.loads(get(base + "index.json")[1]) == listing([part])
        status, _, headers = get(base + "hello/main.js")
        assert status == 200 and headers["X-Test"] == "1"
        # the page's isolation is sent once, also when a plugin sends its own
        assert headers.get_all("Cross-Origin-Embedder-Policy") == ["require-corp"]
        assert headers["Content-Type"].startswith("text/javascript")
        for path in ("hello/../secret.txt", "hello/..%2fsecret.txt", "hello/", "other/main.js"):
            assert get(base + path)[0] == 404, path
        assert get(base + "hello/model/x.onnx")[0] == 404
    finally:
        server.shutdown()
        server.server_close()


def test_the_offline_build_carries_the_plugins(web, tmp_path, monkeypatch):
    class Installed:
        def web_parts(self):
            return [WebPart("hello", {"": web, "model": tmp_path / "not yet"}, "main.js")]

    monkeypatch.setattr(module, "plugins", Installed)
    assert webbuild.copy_plugins(tmp_path) == ["hello"]
    assert (tmp_path / "plugins" / "hello" / "main.js").is_file()
    assert "main.js" in (tmp_path / "plugins" / "index.json").read_text("utf-8")


def test_voice_and_recording_share_a_menu_but_not_each_other():
    """Both put their switches into CodeZoo's media-menu.js; neither knows the other one."""
    packages = Path(__file__).parents[1] / "packages"
    parts = {
        "voicekit": packages / "mse-voicekit" / "mse_voicekit" / "web" / "codezoo.js",
        "mediakit": packages / "mse-mediakit" / "mse_mediakit" / "web" / "codezoo.js",
    }
    for name, path in parts.items():
        script = path.read_text(encoding="utf-8")
        assert "codezoo.addToMediaMenu(" in script and "codezoo.mediaSwitch(" in script
        assert all(other not in script for other in parts if other != name)
