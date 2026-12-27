"""``codezoo build-web``: the offline browser version, as plain static files.

The page is the same web client as ``codezoo serve``; instead of a server, the engine runs
in the browser: Pyodide (CPython compiled to WebAssembly) loads in a web worker and calls
``server.dispatch()`` directly. A service worker keeps every file (and Pyodide) after the
first visit, so it then works with no network at all. Players' progress lives in the
browser (IndexedDB), never on a server. Standard library only.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import zipfile
from pathlib import Path

from mse_codezoo import __version__, extras, voice
from mse_codezoo.cards import cards_html
from mse_codezoo.i18n import LANGS, use_lang
from mse_codezoo.levels import (
    ANIMALS_DIR,
    ART_NAMES,
    animal_names,
    art_file,
    level_files,
    load_level,
)

PACKAGE = Path(__file__).parent
WEB_DIR = PACKAGE / "web"
PYODIDE_VERSION = "0.29.5"
PYODIDE_CDN = f"https://cdn.jsdelivr.net/pyodide/v{PYODIDE_VERSION}/full/"
SKIP = ("__pycache__", ".pyc")
# the teacher's screen needs a classroom hub (codezoo class serve); its CSS is shared
# the natural voice's engine (34 MB): copied into the site only with the voices (copy_voices)
VOICE_ENGINE = ("onnxruntime", "piper-phonemize")
WEB_SKIP = (*SKIP, "teacher.html", "teacher.js", *VOICE_ENGINE)
# what the service worker doesn't keep on install: the voices and their engine (about 160 MB)
# are kept the first time a device speaks, not by every visitor up front
NOT_PRELOADED = ("voice-models/", "plugins/", *(f"vendor/{name}/" for name in VOICE_ENGINE))
PAGES = ("index.html", "editor.html", "check.html", "game.html")
PYODIDE_FILES = (  # what the page needs from a Pyodide distribution (the npm package has them)
    "pyodide.js", "pyodide.mjs", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip",
    "pyodide-lock.json",
)  # fmt: skip


# "maskable": the tablet may cut the corners round, the drawing keeps clear of them
APP_ICONS = [
    {
        "src": f"icons/icon-{size}.png",
        "sizes": f"{size}x{size}",
        "type": "image/png",
        "purpose": use,
    }
    for size in (192, 512)
    for use in ("any", "maskable")
]


def engine_zip(target: Path) -> int:
    """The engine package (code, levels, animals, translations) as a zip for Pyodide.

    The animals' paintings stay out of it (the page loads them from animal-art/, see
    ``copy_art``); a pack with one says so in its pack.json instead, so the engine in the
    browser still knows the animal has a painting.
    """
    count = 0
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(PACKAGE.rglob("*")):
            relative = path.relative_to(PACKAGE)
            if path.is_dir() or relative.parts[0] == "web" or any(s in str(path) for s in SKIP):
                continue
            if path.parent.parent == ANIMALS_DIR and path.name in ART_NAMES:
                continue
            name = f"mse_codezoo/{relative.as_posix()}"
            found = art_file(path.parent) if path.name == "pack.json" else None
            if path.parent.parent == ANIMALS_DIR and found is not None:
                pack = json.loads(path.read_text(encoding="utf-8"))
                pack.setdefault("art", found.name)
                archive.writestr(name, json.dumps(pack, ensure_ascii=False, indent=2))
            else:
                archive.write(path, name)
            count += 1
        if extras.on():
            archive.writestr(f"mse_codezoo/{extras.MARK}", "")
    return count


def copy_art(output: Path) -> int:
    """Each animal's painting, where the page looks for it: animal-art/<animal>/art.png."""
    count = 0
    for animal in animal_names():
        found = art_file(ANIMALS_DIR / animal)
        if found is not None:
            (output / "animal-art" / animal).mkdir(parents=True, exist_ok=True)
            shutil.copy2(found, output / "animal-art" / animal / found.name)
            count += 1
    return count


def copy_voices(output: Path, folder: Path | None = None) -> list[str]:
    """The natural voices for the offline site: the engine into vendor/, every voice of the
    voices folder (its model, config and card) into voice-models/, and voice-models/
    index.json, the list the page reads where a server would answer /api/voice. Returns the
    voices' names (none: the site keeps the device's own voice)."""
    files = voice.voice_files(folder)
    if not files:
        return []
    for name in VOICE_ENGINE:
        shutil.copytree(WEB_DIR / "vendor" / name, output / "vendor" / name, dirs_exist_ok=True)
    models = output / "voice-models"
    models.mkdir(parents=True, exist_ok=True)
    for path in files.values():
        shutil.copy2(path, models / path.name)
        shutil.copy2(path.with_suffix(".onnx.json"), models / f"{path.name}.json")
        card = path.with_name(f"{path.stem}.MODEL_CARD.txt")
        if card.is_file():  # the voice's license and credit travel with it
            shutil.copy2(card, models / card.name)
    listing = {
        "engine": "browser",
        "langs": sorted(files),
        "voices": {lang: path.stem for lang, path in files.items()},
        "models": {
            lang: {"model": f"voice-models/{path.name}", "config": f"voice-models/{path.name}.json"}
            for lang, path in files.items()
        },
    }
    (models / "index.json").write_text(json.dumps(listing, indent=2), encoding="utf-8")
    return [path.stem for _lang, path in sorted(files.items())]


def copy_plugins(output: Path) -> list[str]:
    """The installed plugins' web files (plugins.py), at the addresses a server gives them."""
    from mse_codezoo.plugins import listing, plugins  # here: the engine never needs plugins

    parts = plugins().web_parts()
    for part in parts:
        for prefix, folder in part.folders.items():
            if folder.is_dir():
                target = output / "plugins" / part.name / prefix
                shutil.copytree(folder, target, dirs_exist_ok=True)
    (output / "plugins").mkdir(exist_ok=True)
    (output / "plugins" / "index.json").write_text(json.dumps(listing(parts)), encoding="utf-8")
    return [part.name for part in parts]


def _edition(output: Path, files: list[str]) -> str:
    """A short name for exactly these files: a device keeps its copy of the site under this
    name, so any change in a file (not only another version or file) reaches it."""
    digest = hashlib.sha256()
    for name in files:
        digest.update(name.encode() + b"\0")
        digest.update(hashlib.sha256((output / name).read_bytes()).digest())
    return f"{__version__}-{digest.hexdigest()[:12]}"


def _offline_page(html: str, config: dict[str, str]) -> str:
    setup = (
        '<link rel="manifest" href="manifest.webmanifest">\n'
        '  <link rel="icon" href="icons/icon.svg">\n'
        '  <link rel="apple-touch-icon" href="icons/apple-touch-icon.png">\n'
        f"  <script>window.CODEZOO_OFFLINE = {json.dumps(config)};</script>\n"
    )
    return html.replace("</head>", f"  {setup}</head>", 1)


def build(
    output: Path,
    pyodide_url: str | None = None,
    pyodide_dir: Path | None = None,
    voices: bool = True,
) -> str:
    """Write the offline site into ``output``; returns a short report.

    With ``pyodide_dir``, Pyodide is copied next to the page (``pyodide/``), so the site
    loads nothing from a CDN, not even on the first visit. With ``voices``, the natural
    voices of this computer's voices folder and their engine go into the site (copy_voices).
    """
    if pyodide_dir is not None:
        missing = [name for name in PYODIDE_FILES if not (pyodide_dir / name).is_file()]
        if missing:
            raise FileNotFoundError(f"{pyodide_dir} has no {', '.join(missing)}")
        pyodide_url = "./pyodide/"
    pyodide = pyodide_url or PYODIDE_CDN
    if not pyodide.endswith("/"):
        pyodide += "/"
    if output.exists():
        shutil.rmtree(output)
    shutil.copytree(WEB_DIR, output, ignore=shutil.ignore_patterns(*WEB_SKIP))
    modules = engine_zip(output / "engine.zip")
    copy_art(output)
    voice_names = copy_voices(output) if voices else []
    if pyodide_dir is not None:
        (output / "pyodide").mkdir()
        for name in PYODIDE_FILES:
            shutil.copy2(pyodide_dir / name, output / "pyodide" / name)
    config = {"pyodide": pyodide, "engine": "engine.zip", "version": __version__}
    for page in PAGES:
        path = output / page
        if page in extras.PAGES and not extras.on():
            path.write_text(extras.moved(), encoding="utf-8")  # for old links
            continue
        html = extras.page(path.read_text(encoding="utf-8"))
        path.write_text(_offline_page(html, config), encoding="utf-8")
    if not extras.on():
        for name in extras.SCRIPTS:
            (output / name).unlink()

    levels = [load_level(p) for p in level_files()]
    for animal in animal_names():  # the cards are made here once, not by a server
        for lang in LANGS:
            with use_lang(lang):
                (output / f"cards-{animal}-{lang}.html").write_text(
                    cards_html(animal, levels), encoding="utf-8"
                )

    plugin_names = copy_plugins(output)
    template = output / "sw.template.js"
    worker = template.read_text(encoding="utf-8")
    template.unlink()
    files = sorted(p.relative_to(output).as_posix() for p in output.rglob("*") if p.is_file())
    (output / "manifest.webmanifest").write_text(
        json.dumps(
            {
                "name": "CodeZoo",
                "short_name": "CodeZoo",
                "start_url": "index.html",
                "display": "standalone",
                "background_color": "#f7f5ee",
                "theme_color": "#3e6b2f",
                "icons": APP_ICONS,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    files.append("manifest.webmanifest")
    preloaded = [name for name in files if not name.startswith(NOT_PRELOADED)]
    worker = worker.replace("__CACHE__", f"codezoo-{_edition(output, files)}").replace(
        "__FILES__", json.dumps(["./", *preloaded])
    )
    (output / "sw.js").write_text(worker, encoding="utf-8")
    return (
        f"Built the offline CodeZoo in {output}: {len(files) + 1} files, "
        f"{modules} engine files in engine.zip, {len(levels)} levels.\n"
        f"Pyodide {PYODIDE_VERSION} comes from {pyodide} and is kept after the first visit.\n"
        + (
            f"Natural voices: {', '.join(voice_names)}, kept on a device when it first speaks.\n"
            if voice_names
            else "Voices: each device's own (no natural voices in the site).\n"
        )
        + (f"Plugins: {', '.join(plugin_names)}.\n" if plugin_names else "")
        + "Put the folder on any static web host (GitHub Pages, Cloudflare Pages), or try it with\n"
        f"  python -m http.server --directory {output}"
    )
