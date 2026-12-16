"""Natural voices (voice.py, web/neural-voice.js, web/tts-worker.js): the server hands Piper
voice files to the page, and the browser speaks with them itself."""

import json
import re
import shutil
import subprocess
import threading
import urllib.error
import urllib.request
from pathlib import Path

import pytest

from mse_codezoo import voice, webbuild
from mse_codezoo.profiles import ProfileStore
from mse_codezoo.server import CodeZooServer
from tests.test_server import get_json

WEB = Path(__file__).parents[1] / "mse_codezoo" / "web"
ENGINE = Path(__file__).parent / "js" / "tts_engine.mjs"


def touch_voice(folder, name, config=True):
    (folder / f"{name}.onnx").write_bytes(b"model")
    if config:
        (folder / f"{name}.onnx.json").write_text('{"audio": {"sample_rate": 22050}}')


def test_voice_files_pick_a_voice_per_language(tmp_path):
    touch_voice(tmp_path, "sk_SK-lili-medium")
    touch_voice(tmp_path, "en_US-lessac-medium")
    touch_voice(tmp_path, "en_GB-alan-low")  # a second English voice: the first by name wins
    touch_voice(tmp_path, "de_DE-thorsten-medium", config=False)  # no config: unusable
    touch_voice(tmp_path, "notes about voices")  # not a voice's name
    found = voice.voice_files(tmp_path)
    assert sorted(found) == ["en", "sk"]
    assert found["sk"].name == "sk_SK-lili-medium.onnx"
    assert found["en"].name == "en_GB-alan-low.onnx"


def test_no_voices_folder_means_no_voices(monkeypatch, tmp_path):
    assert voice.voice_files(tmp_path / "missing") == {}
    monkeypatch.setattr(voice, "voices_dir", lambda: tmp_path / "missing")
    assert voice.available() == {"engine": None, "langs": [], "voices": {}, "models": {}}


@pytest.fixture
def voices(monkeypatch, tmp_path):
    folder = tmp_path / "voices"
    folder.mkdir()
    touch_voice(folder, "sk_SK-lili-medium")
    (folder / "sk_SK-lili-medium.MODEL_CARD.txt").write_text("card")
    (folder / "secret.txt").write_text("not for the page")
    monkeypatch.setattr(voice, "voices_dir", lambda: folder)
    return folder


def test_the_page_learns_where_the_voices_are(voices):
    assert voice.available() == {
        "engine": "browser",
        "langs": ["sk"],
        "voices": {"sk": "sk_SK-lili-medium"},
        "models": {
            "sk": {
                "model": "voice-models/sk_SK-lili-medium.onnx",
                "config": "voice-models/sk_SK-lili-medium.onnx.json",
            }
        },
    }


def test_only_a_voices_own_two_files_are_handed_out(voices):
    assert voice.model_file("sk_SK-lili-medium.onnx") == voices / "sk_SK-lili-medium.onnx"
    assert voice.model_file("sk_SK-lili-medium.onnx.json") == voices / "sk_SK-lili-medium.onnx.json"
    for name in ("secret.txt", "sk_SK-lili-medium.MODEL_CARD.txt", "../voices/secret.txt", ""):
        assert voice.model_file(name) is None


@pytest.fixture
def server_url(voices, tmp_path):
    server = CodeZooServer("127.0.0.1", 0, store=ProfileStore(tmp_path / "home"))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()
    server.server_close()


def fetch(url):
    try:
        with urllib.request.urlopen(url, timeout=10) as response:
            return response.status, response.headers.get("Content-Type"), response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, None, b""


def test_the_server_hands_the_voice_to_the_page(server_url):
    status, info = get_json(server_url, "/api/voice")
    assert status == 200 and info["langs"] == ["sk"] and info["engine"] == "browser"
    status, kind, body = fetch(f"{server_url}/{info['models']['sk']['model']}")
    assert status == 200 and kind == "application/octet-stream" and body == b"model"
    status, kind, body = fetch(f"{server_url}/{info['models']['sk']['config']}")
    assert status == 200 and kind.startswith("application/json") and json.loads(body)["audio"]
    for path in ("secret.txt", "sk_SK-lili-medium.MODEL_CARD.txt", "..%2Fsecret.txt"):
        assert fetch(f"{server_url}/voice-models/{path}")[0] == 404
    # the server no longer speaks itself: the page does
    status, _ = get_json(server_url, "/api/speak", {"text": "Ahoj", "lang": "sk"})
    assert status == 404


def test_the_engine_ships_and_the_offline_build_leaves_it_out():
    for name in (
        "ort.wasm.min.js",
        "ort-wasm-simd-threaded.js",
        "ort-wasm-simd-threaded.wasm",
        "LICENSE",
    ):
        assert (WEB / "vendor" / "onnxruntime" / name).is_file(), name
    for name in ("piper_phonemize.js", "piper_phonemize.wasm", "piper_phonemize.data", "COPYING"):
        assert (WEB / "vendor" / "piper-phonemize" / name).is_file(), name
    # the offline build copies web/ with these left out (webbuild.build's copytree)
    skipped = shutil.ignore_patterns(*webbuild.WEB_SKIP)
    vendor = ["blockly", "onnxruntime", "piper-phonemize", "three"]
    assert skipped(str(WEB / "vendor"), vendor) == {"onnxruntime", "piper-phonemize"}
    assert not skipped(str(WEB), ["neural-voice.js", "tts-worker.js"])  # the page still loads


def test_speech_reaches_only_codezoos_own_files():
    """The voice is spoken on the device from files of CodeZoo's own server: no address
    outside it, and the worker loads the engine from vendor/."""
    worker = (WEB / "tts-worker.js").read_text(encoding="utf-8")
    neural = (WEB / "neural-voice.js").read_text(encoding="utf-8")
    assert 'from "./phonemizer.js"' in worker
    assert not re.search(r"https?://", worker) and not re.search(r"https?://", neural)
    assert 'from "./vendor/onnxruntime/ort.wasm.min.js"' in worker
    assert 'new URL("./vendor/", import.meta.url)' in worker


@pytest.fixture(scope="module")
def engine():
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is not installed")
    found = voice.voice_files()
    args = [node, str(ENGINE)]
    if "sk" in found:
        args.append(str(found["sk"]))  # a real voice on this computer: speak with it too
    result = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", timeout=300)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_the_vendored_phonemizer_reads_slovak_and_english(engine):
    assert engine["sk"]["phonemes"][:4] == ["m", "ɲ", "ˈ", "a"]  # Mňam
    assert "ɹ" in engine["en"]["phonemes"]  # programmer
    assert engine["again"] == engine["sk"]  # one loaded phonemizer serves sentence after sentence


def test_the_voice_does_not_wear_out(engine):
    """One phonemizer's memory is full after about 100 short sentences, or 15 very long ones;
    web/phonemizer.js starts a new one in time, so the natural voice goes on."""
    many = engine["many"]
    assert many["short"] == many["english"] == 400
    assert many["long"] == 60 and many["veryLong"] == 8
    assert many["started"] == 32  # every 25 sentences, not for each one


def test_a_broken_phonemizer_is_replaced(engine):
    assert engine["broken"] == [["said"], ["said"]]
    assert engine["hopeless"] == "no"  # it doesn't try for ever


def test_a_voice_speaks_in_the_browser_engine(engine):
    if "speech" not in engine:
        pytest.skip("no Slovak voice in the voices folder of this computer")
    speech = engine["speech"]
    assert speech["seconds"] > 0.5 and 0.05 < speech["loudest"] <= 1.0


def test_the_engine_is_served_as_the_browser_needs(server_url):
    """Module workers and imports run only scripts served as JavaScript."""
    status, kind, _ = fetch(f"{server_url}/vendor/onnxruntime/ort.wasm.min.js")
    assert status == 200 and kind.startswith("text/javascript")
    status, kind, _ = fetch(f"{server_url}/tts-worker.js")
    assert status == 200 and kind.startswith("text/javascript")
    status, kind, _ = fetch(f"{server_url}/vendor/onnxruntime/ort-wasm-simd-threaded.wasm")
    assert status == 200 and kind == "application/wasm"


def test_a_device_that_has_the_voice_gets_not_modified(server_url):
    """Over the classroom hub (plain http) a tablet can't use Cache Storage: its browser
    keeps the 60 MB voice itself and the server answers "not modified" when it asks again."""
    url = f"{server_url}/voice-models/sk_SK-lili-medium.onnx"
    with urllib.request.urlopen(url, timeout=10) as response:
        modified = response.headers["Last-Modified"]
        assert modified and response.read() == b"model"
    again = urllib.request.Request(url, headers={"If-Modified-Since": modified})
    with pytest.raises(urllib.error.HTTPError) as answer:
        urllib.request.urlopen(again, timeout=10)
    assert answer.value.code == 304
    old = urllib.request.Request(
        url, headers={"If-Modified-Since": "Mon, 01 Jan 2001 00:00:00 GMT"}
    )
    with urllib.request.urlopen(old, timeout=10) as response:
        assert response.status == 200 and response.read() == b"model"


def test_device_voice_turns_the_natural_voices_off(voices, tmp_path):
    """codezoo serve --device-voice (and the classroom hub's): no natural voice is offered,
    so every device reads aloud with its own, even one that has the voice in its cache."""
    server = CodeZooServer(
        "127.0.0.1", 0, store=ProfileStore(tmp_path / "home"), natural_voices=False
    )
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        status, info = get_json(url, "/api/voice")
        assert status == 200
        assert info == {"engine": None, "langs": [], "voices": {}, "models": {}}
        assert fetch(f"{url}/voice-models/sk_SK-lili-medium.onnx")[0] == 404
    finally:
        server.shutdown()
        server.server_close()


def test_the_commands_take_device_voice_and_say_which_voice_reads(voices):
    from click.testing import CliRunner

    from mse_codezoo import cli

    for command in (["serve"], ["class", "serve"], ["teacher"]):
        result = CliRunner().invoke(cli.main, [*command, "--help"])
        assert "--device-voice" in result.output, command
    assert cli._voices_line(True) == "Voices: each device's own (--device-voice)"
    assert "natural, in the browser (sk sk_SK-lili-medium)" in cli._voices_line(False)


def test_the_classroom_hub_gives_the_tablets_the_teachers_voices(voices, tmp_path):
    """Teacher mode: the teacher's computer is the server, so the tablets get the natural
    voice from it over the classroom network, with the class code, and speak with it in
    their own browsers. Nothing is installed on a tablet, nothing comes from the internet."""
    from mse_codezoo.classes import ClassStore
    from mse_codezoo.hub import Hub
    from tests.test_phase5_classroom import call

    store = ClassStore(tmp_path / "classes")
    info = store.create("Saturday club", "workshop")
    hub = Hub(store, info.id, base_url="http://192.168.1.20:8765/")
    server = CodeZooServer("127.0.0.1", 0, hub=hub)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        status, listed = call(base, "/api/voice", code=hub.code)
        assert status == 200 and listed["langs"] == ["sk"]
        status, _, body = fetch(f"{base}/{listed['models']['sk']['model']}")
        assert status == 200 and body == b"model"
    finally:
        server.shutdown()
        server.server_close()


# --- fetching the voices (no network: a stand-in answers) -----------------------------------


def tiny_download(content=b"MODEL", config=b'{"audio": {}}'):
    import hashlib

    md5 = lambda data: hashlib.md5(data).hexdigest()  # noqa: E731, S324
    files = {"card": b"card", "config": config, "model": content}
    sizes = {key: (len(data), md5(data)) for key, data in files.items()}
    return voice._download("sk", "sk_SK-test-medium", "sk/test/", sizes, "credit"), files


class Network:
    """Answers like the voice repository, from a dict of path -> bytes; counts the asks."""

    def __init__(self, answers):
        self.answers = answers
        self.asked = []

    def __call__(self, request, timeout=None):
        import io

        path = request.full_url.removeprefix(voice.REPOSITORY)
        self.asked.append((path, request.headers.get("User-agent")))
        if path not in self.answers:
            raise urllib.error.URLError("no network")
        return io.BytesIO(self.answers[path])


def test_a_voice_is_fetched_checked_and_only_then_appears(tmp_path):
    download, files = tiny_download()
    net = Network(
        {
            "sk/test/MODEL_CARD": files["card"],
            "sk/test/sk_SK-test-medium.onnx.json": files["config"],
            "sk/test/sk_SK-test-medium.onnx": files["model"],
        }
    )
    seen = []
    model = voice.download_voice(
        download, tmp_path, progress=lambda done, total: seen.append(done), opener=net
    )
    assert model == tmp_path / "sk_SK-test-medium.onnx" and model.read_bytes() == b"MODEL"
    assert voice.voice_files(tmp_path)["sk"] == model
    assert seen[-1] == download.size
    assert {agent for _path, agent in net.asked} == {"CodeZoo"}  # nothing about the user
    assert not list(tmp_path.glob("*.part"))
    # a second time: already there, nothing fetched
    net.asked.clear()
    voice.download_voice(download, tmp_path, opener=net)
    assert net.asked == []


def test_a_wrong_file_is_thrown_away_and_the_voice_stays_missing(tmp_path):
    download, files = tiny_download()
    net = Network(
        {
            "sk/test/MODEL_CARD": files["card"],
            "sk/test/sk_SK-test-medium.onnx.json": files["config"],
            "sk/test/sk_SK-test-medium.onnx": b"MODEX",  # same size, wrong bytes
        }
    )
    with pytest.raises(voice.DownloadError, match="not the expected"):
        voice.download_voice(download, tmp_path, opener=net)
    assert voice.voice_files(tmp_path) == {}  # the page keeps the device's voice
    assert not (tmp_path / "sk_SK-test-medium.onnx").exists() and not list(tmp_path.glob("*.part"))


def test_no_network_is_a_download_error(tmp_path):
    download, _ = tiny_download()
    with pytest.raises(voice.DownloadError):
        voice.download_voice(download, tmp_path, opener=Network({}))
    assert voice.voice_files(tmp_path) == {}


def test_a_language_that_has_a_voice_is_not_fetched_again(tmp_path):
    assert [d.lang for d in voice.missing_downloads(tmp_path)] == ["sk", "en"]
    touch_voice(tmp_path, "sk_SK-other-low")  # a grown-up's own choice for Slovak stays
    assert [d.lang for d in voice.missing_downloads(tmp_path)] == ["en"]


def test_the_pinned_voices_are_the_suggested_ones():
    names = {d.lang: d.name for d in voice.DOWNLOADS}
    assert names == {"sk": "sk_SK-lili-medium", "en": "en_US-ljspeech-medium"}
    assert voice.REPOSITORY.startswith("https://huggingface.co/rhasspy/piper-voices/resolve/")
    for d in voice.DOWNLOADS:
        assert [saved for saved, *_ in d.files][-1] == f"{d.name}.onnx"  # the model comes last
        assert d.size > 60_000_000


def test_the_first_start_fetches_missing_voices_unless_told_not_to(monkeypatch, tmp_path):
    from mse_codezoo import cli

    fetched = []
    monkeypatch.setattr(voice, "voices_dir", lambda: tmp_path)
    monkeypatch.setattr(voice, "download_voice", lambda d, *a, **k: fetched.append(d.name))
    cli._fetch_voices(device_voice=True, no_download=False)
    cli._fetch_voices(device_voice=False, no_download=True)
    assert fetched == []
    cli._fetch_voices(device_voice=False, no_download=False)
    import time

    for _ in range(50):  # it runs in the background
        if len(fetched) == 2:
            break
        time.sleep(0.05)
    assert fetched == ["sk_SK-lili-medium", "en_US-ljspeech-medium"]


# --- the offline build (codezoo build-web) --------------------------------------------------


def test_the_offline_site_carries_the_voices_and_their_engine(voices, tmp_path):
    site = tmp_path / "site"
    site.mkdir()
    assert webbuild.copy_voices(site) == ["sk_SK-lili-medium"]
    models = site / "voice-models"
    assert (models / "sk_SK-lili-medium.onnx").read_bytes() == b"model"
    assert (models / "sk_SK-lili-medium.onnx.json").is_file()
    assert (models / "sk_SK-lili-medium.MODEL_CARD.txt").read_text() == "card"  # its credit
    assert not (models / "secret.txt").exists()
    listing = json.loads((models / "index.json").read_text(encoding="utf-8"))
    # the same shape as the server's /api/voice, so the page reads either
    assert listing == voice.available()
    for name in ("ort-wasm-simd-threaded.wasm", "LICENSE"):
        assert (site / "vendor" / "onnxruntime" / name).is_file()
    for name in ("piper_phonemize.data", "COPYING"):
        assert (site / "vendor" / "piper-phonemize" / name).is_file()


def test_an_offline_site_without_voices_keeps_the_device_voice(monkeypatch, tmp_path):
    monkeypatch.setattr(voice, "voices_dir", lambda: tmp_path / "none")
    site = tmp_path / "site"
    site.mkdir()
    assert webbuild.copy_voices(site) == []
    assert not (site / "voice-models").exists() and not (site / "vendor").exists()


def test_visitors_are_not_made_to_preload_160_mb():
    """The service worker keeps the site on install, but the voices and their engine only
    when a device first speaks; and it keeps the voice worker's cache across updates."""
    for path in (
        "voice-models/sk_SK-lili-medium.onnx",
        "voice-models/index.json",
        "vendor/onnxruntime/ort-wasm-simd-threaded.wasm",
        "vendor/piper-phonemize/piper_phonemize.data",
    ):
        assert path.startswith(webbuild.NOT_PRELOADED), path
    for path in ("index.html", "speech.js", "tts-worker.js", "vendor/three/three.module.min.js"):
        assert not path.startswith(webbuild.NOT_PRELOADED), path
    worker = (WEB / "sw.template.js").read_text(encoding="utf-8")
    assert 'const VOICES = "codezoo-voices"' in worker and "!key.startsWith(VOICES)" in worker
    assert '"/voice-models/"' in worker  # stored once, by the voice worker
    tts = (WEB / "tts-worker.js").read_text(encoding="utf-8")
    assert 'const CACHE = "codezoo-voices-' in tts


def test_build_web_can_leave_the_voices_out():
    from click.testing import CliRunner

    from mse_codezoo import cli

    assert "--no-voices" in CliRunner().invoke(cli.main, ["build-web", "--help"]).output
