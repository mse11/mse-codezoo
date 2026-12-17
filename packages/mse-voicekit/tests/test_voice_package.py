"""mse-voicekit's Python side: word lists, getting the model, the server and the command line."""

import hashlib
import json
import threading
import urllib.error
import urllib.request

import pytest
from click.testing import CliRunner
from mse_voicekit import model, words
from mse_voicekit.cli import main
from mse_voicekit.server import make_server

GOOD = {"language": "sk", "commands": [{"id": "on", "say": "zapni"}, {"id": "off", "say": "vypni"}]}


def errors(**changes):
    return " | ".join(words.check({**GOOD, **changes}).errors)


def test_a_good_list_is_fine():
    assert words.check(GOOD) == words.Report()


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"language": "Slovak"}, "language"),
        ({"commands": []}, "at least one"),
        ({"commands": [{"id": "a b", "say": "x"}]}, "id must be"),
        ({"commands": [{"id": "a", "say": "jedna"}, {"id": "a", "say": "dva"}]}, "there twice"),
        ({"commands": [{"id": "a", "say": "Dva"}, {"id": "b", "say": "dva"}]}, "there twice"),
        ({"commands": [{"id": "a", "say": "?!"}]}, "say must be a word"),
        ({"commands": [{"id": "a", "say": "x" * 31}]}, "longer than"),
        ({"commands": [{"id": f"w{i}", "say": f"word{i}"} for i in range(61)]}, "too many"),
        ({"commands": ["krok"]}, "must be an object"),
    ],
)
def test_mistakes_are_found(changes, expected):
    assert expected in errors(**changes)


def test_hard_words_are_only_a_warning():
    data = {
        "language": "sk",
        "commands": [
            {"id": "a", "say": "nie"},
            {"id": "b", "say": "nič"},
            {"id": "c", "say": "už"},
            {"id": "d", "say": "nit", "group": "other"},  # never at the same moment
        ],
    }
    report = words.check(data)
    assert report.errors == []
    assert report.warnings == ["'nie' and 'nič' are nearly the same word"] + [
        "'už' is very short: short words are hard to hear"
    ]


def test_the_check_command(tmp_path):
    good, bad = tmp_path / "good.json", tmp_path / "bad.json"
    good.write_text(json.dumps(GOOD), encoding="utf-8")
    bad.write_text("{", encoding="utf-8")
    assert CliRunner().invoke(main, ["check", str(good)]).output == "good.json: fine\n"
    both = CliRunner().invoke(main, ["check", str(good), str(bad)])
    assert both.exit_code == 1 and "bad.json: error: not JSON" in both.output


@pytest.fixture
def small_model(monkeypatch, tmp_path):
    """Two small files in place of the real model, and no internet."""

    def file(folder, name, data):
        return model.File(folder, name, len(data), hashlib.sha256(data).hexdigest())

    files = (file("model", "encoder.onnx", b"graph"), file("runtime", "ort.mjs", b"run"))
    monkeypatch.setattr(model, "FILES", files)
    monkeypatch.setenv("MSE_VOICEKIT_HOME", str(tmp_path / "home"))

    def no_internet(url, target):
        raise OSError("offline")

    monkeypatch.setattr(model.urllib.request, "urlretrieve", no_internet)
    source = tmp_path / "copy" / "deep"
    source.mkdir(parents=True)
    (source / "encoder.onnx").write_bytes(b"graph")
    (source / "ort.mjs").write_bytes(b"run")
    return tmp_path / "copy"


def test_the_model_can_come_from_a_folder(small_model):
    result = CliRunner().invoke(main, ["download", "--from", str(small_model)])
    assert result.exit_code == 0, result.output
    assert not model.missing()
    manifest = json.loads((model.folder("model") / "manifest.json").read_text("utf-8"))
    assert list(manifest["files"]) == ["encoder.onnx"]
    assert "Already there" in CliRunner().invoke(main, ["download"]).output


def test_a_file_that_is_not_the_expected_one_is_not_kept(small_model):
    (small_model / "deep" / "encoder.onnx").write_bytes(b"grapX")  # the right size
    result = CliRunner().invoke(main, ["download", "--from", str(small_model)])
    assert result.exit_code == 1 and "nothing was kept" in result.output
    assert not list(model.home().rglob("encoder.onnx*"))


def test_no_internet_is_told_plainly(small_model):
    result = CliRunner().invoke(main, ["download"])
    assert result.exit_code == 1 and "could not be fetched: offline" in result.output


@pytest.fixture
def served(small_model):
    model.download(lambda text: None, small_model)
    server = make_server(0, [GOOD])
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()
    server.server_close()


def test_the_server_gives_the_page_the_words_and_the_model(served, tmp_path):
    with urllib.request.urlopen(f"{served}/") as page:
        assert b"Teach your words" in page.read()
        assert "connect-src 'self'" in page.headers["Content-Security-Policy"]
    with urllib.request.urlopen(f"{served}/words.json") as answer:
        assert json.load(answer) == [GOOD]
    with urllib.request.urlopen(f"{served}/runtime/ort.mjs") as answer:
        assert answer.read() == b"run" and answer.headers["Content-Type"] == "text/javascript"
    (tmp_path / "secret.txt").write_text("no")
    for path in ("/../cli.py", "/model/../../secret.txt", "/model/..%2f..%2fsecret.txt"):
        with pytest.raises(urllib.error.HTTPError) as refused:
            urllib.request.urlopen(served + path)
        assert refused.value.code == 404


def test_codezoo_gets_a_command_and_a_page():
    pytest.importorskip("pluggy")
    import click
    from mse_voicekit import codezoo_plugin

    group = click.Group()
    codezoo_plugin.register_commands(group)
    assert set(group.commands["voice-commands"].commands) == {"serve", "check", "download"}
    parts = []
    codezoo_plugin.register_web(lambda *args, **kwargs: parts.append((args, kwargs)))
    (name, folders), extra = parts[0]
    assert name == "voice-commands" and set(folders) == {"", "model", "runtime", "sentences"}
    assert (folders[""] / extra["module"]).is_file()
