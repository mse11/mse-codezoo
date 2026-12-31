"""Whole sentences: making the model (sentences.py) without the real one or the internet, and
the browser side (web/whisper/) in Node."""

import hashlib
import json
import re
import shutil
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path

import pytest
from click.testing import CliRunner
from mse_voicekit import model, sentences
from mse_voicekit.cli import main
from mse_voicekit.server import make_server

TOKENIZER = {
    "model": {"type": "BPE", "vocab": {"a": 0}, "merges": []},
    "added_tokens": [
        {"id": 7, "content": "<|endoftext|>"},
        {"id": 8, "content": "<|startoftranscript|>"},
        {"id": 9, "content": "<|notimestamps|>"},
    ],
}


def test_every_language_comes_from_fixed_files():
    for language in sentences.LANGUAGES.values():
        for source in (language.encoder, language.decoder, language.tokenizer, language.weights):
            if source is None:
                continue
            assert re.fullmatch(r"[0-9a-f]{40}", source.revision)
            assert re.fullmatch(r"[0-9a-f]{64}", source.sha256) and source.size > 0
            assert source.url.startswith(f"https://huggingface.co/{source.repo}/resolve/")
        assert set(language.ready) == {"encoder.onnx", "decoder.onnx"}


def test_the_slovak_weights_have_a_place_in_both_halves():
    plan = json.loads(sentences.MAP.read_text("utf-8"))
    assert {part: len(names) for part, names in plan.items()} == {"encoder": 97, "decoder": 148}
    own = [name for part in plan.values() for name, _ in part.values()]
    assert len(own) == len(set(own))  # each of the model's own weights goes to one place


def test_safetensors_are_read_without_the_safetensors_package(tmp_path):
    np = pytest.importorskip("numpy")
    a = np.arange(6, dtype=np.float32).reshape(2, 3)
    header = json.dumps(
        {"__metadata__": {}, "a": {"dtype": "F32", "shape": [2, 3], "data_offsets": [0, 24]}}
    ).encode()
    path = tmp_path / "w.safetensors"
    path.write_bytes(len(header).to_bytes(8, "little") + header + a.tobytes())
    assert (sentences.read_safetensors(path)["a"] == a).all()


def test_the_encoder_takes_a_sound_shorter_than_30_seconds_and_gets_its_weights():
    onnx = pytest.importorskip("onnx")
    np = pytest.importorskip("numpy")
    ort = pytest.importorskip("onnxruntime")
    from onnx import TensorProto, helper, numpy_helper

    # as in Whisper: one sound at a time, its frames, the numbers of each
    table = np.zeros((10, 2), dtype=np.float32)
    graph = helper.make_graph(
        [helper.make_node("Add", ["x", "embed_positions.weight"], ["y"])],
        "small",
        [helper.make_tensor_value_info("x", TensorProto.FLOAT, [1, "frames", 2])],
        [helper.make_tensor_value_info("y", TensorProto.FLOAT, [1, "frames", 2])],
        [numpy_helper.from_array(table, "embed_positions.weight")],
    )
    small = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    own = {"model.positions": np.arange(20, dtype=np.float32).reshape(2, 10)}
    assert sentences.put_weights(small, own, {"embed_positions.weight": ["model.positions", True]})
    sentences.shorten(small)
    onnx.checker.check_model(small)
    run = ort.InferenceSession(small.SerializeToString())
    (out,) = run.run(None, {"x": np.ones((1, 3, 2), dtype=np.float32)})
    assert out.tolist() == [[[1, 11], [2, 12], [3, 13]]]  # the first 3 positions only, transposed


def test_weights_that_do_not_fit_are_refused():
    pytest.importorskip("onnx")
    np = pytest.importorskip("numpy")
    from onnx import helper, numpy_helper

    init = numpy_helper.from_array(np.zeros((2, 2), dtype=np.float32), "w")
    small = helper.make_model(helper.make_graph([], "g", [], [], [init]))
    with pytest.raises(model.DownloadError, match="doesn't fit"):
        sentences.put_weights(small, {"m": np.zeros((3, 2))}, {"w": ["m", False]})
    with pytest.raises(model.DownloadError, match="only 0 of 1"):
        sentences.put_weights(small, {}, {"x": ["m", False]})


@pytest.fixture
def small_language(monkeypatch, tmp_path):
    """A pretend language whose ready-made files are in a folder, no onnx, no internet."""
    monkeypatch.setenv("MSE_VOICEKIT_HOME", str(tmp_path / "home"))
    monkeypatch.setattr(model, "FILES", ())
    for name in ("numpy", "onnx", "onnxruntime"):
        monkeypatch.setitem(sys.modules, name, None)  # as if mse-voicekit[sentences] weren't there

    def no_internet(url, target):
        raise OSError("offline")

    monkeypatch.setattr(sentences.urllib.request, "urlretrieve", no_internet)
    source = tmp_path / "copy"
    source.mkdir()
    files = {"tokenizer.json": json.dumps(TOKENIZER).encode(), "x-encoder.onnx": b"enc"}
    files["x-decoder.onnx"] = b"decoder"
    for name, data in files.items():
        (source / name).write_bytes(data)

    def hashed(name):
        return len(files[name]), hashlib.sha256(files[name]).hexdigest()

    fake = sentences.Source("someone/model", "0" * 40, "x.onnx", 1, "0" * 64)
    language = sentences.Language(
        model="a small model",
        license="MIT",
        encoder=fake,
        decoder=fake,
        tokenizer=sentences.Source(
            "someone/model", "0" * 40, "tokenizer.json", *hashed("tokenizer.json")
        ),
        prefix=("<|startoftranscript|>", "<|notimestamps|>"),
        ready={"encoder.onnx": hashed("x-encoder.onnx"), "decoder.onnx": hashed("x-decoder.onnx")},
    )
    monkeypatch.setitem(sentences.LANGUAGES, "x", language)
    # the command line took its choices when it was loaded
    option = next(p for p in main.commands["download"].params if p.name == "languages")
    monkeypatch.setattr(option.type, "choices", (*option.type.choices, "x"))
    return source


def test_without_onnx_the_ready_made_files_are_taken(small_language):
    runner = CliRunner()
    result = runner.invoke(main, ["download", "--from", str(small_language), "--sentences", "x"])
    assert result.exit_code == 0, result.output
    assert "fetching ready-made files" in result.output
    assert sentences.ready("x")
    manifest = json.loads((sentences.folder("x") / "manifest.json").read_text("utf-8"))
    assert manifest["special"] == {
        "<|startoftranscript|>": 8,
        "<|notimestamps|>": 9,
        "<|endoftext|>": 7,
    }
    assert set(manifest["files"]) == {"encoder.onnx", "decoder.onnx", "tokenizer.json"}
    assert not [p for p in sentences.folder("x").iterdir() if p.name.startswith("x-")]
    again = runner.invoke(main, ["download", "--sentences", "x"])  # no internet needed now
    assert again.exit_code == 0, again.output


def test_a_language_that_cannot_be_made_is_told_how_to_fix_it(small_language):
    (small_language / "x-decoder.onnx").unlink()
    result = CliRunner().invoke(
        main, ["download", "--from", str(small_language), "--sentences", "x"]
    )
    assert result.exit_code == 1 and "mse-voicekit[sentences]" in result.output
    assert not sentences.ready("x")


def test_only_known_languages_can_be_asked_for():
    result = CliRunner().invoke(main, ["download", "--sentences", "xx"])
    assert result.exit_code == 2 and "'xx' is not one of" in result.output
    with pytest.raises(model.DownloadError, match="no sentence model"):
        sentences.prepare("xx", print)


def test_the_page_gets_the_sentence_model(small_language):
    sentences.prepare("x", lambda text: None, small_language)
    server = make_server(0, None)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        address = f"http://127.0.0.1:{server.server_address[1]}"
        with urllib.request.urlopen(f"{address}/sentences/x/manifest.json") as answer:
            assert json.load(answer)["files"]["encoder.onnx"]["size"] == 3
        with urllib.request.urlopen(f"{address}/whisper/worker.js") as answer:
            assert answer.headers["Content-Type"] == "text/javascript"
    finally:
        server.shutdown()
        server.server_close()


@pytest.fixture(scope="module")
def browser():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    script = Path(__file__).parent / "whisper.mjs"
    done = subprocess.run([node, str(script)], capture_output=True, encoding="utf-8", timeout=60)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_sentences_become_tokens_as_whisper_writes_them(browser):
    # a capital letter and a full stop; a word's tokens are the same wherever it is
    assert browser["written"] == browser["joined"]
    assert browser["unknown"] == "the tokenizer has no piece"
    assert browser["special"] == 7


def test_a_free_text_is_read_back_and_tidied(browser):
    assert browser["read"] == " Krok 3 krok."  # the end token has no text
    assert browser["tidy"] == [
        "Dobré ráno",
        "zlatý kľúč",  # the model says a short text again and again
        "vlaty kľúč",
        "Ako sa máš?",
        "hop hop",  # meant
        "pozor, strom",
        "",
    ]


def test_the_tree_holds_every_sentence_once(browser):
    assert browser["tree"] == {"first": 2, "ends": 3, "meanings": ["a", "b"]}


def test_short_sentences_do_not_win_by_being_short(browser):
    assert browser["ranked"]["meaning"] == "long"
    assert browser["ranked"]["margin"] > 0
    assert browser["alone"]["margin"] == 99  # nothing else it could mean
    assert browser["none"] == {"meaning": None, "text": "", "margin": 0, "fit": None, "top": []}


def test_a_noise_is_not_a_sentence(browser):
    """One of the allowed sentences always fits best, for a cough too ("krok"): whether somebody
    spoke, and said one of them, is asked first."""
    assert browser["heard"] == {
        "sentence": "sentence",
        "hiss": "noise",
        "soft": "sentence",
        "breath": "noise",
        "other": "unclear",
        "nothing": "unclear",
        "easy": "sentence",
        "easyTalk": "unclear",
        "english": "sentence",
        "englishHiss": "unclear",
    }


def test_a_tap_or_a_faint_sound_is_no_voice(browser):
    assert browser["level"] == {"tap": 0, "faint": 0, "soft": 1}


def test_the_best_three_meanings_show_why_one_was_chosen(browser):
    """For a debug view: each meaning once, the winner first, the others how far behind."""
    top = browser["ranked"]["top"]
    assert [one["meaning"] for one in top] == ["long", "short"]
    assert top[0]["behind"] == 0
    assert top[1]["behind"] == browser["ranked"]["margin"]
    assert [one["text"] for one in browser["alone"]["top"]] == ["a"]  # "b" means the same


def test_hands_free_lets_a_sentence_be_longer_than_a_word(browser):
    assert browser["word"] == []  # 4 s is talking, not a word
    # 4 s, with the moment before it and the pause after it
    assert len(browser["sentence"]) == 1 and 4.5 < browser["sentence"][0] < 5.5
    assert browser["pause"] == [1, 2]  # a short pause cuts words apart, not a sentence
