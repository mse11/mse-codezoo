"""Tutorial videos: a level solved on the screen, with a narrator (``codezoo tutorial``).

A tutorial is a script, ``content/tutorials/<level>.json``: steps that say something,
point at something, click, drag a block from the Blocks bar, change a number in a block,
or wait for a run to end. Each spoken line is in every language the video is made in::

    {"level": "m02-l04", "steps": [
      {"say": {"sk": "Skúsme ho spustiť.", "en": "Let's run it."}, "click": {"button": "run"}},
      {"wait": "run"},
      {"say": "@goal"}                      # the level's own goal, as the page says it
    ]}

A step's action happens while its line is spoken, and the next step starts once both are
done. Targets are described in ``web/tutor.js`` (``locate``).

Recording: CodeZoo's own server runs in a thread (with a throwaway data folder: nothing is
saved to anyone's progress), a browser opens the level with ``?tutor`` and the real mouse
moves along curved, eased paths, so Blockly drags and drops as for a child. The narrator
is the page's own Piper voice; its sound is made before recording starts, laid on a
timeline as the steps happen, and joined with the silent video by ffmpeg. Subtitles (.srt)
come with it.

Needs the ``tutorial`` extra (``uv sync --extra tutorial``): Playwright and imageio-ffmpeg.
The browser is the installed Chrome or Edge, else Playwright's own Chromium
(``playwright install chromium``).
"""

from __future__ import annotations

import array
import base64
import io
import json
import math
import random
import shutil
import subprocess
import tempfile
import threading
import time
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

from mse_codezoo import tutorial_settings as look

TUTORIALS_DIR = Path(__file__).parent / "content" / "tutorials"
ACTIONS = ("point", "click", "drag", "edit")
GAP = 0.35  # seconds of quiet after each spoken line
LEAD_IN = 1.0  # seconds before the first step, and after the last


class TutorialError(Exception):
    pass


@dataclass
class Clip:
    text: str
    wav: bytes
    rate: int
    samples: array.array
    start: float = 0.0  # seconds from the start of the video

    @property
    def duration(self) -> float:
        return len(self.samples) / self.rate


def tutorial_path(level_id: str) -> Path:
    return TUTORIALS_DIR / f"{level_id}.json"


def available() -> list[str]:
    return sorted(p.stem for p in TUTORIALS_DIR.glob("*.json"))


def load_tutorial(level_id: str) -> dict[str, Any]:
    path = tutorial_path(level_id)
    if not path.is_file():
        known = ", ".join(available()) or "none yet"
        raise TutorialError(f"No tutorial for {level_id} (looked for {path}). Tutorials: {known}")
    script = json.loads(path.read_text(encoding="utf-8"))
    if script.get("level") != level_id:
        raise TutorialError(f"{path.name} is for level {script.get('level')!r}, not {level_id!r}")
    try:
        look.resolve(script.get("settings", {}))
    except look.SettingError as exc:
        raise TutorialError(f"{path.name}: {exc}") from None
    for number, step in enumerate(script.get("steps", []), 1):
        keys = set(step) - {"say", "value", "wait", "pause", *ACTIONS}
        if keys:
            raise TutorialError(f"step {number}: unknown keys {sorted(keys)}")
        if sum(key in step for key in ACTIONS) > 1:
            raise TutorialError(f"step {number}: one action per step ({', '.join(ACTIONS)})")
        if "drag" in step and not {"from", "to"} <= set(step["drag"]):
            raise TutorialError(f"step {number}: drag needs 'from' and 'to'")
        if "edit" in step and "value" not in step:
            raise TutorialError(f"step {number}: edit needs 'value'")
    return script


def line_for(step: dict[str, Any], lang: str, number: int) -> str | None:
    say = step.get("say")
    if say is None or isinstance(say, str):
        return say
    if lang not in say:
        raise TutorialError(f"step {number} has no {lang!r} text (it has {sorted(say)})")
    return say[lang]


# --- sound ----------------------------------------------------------------------------


def read_wav(data: bytes) -> tuple[int, array.array]:
    with wave.open(io.BytesIO(data)) as sound:
        if sound.getsampwidth() != 2 or sound.getnchannels() != 1:
            raise TutorialError("the voice gave a sound that is not 16-bit mono")
        samples = array.array("h", sound.readframes(sound.getnframes()))
        return sound.getframerate(), samples


def mix(clips: list[Clip], length: float, rate: int) -> bytes:
    """One WAV, `length` seconds long, with each clip at its start."""
    total = array.array("i", bytes(4 * math.ceil(length * rate)))
    for clip in clips:
        at = round(clip.start * rate)
        for i, value in enumerate(clip.samples[: max(0, len(total) - at)]):
            total[at + i] += value
    out = array.array("h", (max(-32768, min(32767, v)) for v in total))
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as sound:
        sound.setnchannels(1)
        sound.setsampwidth(2)
        sound.setframerate(rate)
        sound.writeframes(out.tobytes())
    return buffer.getvalue()


def srt(clips: list[Clip], offset: float) -> str:
    def stamp(seconds: float) -> str:
        ms = max(0, round(seconds * 1000))
        return f"{ms // 3_600_000:02}:{ms // 60_000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"

    return "\n".join(
        f"{n}\n{stamp(c.start - offset)} --> {stamp(c.start - offset + c.duration)}\n{c.text}\n"
        for n, c in enumerate(clips, 1)
    )


# --- the mouse, moved like a hand -----------------------------------------------------


class Hand:
    def __init__(self, page: Any, seed: int) -> None:
        self.page = page
        self.random = random.Random(seed)
        self.x, self.y = 640.0, 400.0

    def move(self, x: float, y: float, speed: float = 1.0) -> None:
        """A curved, eased path, quicker for short distances, like a hand on a mouse."""
        distance = math.hypot(x - self.x, y - self.y)
        if distance < 1:
            return
        seconds = (0.25 + 0.55 * min(1.0, distance / 900)) / speed
        steps = max(8, int(seconds * 60))
        # the curve bends a little to one side of the straight line
        bend = self.random.uniform(-0.18, 0.18) * distance
        nx, ny = -(y - self.y) / distance, (x - self.x) / distance
        cx = (self.x + x) / 2 + nx * bend
        cy = (self.y + y) / 2 + ny * bend
        x0, y0 = self.x, self.y
        for i in range(1, steps + 1):
            s = i / steps
            t = s * s * (3 - 2 * s)  # ease in and out
            px = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x
            py = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y
            self.page.mouse.move(px, py)
            time.sleep(seconds / steps)
        self.x, self.y = x, y

    def spot(self, box: dict[str, float], where: str = "center") -> tuple[float, float]:
        jitter = lambda span: self.random.uniform(-0.08, 0.08) * span  # noqa: E731
        if where == "grab":  # a block's left end, where the hand picks it up
            return box["x"] + min(18, box["w"] / 3), box["y"] + min(14, box["h"] / 2)
        if where == "point":  # beside the thing, not over its words
            return box["x"] + min(box["w"] * 0.25, 60) + jitter(20), box["y"] + box["h"] * 0.55
        x, y = box["x"] + box["w"] / 2, box["y"] + box["h"] / 2
        return x + jitter(box["w"]), y + jitter(box["h"])

    def click(self, x: float, y: float) -> None:
        self.move(x, y)
        time.sleep(0.15)
        self.page.mouse.down()
        time.sleep(0.08)
        self.page.mouse.up()

    def drag(self, start: tuple[float, float], end: tuple[float, float]) -> None:
        self.move(*start)
        time.sleep(0.2)
        self.page.mouse.down()
        time.sleep(0.12)
        self.move(start[0] + 12, start[1] + 6, speed=3)  # past Blockly's drag radius
        self.move(*end, speed=0.8)
        time.sleep(0.25)
        self.page.mouse.up()


# --- recording ------------------------------------------------------------------------


def _launch(playwright: Any, headed: bool) -> Any:
    args = ["--autoplay-policy=no-user-gesture-required", "--hide-scrollbars"]
    problems = []
    for channel in ("chrome", "msedge", None):
        try:
            return playwright.chromium.launch(channel=channel, headless=not headed, args=args)
        except Exception as exc:  # noqa: BLE001 - try the next browser
            problems.append(f"{channel or 'chromium'}: {str(exc).splitlines()[0]}")
    raise TutorialError(
        "No browser to record with. Install Chrome, or run `playwright install chromium`.\n"
        + "\n".join(problems)
    )


def _ffmpeg() -> str:
    try:
        import imageio_ffmpeg
    except ImportError:
        found = shutil.which("ffmpeg")
        if found:
            return found
        raise TutorialError(
            "ffmpeg is missing: `uv sync --extra tutorial`, or install ffmpeg"
        ) from None
    return imageio_ffmpeg.get_ffmpeg_exe()


def record(
    level_id: str,
    lang: str,
    out: Path,
    *,
    headed: bool = False,
    settings: tuple[dict[str, Any], ...] = (),
    seed: int = 1,
    log=print,
) -> Path:
    """Record the tutorial of `level_id` in `lang` as an MP4 (and .srt) at `out`.

    `settings`: layers of visual settings (tutorial_settings.py) over the script's own, the
    last one winning (a config file, then --set).
    """
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        raise TutorialError("Playwright is missing: `uv sync --extra tutorial`") from None
    from mse_codezoo.profiles import ProfileStore
    from mse_codezoo.server import CodeZooServer

    script = load_tutorial(level_id)
    steps = script["steps"]
    try:
        values = look.resolve(script.get("settings", {}), *settings)
    except look.SettingError as exc:
        raise TutorialError(str(exc)) from None
    storage, params, size = look.page_setup(values)
    ffmpeg = _ffmpeg()
    work = Path(tempfile.mkdtemp(prefix="codezoo-tutorial-"))
    server = CodeZooServer("127.0.0.1", 0, store=ProfileStore(work / "data"), natural_voices=True)
    threading.Thread(target=server.serve_forever, name="tutorial-server", daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = _launch(playwright, headed)
            # the page's own size grows with the window (style.css); a video is never
            # sharper than the window, so the window is the video's size
            context = browser.new_context(
                viewport={"width": size[0], "height": size[1]},
                record_video_dir=str(work / "video"),
                record_video_size={"width": size[0], "height": size[1]},
            )
            # the settings are in the browser before the page reads them; only on the
            # first load, so the page may change them while it records
            context.add_init_script(
                "if (!sessionStorage.getItem('cz-tutor')) {"
                "  sessionStorage.setItem('cz-tutor', '1');"
                f"  const settings = {json.dumps(storage)};"
                "  for (const [k, v] of Object.entries(settings)) localStorage.setItem(k, v);"
                "}"
            )
            page = context.new_page()
            video_zero = time.monotonic()  # the video starts with the page
            query = urlencode({"lang": lang, "tutor": 1, **params})
            page.goto(f"{server.url}/?{query}#{level_id}")
            page.wait_for_function("window.__tutor && window.__tutor.ready()", timeout=60_000)
            if page.evaluate("__tutor.level()") != level_id:
                raise TutorialError(f"the page opened {page.evaluate('__tutor.level()')}")

            # every line spoken before recording starts, so the voice never makes us wait
            clips: dict[int, Clip] = {}
            for number, step in enumerate(steps, 1):
                text = line_for(step, lang, number)
                if text == "@goal":
                    text = page.evaluate("__tutor.goal()")
                if text:
                    data = page.evaluate("(text) => __tutor.voice(text)", text)
                    if data is None:
                        raise TutorialError(
                            f"no natural voice for {lang!r}: run `codezoo voices download`"
                        )
                    wav = base64.b64decode(data)
                    rate, samples = read_wav(wav)
                    clips[number] = Clip(text, wav, rate, samples)
            log(f"Narration ready: {len(clips)} lines. Recording {level_id} ({lang})...")

            hand = Hand(page, seed)
            page.mouse.move(hand.x, hand.y)
            time.sleep(1.2)  # the stage settles in
            begin = time.monotonic() - video_zero
            time.sleep(LEAD_IN)
            for number, step in enumerate(steps, 1):
                clip = clips.get(number)
                if clip:
                    clip.start = time.monotonic() - video_zero
                    if headed:
                        page.evaluate("(b) => __tutor.play(b)", base64.b64encode(clip.wav).decode())
                acted = time.monotonic()
                _act(page, hand, step, number)
                if clip:
                    left = clip.duration - (time.monotonic() - acted) + GAP
                    if left > 0:
                        time.sleep(left)
                if "wait" in step:
                    _wait(page, step["wait"], number)
                if "pause" in step:
                    time.sleep(float(step["pause"]))
            time.sleep(LEAD_IN)
            end = time.monotonic() - video_zero
            video = page.video.path() if page.video else None
            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    if not video:
        raise TutorialError("the browser recorded no video")

    played = list(clips.values())
    rate = played[0].rate if played else 22050
    for clip in played:
        clip.start -= begin
    narration = work / "narration.wav"
    narration.write_bytes(mix(played, end - begin, rate))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.with_suffix(".srt").write_text(srt(played, 0.0), encoding="utf-8")
    command = [
        ffmpeg, "-y", "-loglevel", "error",
        "-ss", f"{begin:.3f}", "-i", str(video), "-i", str(narration),
        "-t", f"{end - begin:.3f}", "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        "-r", "30", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out),
    ]  # fmt: skip
    done = subprocess.run(command, capture_output=True, text=True)
    if done.returncode:
        raise TutorialError(f"ffmpeg failed: {done.stderr.strip()}")
    shutil.rmtree(work, ignore_errors=True)
    return out


def _act(page: Any, hand: Hand, step: dict[str, Any], number: int) -> None:
    locate = lambda target: page.evaluate("(t) => __tutor.locate(t)", target)  # noqa: E731
    try:
        if "point" in step:
            hand.move(*hand.spot(locate(step["point"]), "point"))
        elif "click" in step:
            hand.click(*hand.spot(locate(step["click"])))
        elif "edit" in step:
            hand.click(*hand.spot(locate(step["edit"])))
            page.wait_for_selector(".blocklyHtmlInput", state="visible", timeout=5000)
            time.sleep(0.3)
            page.keyboard.press("Control+A")
            page.keyboard.type(str(step["value"]), delay=140)
            time.sleep(0.35)
            page.keyboard.press("Enter")
            time.sleep(0.4)
        elif "drag" in step:
            source = locate(step["drag"]["from"])
            grab = hand.spot(source, "grab")
            target = locate(step["drag"]["to"])
            # the block lands with its top left where the target's is: keep the hand's
            # place on the block
            drop = (target["x"] + grab[0] - source["x"], target["y"] + grab[1] - source["y"] + 2)
            hand.drag(grab, drop)
            time.sleep(0.3)
    except TutorialError:
        raise
    except Exception as exc:  # noqa: BLE001 - say which step broke
        what = json.dumps(step, ensure_ascii=False)
        raise TutorialError(f"step {number} ({what}): {exc}") from exc


def _wait(page: Any, what: str, number: int) -> None:
    if what != "run":
        raise TutorialError(f"step {number}: can only wait for 'run', not {what!r}")
    time.sleep(0.3)
    page.wait_for_function("!window.__tutor.running()", timeout=120_000, polling=100)
