"""The ``codezoo`` command line. The only module that imports click."""

from __future__ import annotations

import functools
import json
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import click

from mse_codezoo import __version__, ir
from mse_codezoo.concepts import map_errors as concept_map_errors
from mse_codezoo.game import (
    LevelRun,
    attempt_from_run,
    level_to_json,
    run_level,
    run_to_json,
    skipped_reason,
    solution_errors,
)
from mse_codezoo.i18n import LANGS, use_lang
from mse_codezoo.interpreter import Step
from mse_codezoo.lang_python import ParseResult, block_label, outline, parse, print_program
from mse_codezoo.levels import (
    LEVELS_DIR,
    Level,
    LevelError,
    find_level,
    is_cub,
    level_files,
    load_level,
    load_pack,
    solution_path,
    validate_level,
)
from mse_codezoo.profiles import MAX_NAME, PICTURES, ProfileError, ProfileStore
from mse_codezoo.versions import RELEASES, parse_version, version_text
from mse_codezoo.world import World

ProgramPath = click.Path(exists=True, dir_okay=False, path_type=Path)
PYTHON_CHOICES = click.Choice([version_text(v) for v in RELEASES])


def python_option(fn: Any) -> Any:
    return click.option(
        "--python",
        "python",
        type=PYTHON_CHOICES,
        help="The Python release the program is written for (default: the newest this "
        "computer can read). Newer syntax is refused with the release that brought it.",
    )(fn)


HELP_SECTIONS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Play and learn", ("play", "serve", "run", "check", "replay")),
    ("Print and share", ("story", "cards", "graduate")),
    ("At home (grown-ups)", ("profile", "parent", "voices")),
    ("In the classroom", ("teacher", "class", "pilot")),
    (
        "Make content",
        ("levels", "world", "blocks", "translations", "voice-phrases", "icons", "tutorial"),
    ),
    ("For developers", ("schema", "build-web", "plugins")),
)


class SectionedGroup(click.Group):
    """A group whose ``--help`` lists commands under headings (HELP_SECTIONS), not A to Z."""

    def list_commands(self, ctx: click.Context) -> list[str]:
        order = [name for _, names in HELP_SECTIONS for name in names]
        rank = {name: i for i, name in enumerate(order)}
        return sorted(super().list_commands(ctx), key=lambda n: (rank.get(n, len(order)), n))

    def format_commands(self, ctx: click.Context, formatter: click.HelpFormatter) -> None:
        commands = {}
        for name in self.list_commands(ctx):
            cmd = self.get_command(ctx, name)
            if cmd is not None and not cmd.hidden:
                commands[name] = cmd
        if not commands:
            return
        limit = formatter.width - 6 - max(len(name) for name in commands)
        placed: set[str] = set()
        sections = []
        for title, names in HELP_SECTIONS:
            present = [n for n in names if n in commands]
            placed.update(present)
            sections.append((title, present))
        sections.append(("Other commands", [n for n in commands if n not in placed]))
        for title, names in sections:
            if names:
                rows = [(n, commands[n].get_short_help_str(limit)) for n in names]
                with formatter.section(title):
                    formatter.write_dl(rows)


@click.group(cls=SectionedGroup, context_settings={"help_option_names": ["-h", "--help"]})
@click.version_option(__version__, prog_name="codezoo")
@click.option(
    "--lang",
    type=click.Choice(LANGS),
    envvar="CODEZOO_LANG",
    help="Language for messages, titles and hints (or set CODEZOO_LANG).",
)
@click.pass_context
def main(ctx: click.Context, lang: str | None) -> None:
    """CodeZoo: learn real Python through animal coding games."""
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is not None:
            try:
                reconfigure(errors="replace")  # a console that can't show "č" shows "?"
            except (ValueError, OSError):
                pass
    ctx.with_resource(use_lang(lang))


# --- helpers -------------------------------------------------------------------


def own_modules(program: Path, source: str) -> dict[str, str]:
    """Helper files the program imports that sit next to it, like your own ``tricks.py``."""
    parsed = parse(source)
    if parsed.program is None:
        return {}
    found = {}
    for node in ir.walk(parsed.program):
        if isinstance(node, ir.Import):
            path = program.with_name(f"{node.module}.py")
            if path.is_file() and path.resolve() != program.resolve():
                found[node.module] = path.read_text(encoding="utf-8")
    return found


def _where(run: LevelRun, node_id: str | None) -> str:
    """A statement's place: "line 3", or "tricks.py, line 3" in a helper file, or ""."""
    place = run.helper_place(node_id)
    if place is not None:
        return f"{place[0]}.py, line {place[1]}"
    line = run.line_of(node_id)
    return f"line {line}" if line else ""


def _all_levels() -> list[Level]:
    return [load_level(path) for path in level_files()]


def _load(level_ref: str, program: Path) -> tuple[Level, str]:
    try:
        level = find_level(level_ref)
    except LevelError as exc:
        raise click.ClickException(str(exc)) from None
    return level, program.read_text(encoding="utf-8")


def _echo_diagnostics(parsed: ParseResult) -> None:
    for d in parsed.diagnostics:
        label = "error" if d.severity == "error" else "note"
        click.echo(f"line {d.line}: {label}: {d.message}", err=d.severity == "error")


def describe_event(event: dict[str, Any], world: World) -> str:
    match event["type"]:
        case "move":
            x, y = event["to"]
            return f"moved to ({x}, {y})"
        case "turn":
            return f"now facing {event['facing']}"
        case "grab":
            item = event["item"]
            if item:
                return f"grabbed a {world.pack.item_name(item)}"
            if event.get("near", "none") != "none":
                where = event["near"]
                target = world.pack.item_name(event.get("target"))
                return f"nothing to grab here (the {target} is {where}, {event['distance']} away)"
            return "nothing to grab here"
        case "say":
            return f'says "{event["text"]}"'
        case "bump":
            return "bump!"
        case "sense":
            return f"asks {event['what']}() -> {event['result']!r}"
        case "swing":
            x, y = event["to"]
            return f"swung across to ({x}, {y})"
        case "climb":
            item = event.get("item")
            return f"climbed a tree, got a {world.pack.item_name(item)}" if item else "climbed"
        case "crack":
            return "crack! thin ice ahead"
        case "build":
            return f"built a {world.pack.item_name(event['item'])} log into the dam"
        case "hide":
            return "hides"
        case "call":
            return f"calls {event['name']}({', '.join(event['args'])})"
        case "return":
            return f"{event['name']} gives back {event['value']}"
    return event["type"]


def _indent(text: str, prefix: str = "      ") -> str:
    return "\n".join(prefix + line for line in text.splitlines())


def _short_path(path: Path) -> str:
    """Path relative to the bundled levels folder (or the parent folder) for messages."""
    try:
        return path.resolve().relative_to(LEVELS_DIR.resolve()).as_posix()
    except ValueError:
        return f"{path.parent.name}/{path.name}"


def _level_header(level: Level, animal: str | None) -> str:
    return f"Level {level.id}: {level.title_for(animal)} ({animal or level.animal})"


# --- run / check / blocks ----------------------------------------------------------


@main.command()
@click.argument("level")
@click.argument("program", type=ProgramPath)
@click.option("--animal", help="Play as another animal (default: the level's animal).")
@click.option("--trace", is_flag=True, help="Print every step and the grid after each move.")
@click.option("--json", "as_json", is_flag=True, help="Print machine-readable output.")
@click.option(
    "--save",
    type=click.Path(dir_okay=False, path_type=Path),
    help="Save the run as a .run.json file, for `codezoo replay` and `codezoo story export`.",
)
@python_option
def run(
    level: str,
    program: Path,
    animal: str | None,
    trace: bool,
    as_json: bool,
    save: Path | None,
    python: str | None,
) -> None:
    """Run PROGRAM headless in LEVEL (a level id like m01-l01, or a level file).

    PROGRAM may `import` your own helper files that sit next to it (like tricks.py).
    """
    lvl, source = _load(level, program)
    source_lines = source.splitlines()

    def on_step(step: Step, world: World, parsed: ParseResult) -> None:
        span = parsed.positions.get(step.node_id)
        line = span.line if span else 0
        code = source_lines[line - 1].strip() if 0 < line <= len(source_lines) else ""
        click.echo(f"{line:>4} | {code}")
        for event in step.events:
            click.echo(f"     |   {describe_event(event, world)}")
        if step.note:
            click.echo(f"     |   {step.note}")
        if step.lane and step.lane != "main":
            click.echo(f"     |   [{step.lane} @ {step.time:g}]")
        if any(e["type"] in ("move", "turn", "grab") for e in step.events):
            click.echo(_indent(world.render()))

    if not as_json:
        click.echo(_level_header(lvl, animal))
    try:
        result = run_level(
            lvl,
            source,
            animal=animal,
            on_step=on_step if trace else None,
            modules=own_modules(program, source),
            python=parse_version(python),
        )
    except LevelError as exc:
        raise click.ClickException(str(exc)) from None

    if save is not None and result.result is not None:
        from mse_codezoo.runs import make_run

        save.write_text(json.dumps(make_run(result, source), indent=1), encoding="utf-8")
        if not as_json:
            click.echo(f"Saved the run to {save}")
    if as_json:
        click.echo(json.dumps(run_to_json(result), indent=2))
    else:
        _echo_run(result, show_grid=not trace)
    if not result.parsed.ok or (result.result and result.result.error):
        raise SystemExit(1)


def _echo_run(run: LevelRun, show_grid: bool) -> None:
    _echo_diagnostics(run.parsed)
    if run.result is None or run.world is None:
        return
    if show_grid:
        click.echo(_indent(run.world.render()))
    for line in run.result.output:
        click.echo(f"printed: {line}")
    if run.result.error:
        error = run.result.error
        if len(error.traceback) > 1:
            click.echo("Traceback (where it happened, from the outside in):", err=True)
            frames = error.traceback
            if len(frames) > 6:  # deep recursion: the start and the end tell the story
                frames = [*frames[:3], ("...", f"{len(frames) - 5} more"), *frames[-2:]]
            for name, node in frames:
                if name == "...":
                    click.echo(f"  ... {node} ...", err=True)
                    continue
                where = "the program" if name == "<program>" else f"{name}()"
                click.echo(f"  {_where(run, node)}, in {where}", err=True)
        place = _where(run, error.node_id)
        click.echo(f"{place}: {error.message}" if place else error.message, err=True)
    else:
        click.echo(f"Finished in {len(run.result.steps)} steps.")
    if run.result.lanes:
        lanes = ", ".join(lane for lane in run.result.lanes if lane != "main")
        click.echo(f"Ran at the same time: {lanes}; done by tick {run.result.time:g}.")


@main.command()
@click.argument("level")
@click.argument("program", type=ProgramPath)
@click.option("--animal", help="Play as another animal (default: the level's animal).")
@click.option("--profile", "player", help="Save the result to this player's progress.")
@python_option
def check(
    level: str, program: Path, animal: str | None, player: str | None, python: str | None
) -> None:
    """Check PROGRAM against LEVEL's goal and constraints; print stars and hints."""
    lvl, source = _load(level, program)
    try:
        result = run_level(
            lvl,
            source,
            animal=animal,
            modules=own_modules(program, source),
            python=parse_version(python),
        )
    except LevelError as exc:
        raise click.ClickException(str(exc)) from None
    extras: list[str] = []
    if player is not None:
        try:
            extras = _after_attempt(_store(), player, lvl, result, source)
        except ProfileError as exc:
            raise click.ClickException(str(exc)) from None
    click.echo(_level_header(lvl, animal))
    _echo_diagnostics(result.parsed)
    if result.check is None:
        raise SystemExit(1)
    outcome = result.check
    place = _where(result, result.result.error.node_id) if result.result.error else ""
    click.echo(f"{place}: {outcome.message}" if place else outcome.message)
    click.echo(f"Stars: {outcome.earned}/{len(outcome.stars)}")
    for star in outcome.stars:
        click.echo(f"  [{'x' if star.earned else ' '}] {star.label}")
    if result.feeling is not None:
        click.echo(result.feeling.text)
    if not outcome.solved and lvl.shown_hints:
        click.echo(f"Hint: {lvl.shown_hints[0]}")
    for line in extras:
        click.echo(line)
    if not outcome.solved:
        raise SystemExit(1)


def _after_attempt(
    store: ProfileStore, player: str, level: Level, result: LevelRun, source: str
) -> list[str]:
    """Record the attempt; lines about new stickers and a practice suggestion."""
    store.record(player, attempt_from_run(result, source))
    levels = _all_levels()
    solved = result.check is not None and result.check.solved
    new = store.award(player, levels) if solved else []  # stickers only with a solved run
    lines = [f"New sticker: {s['emoji']} {s['name']}" for s in new]
    suggestion = store.suggest(player, level, levels)
    if suggestion:
        lines.append(
            f"Want some practice with {suggestion['name']} first? "
            f"Try {suggestion['level']}: {suggestion['title']}"
        )
    return lines


@main.command()
@click.argument("program", type=ProgramPath)
def blocks(program: Path) -> None:
    """Print PROGRAM as a block outline with each block's lines and node id."""
    parsed = parse(program.read_text(encoding="utf-8"))
    _echo_diagnostics(parsed)
    if not parsed.ok or parsed.program is None:
        raise SystemExit(1)
    source_map = print_program(parsed.program).source_map
    for depth, stmt in outline(parsed.program):
        span = source_map[stmt.id]
        lines = f"{span.line}" if span.line == span.end_line else f"{span.line}-{span.end_line}"
        click.echo(f"{lines:>6}  {stmt.id:<5} {'    ' * depth}{block_label(stmt)}")


def _voices_line(device_voice: bool) -> str:
    """Which voice reads aloud, for the line under "CodeZoo is running"."""
    from mse_codezoo import voice

    if device_voice:
        return "Voices: each device's own (--device-voice)"
    files = voice.voice_files()
    if not files:
        return "Voices: each device's own (no natural voices in the voices folder)"
    names = ", ".join(f"{lang} {path.stem}" for lang, path in sorted(files.items()))
    return f"Voices: natural, in the browser ({names}); --device-voice turns them off"


def _fetch_voices(device_voice: bool, no_download: bool, indent: str = "") -> None:
    """On the first start, fetch the natural voices the voices folder doesn't have yet, in
    the background: the server is ready at once, the devices use their own voice until the
    files are there, and pages already open pick the voice up by themselves."""
    import threading

    from mse_codezoo import voice

    missing = [] if device_voice or no_download else voice.missing_downloads()
    if not missing:
        return
    size = sum(download.size for download in missing) / 1e6
    names = ", ".join(download.name for download in missing)
    click.echo(
        f"{indent}Voices: fetching {names} ({size:.0f} MB, once) from huggingface.co; "
        "until then devices use their own voice (--no-voice-download skips this)"
    )

    def fetch() -> None:
        for download in missing:
            try:
                voice.download_voice(download)
            except voice.DownloadError as exc:
                click.echo(
                    f"{indent}Voices: {download.name} could not be fetched ({exc}); devices "
                    "use their own voice. Try again with: codezoo voices download"
                )
                continue
            click.echo(f"{indent}Voices: {download.name} is ready. {download.credit}")

    threading.Thread(target=fetch, name="voice-download", daemon=True).start()


@main.command()
@click.option("--host", default="127.0.0.1", show_default=True, help="Address to listen on.")
@click.option("--port", default=8765, show_default=True, help="Port to listen on (0 = any).")
@click.option("--open", "open_browser", is_flag=True, help="Open the page in a web browser.")
@click.option(
    "--forced",
    "--force",
    is_flag=True,
    help="When a `codezoo serve` already runs on this port, stop it first "
    "(never another program or a classroom hub).",
)
@click.option(
    "--level",
    "level_id",
    help="Start at this level (an id such as m02-l04); the address ends in #m02-l04.",
)
@click.option(
    "--device-voice",
    is_flag=True,
    help="Read aloud with each device's own voice, even when natural voices are installed.",
)
@click.option(
    "--no-voice-download",
    is_flag=True,
    help="Don't fetch the natural voices when they are missing (about 126 MB, once).",
)
@click.option(
    "--cub",
    is_flag=True,
    help="Cub mode (ages 6-8) for every player and the guest while it runs; "
    "their own setting is kept.",
)
@click.option("--verbose", is_flag=True, help="Log every request.")
@click.option(
    "--data-dir",
    type=click.Path(file_okay=False, path_type=Path),
    help="Keep players and progress here (default: CODEZOO_HOME or the OS user-data folder).",
)
def serve(
    host: str,
    port: int,
    open_browser: bool,
    forced: bool,
    level_id: str | None,
    device_voice: bool,
    no_voice_download: bool,
    cub: bool,
    verbose: bool,
    data_dir: Path | None,
) -> None:
    """Start the local web UI: stage, blocks and code in the browser."""
    import webbrowser

    from mse_codezoo.plugins import plugins
    from mse_codezoo.server import CodeZooServer

    # the page opens the level named after # in its address (app.js); only the course's
    # own levels are served, so a level is given by its id, not by a file
    if level_id is not None and level_id not in {load_level(path).id for path in level_files()}:
        raise click.ClickException(f"No level called {level_id!r}. Try `codezoo levels list`.")

    def start() -> CodeZooServer:
        return CodeZooServer(
            host,
            port,
            verbose=verbose,
            store=ProfileStore(data_dir),
            natural_voices=not device_voice,
            cub=cub,
            plugins=plugins(_plugin_warning).web_parts(),
        )

    try:
        server = start()
    except OSError as exc:
        if not (forced and _port_busy(exc)):
            raise click.ClickException(_cannot_listen(host, port, exc, forced_hint=True)) from None
        server = _start_instead(start, host, port)
    url = f"{server.url}#{level_id}" if level_id else server.url
    click.echo(f"CodeZoo is running at {url}  (press Ctrl+C to stop)")
    if cub:
        click.echo("Cub mode for everyone (ages 6-8) while this runs: the cub levels, read aloud")
    click.echo(_voices_line(device_voice))
    _fetch_voices(device_voice, no_voice_download)
    if open_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        click.echo("\nBye!")
    finally:
        server.server_close()


@main.command()
@click.option("--level", "level_id", help="The level (an id such as m02-l04).")
@click.option("--lang", default="sk", show_default=True, help="The narrator's language.")
@click.option(
    "--out",
    type=click.Path(dir_okay=False, path_type=Path),
    help="The video file (default: <level>-<lang>.mp4 here); subtitles go beside it (.srt).",
)
@click.option(
    "--set",
    "pairs",
    multiple=True,
    metavar="NAME=VALUE",
    help="A visual setting, such as view=3d or theme=night-safari (repeat for several).",
)
@click.option(
    "--config",
    type=click.Path(exists=True, dir_okay=False, path_type=Path),
    help='Visual settings from a JSON file ({"view": "3d", ...}); --set wins over it.',
)
@click.option("--view", type=click.Choice(["2d", "3d"]), help="Short for --set view=...")
@click.option("--list-settings", is_flag=True, help="Show every visual setting and stop.")
@click.option("--headed", is_flag=True, help="Show the browser while it records, with sound.")
@click.option("--seed", default=1, show_default=True, help="Changes how the hand moves.")
def tutorial(
    level_id: str | None,
    lang: str,
    out: Path | None,
    pairs: tuple[str, ...],
    config: Path | None,
    view: str | None,
    list_settings: bool,
    headed: bool,
    seed: int,
) -> None:
    """Record a level's tutorial video: the level solved on the screen, with a narrator.

    The script is content/tutorials/<level>.json. How the page looks (2D or 3D, colours,
    panes, zoom...) comes from the script's "settings", then --config, then --set.
    Needs the tutorial extra: uv sync --extra tutorial
    """
    from mse_codezoo import tutorial as tutorials
    from mse_codezoo import tutorial_settings as looks

    if list_settings:
        click.echo(looks.listing())
        return
    if not level_id:
        raise click.UsageError("Missing option '--level'.")
    layers = []
    try:
        if config:
            layer = json.loads(config.read_text(encoding="utf-8"))
            if not isinstance(layer, dict):
                raise looks.SettingError(f"{config.name}: a JSON object of settings")
            layers.append(layer)
        cli_layer = looks.from_pairs(pairs)
        if view:
            cli_layer["view"] = view
        layers.append(cli_layer)
        looks.resolve(*layers)  # a wrong setting stops here, before the browser opens
    except (looks.SettingError, json.JSONDecodeError) as exc:
        raise click.ClickException(str(exc)) from None
    out = out or Path(f"{level_id}-{lang}.mp4")
    try:
        made = tutorials.record(
            level_id, lang, out, headed=headed, settings=tuple(layers), seed=seed, log=click.echo
        )
    except tutorials.TutorialError as exc:
        raise click.ClickException(str(exc)) from None
    click.echo(f"Saved {made} and {made.with_suffix('.srt')}")


def _port_busy(exc: OSError) -> bool:
    return getattr(exc, "winerror", None) == 10048 or exc.errno in (48, 98, 10048)


def _start_instead(start: Callable[[], Any], host: str, port: int) -> Any:
    """`serve --forced`: stop the `codezoo serve` on this port, then start."""
    from mse_codezoo.running import CannotStop, stop_serve

    try:
        stop_serve(port)
    except CannotStop as exc:
        raise click.ClickException(f"{exc}\nPick another port with --port.") from None
    click.echo(f"Stopped the CodeZoo that was running on port {port}.")
    until = time.monotonic() + 5
    while True:  # the port is free a moment after the program is gone
        try:
            return start()
        except OSError as exc:
            if not _port_busy(exc) or time.monotonic() > until:
                raise click.ClickException(_cannot_listen(host, port, exc)) from None
            time.sleep(0.1)


def _cannot_listen(host: str, port: int, exc: OSError, *, forced_hint: bool = False) -> str:
    """Why serve can't start; a busy port is most often a CodeZoo still running."""
    text = f"cannot listen on {host}:{port}: {exc}"
    if _port_busy(exc):
        text += (
            f"\nSomething (perhaps CodeZoo started earlier) already uses port {port}."
            " Stop it, or pick another port with --port."
        )
        if forced_hint:
            text += " With --forced, a CodeZoo running there is stopped for you."
    return text


PLAY_KEYS = {
    "r": "run",
    "e": "edit",
    "w": "watch",
    "h": "hint",
    "n": "next",
    "p": "previous",
    "l": "levels",
    "q": "quit",
}


def _can_show(text: str) -> bool:
    """Whether the terminal's encoding can show ``text`` (old Windows consoles can't)."""
    try:
        text.encode(getattr(sys.stdout, "encoding", None) or "utf-8")
    except (UnicodeEncodeError, LookupError):
        return False
    return True


def _program_file(level: Level, folder: Path) -> Path:
    """The file the player edits for ``level``; created with the goal and starter."""
    path = folder / f"{level.id}.py"
    if not path.exists():
        folder.mkdir(parents=True, exist_ok=True)
        world = World.from_spec(level.world, load_pack(level.animal))
        header = [
            f"# Level {level.id}: {level.shown_title}",
            f"# Goal: {describe_goal(level.goal, world)}",
        ]
        if len(level.worlds()) > 1:
            header.append(f"# This level has {len(level.worlds())} worlds; solve them all.")
        header.append("# Save this file, then go back to CodeZoo and press r (or w to watch it).")
        path.write_text("\n".join(header) + "\n\n" + level.starter, encoding="utf-8")
    return path


def _play_levels(lang_levels: list[Level], player: str | None, store: ProfileStore) -> int:
    """Index of the first level the player hasn't solved yet."""
    if player is None:
        return 0
    solved = {k for k, v in store.progress(player)["levels"].items() if v.get("solved")}
    for index, level in enumerate(lang_levels):
        if level.id not in solved:
            return index
    return 0


def _show_level(level: Level, path: Path, color: bool, variant: int) -> None:
    from mse_codezoo.term import StageState, legend, render

    data = level_to_json(level)
    world = data["worlds"][variant]
    click.echo("")
    click.secho(f"Level {level.id}: {level.shown_title}", bold=True)
    goal_world = World.from_spec(level.worlds()[variant][0], load_pack(level.animal))
    click.echo(f"Goal: {describe_goal(level.worlds()[variant][1], goal_world)}")
    if len(data["worlds"]) > 1:
        click.echo(f"World {variant + 1} of {len(data['worlds'])} (the program must solve all)")
    click.echo(render(StageState.from_json(world), color=color))
    click.echo(
        legend(
            goal_world.pack,
            [tile for _x, _y, tile in world["items"]],
            [kind for _x, _y, kind in world.get("terrain", [])],
        )
    )
    click.echo(f"Your program: {path}")


@main.command()
@click.option("--level", "level_ref", help="Start at this level (default: the first unsolved).")
@click.option("--profile", "player", help="Save stars and progress for this player.")
@click.option(
    "--dir",
    "folder",
    type=click.Path(file_okay=False, path_type=Path),
    help="Folder for your program files (default: <data folder>/play).",
)
@click.option("--speed", type=click.IntRange(1, 5), default=3, show_default=True)
@click.option("--no-color", is_flag=True, help="Plain text, no colours.")
def play(
    level_ref: str | None, player: str | None, folder: Path | None, speed: int, no_color: bool
) -> None:
    """Play in the terminal: edit a .py file, run it, watch the animal on the grid.

    Each level gets its own program file. Press e to open it in your editor ($EDITOR),
    r to run it, or w to rerun it every time you save.
    """
    from mse_codezoo.term import replay

    store = _store()
    color = not no_color and sys.stdout.isatty()
    animate = sys.stdout.isatty()
    # Cub mode levels need pictures and a voice, so the terminal plays the main course only
    all_levels = [lvl for lvl in map(load_level, level_files()) if not is_cub(lvl)]
    try:
        if player is not None:
            player = store.find(player).id
        index = _play_levels(all_levels, player, store)
        if level_ref is not None:
            wanted = find_level(level_ref).id
            index = next((i for i, lvl in enumerate(all_levels) if lvl.id == wanted), None)
            if index is None:
                raise LevelError(f"{wanted} is a Cub mode level; play it in the browser.")
    except (LevelError, ProfileError) as exc:
        raise click.ClickException(str(exc)) from None
    if player is not None and store.today_status(player)["over"]:
        click.echo("That's all for today! The animal is asleep. See you tomorrow.")
        return
    folder = folder or store.root / "play"
    hints_shown = 0
    variant = 0
    last_tick = time.monotonic()

    def run_once(level: Level, path: Path) -> bool:
        nonlocal last_tick
        source = path.read_text(encoding="utf-8")
        result = run_level(
            level,
            source,
            variant=variant,
            seed=int(time.time()),
            modules=own_modules(path, source),
        )
        data = run_to_json(result)
        _echo_diagnostics(result.parsed)
        if data.get("steps") is not None:
            replay(
                level_to_json(level)["worlds"][variant],
                data["steps"],
                source.splitlines(),
                echo=click.echo,
                color=color,
                animate=animate,
                speed=speed,
                header=f"Level {level.id}: {level.shown_title}",
            )
            for line in result.result.output if result.result else []:
                click.echo(f"printed: {line}")
        if result.check is not None:
            outcome = result.check
            place = _where(result, result.result.error.node_id) if result.result.error else ""
            click.echo(f"{place}: {outcome.message}" if place else outcome.message)
            fancy = _can_show("★☆✓–")
            full, empty, yes, no = ("★", "☆", "✓", "–") if fancy else ("*", ".", "x", "-")
            stars = full * outcome.earned + empty * (len(outcome.stars) - outcome.earned)
            labels = "; ".join(f"{yes if s.earned else no} {s.label}" for s in outcome.stars)
            click.echo(f"{stars}  {labels}")
        if result.feeling is not None:
            face = result.feeling.face if _can_show(result.feeling.face) else ""
            click.echo(f"{face} {result.feeling.text}".strip())
        if player is not None:
            for line in _after_attempt(store, player, level, result, source):
                click.echo(line)
            now = time.monotonic()
            status = store.add_time(player, now - last_tick)
            last_tick = now
            if status["over"]:
                click.echo("That's all for today! The animal is going to sleep. See you tomorrow.")
                return False
        return True

    while True:
        level = all_levels[index]
        path = _program_file(level, folder)
        _show_level(level, path, color, variant)
        keys = "  ".join(f"[{key}]{name[1:]}" for key, name in PLAY_KEYS.items())
        if len(level.worlds()) > 1:
            keys += "  [1-9] world"
        choice = click.prompt(keys, default="r", show_default=False).strip().lower()[:1]
        if choice.isdigit() and 1 <= int(choice) <= len(level.worlds()):
            variant = int(choice) - 1
        elif choice == "r":
            if not run_once(level, path):
                return
        elif choice == "e":
            try:
                click.edit(filename=str(path))
            except click.ClickException as exc:
                click.echo(f"Can't open an editor ({exc.message}). Open {path} yourself.")
                continue
            if not run_once(level, path):
                return
        elif choice == "w":
            click.echo(f"Watching {path}. Save it to run again; press Ctrl+C to stop.")
            seen = path.stat().st_mtime
            try:
                while True:
                    time.sleep(0.4)
                    mtime = path.stat().st_mtime
                    if mtime != seen:
                        seen = mtime
                        if not run_once(level, path):
                            return
            except KeyboardInterrupt:
                click.echo("")
        elif choice == "h":
            hints = level.shown_hints
            if hints:
                hints_shown = min(hints_shown + 1, len(hints))
                click.echo(f"Hint {hints_shown}: {hints[hints_shown - 1]}")
            else:
                click.echo("No hints for this level.")
        elif choice in ("n", "p"):
            index = (index + (1 if choice == "n" else -1)) % len(all_levels)
            hints_shown = 0
            variant = 0
        elif choice == "l":
            for number, lvl in enumerate(all_levels, 1):
                click.echo(f"{number:>3}  {lvl.id:<9} {lvl.shown_title}")
            picked = click.prompt("Level number", type=click.IntRange(1, len(all_levels)))
            index = picked - 1
            hints_shown = 0
            variant = 0
        elif choice == "q":
            click.echo("Bye!")
            return


@main.command()
@click.option(
    "-o",
    "--output",
    type=click.Path(dir_okay=False, path_type=Path),
    help="Write to this file instead of printing (e.g. mse_codezoo/ir.schema.json).",
)
def schema(output: Path | None) -> None:
    """Print the JSON Schema of the program model (IR), the contract with the web client."""
    text = json.dumps(ir.json_schema(), indent=2) + "\n"
    if output is None:
        click.echo(text, nl=False)
    else:
        output.write_text(text, encoding="utf-8", newline="\n")
        click.echo(f"wrote {output}")


# --- profiles and grown-ups -----------------------------------------------------------


def _store() -> ProfileStore:
    return ProfileStore()


def _profile_errors(fn: Any) -> Any:
    """Show ProfileError as a plain message instead of a traceback."""

    @functools.wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        try:
            return fn(*args, **kwargs)
        except ProfileError as exc:
            raise click.ClickException(str(exc)) from None

    return wrapper


def _plural(n: float, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def _ask_pin(store: ProfileStore) -> str | None:
    if not store.parent().has_pin:
        return None
    pin = click.prompt("Grown-up PIN", hide_input=True)
    store.check_pin(pin)
    return pin


@main.group()
def profile() -> None:
    """On-device learner profiles (no accounts, nothing leaves the computer)."""


@profile.command("list")
@_profile_errors
def profile_list() -> None:
    """List players and their stars."""
    store = _store()
    players = store.profiles()
    for p in players:
        levels = store.progress(p.id)["levels"]
        stars = sum(e.get("stars", 0) for e in levels.values())
        solved = sum(1 for e in levels.values() if e.get("solved"))
        cub = "  (Cub mode)" if p.cub else ""
        click.echo(
            f"{p.name:<{MAX_NAME}}  {p.picture:<8}  {solved} levels solved, {stars} stars{cub}"
        )
    click.echo(f"{len(players)} player(s) in {store.root}")


@profile.command("add")
@click.argument("name")
@click.option("--picture", type=click.Choice(PICTURES), default=PICTURES[0], show_default=True)
@click.option("--cub", is_flag=True, help="Start in Cub mode (ages 6-8: icon blocks, read aloud).")
@_profile_errors
def profile_add(name: str, picture: str, cub: bool) -> None:
    """Add a player."""
    created = _store().add(name, picture, cub=cub)
    click.echo(f"Added {created.name} ({created.picture}){' in Cub mode' if cub else ''}.")


@profile.command("cub")
@click.argument("name")
@click.option("--on/--off", "on", default=True, help="Turn Cub mode on (default) or off.")
@_profile_errors
def profile_cub(name: str, on: bool) -> None:
    """Turn Cub mode (ages 6-8) on or off for a player (needs the grown-up PIN if set)."""
    store = _store()
    target = store.find(name)
    _ask_pin(store)
    changed = store.set_cub(target.id, on)
    click.echo(f"{changed.name}: Cub mode {'on' if on else 'off'}.")


@profile.command("remove")
@click.argument("name")
@click.option("--yes", is_flag=True, help="Don't ask for confirmation.")
@_profile_errors
def profile_remove(name: str, yes: bool) -> None:
    """Remove a player and their progress (needs the grown-up PIN if one is set)."""
    store = _store()
    target = store.find(name)
    _ask_pin(store)
    if not yes:
        click.confirm(f"Remove {target.name} and all their progress?", abort=True)
    store.remove(target.id)
    click.echo(f"Removed {target.name}.")


@profile.command("export")
@click.argument("name")
@click.option("-o", "--output", type=click.Path(dir_okay=False, path_type=Path), required=True)
@_profile_errors
def profile_export(name: str, output: Path) -> None:
    """Save a player's progress to a file (for another computer, or as a backup)."""
    data = _store().export(name)
    output.write_text(json.dumps(data, indent=2), encoding="utf-8")
    click.echo(f"Saved {data['profile']['name']} to {output}")


@profile.command("import")
@click.argument("file", type=click.Path(exists=True, dir_okay=False, path_type=Path))
@_profile_errors
def profile_import(file: Path) -> None:
    """Load a player from a file made by `codezoo profile export`."""
    try:
        data = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise click.ClickException(f"Can't read {file.name}: {exc}") from None
    created = _store().import_(data)
    click.echo(f"Imported {created.name}.")


@main.group()
def parent() -> None:
    """Grown-up settings: daily time limit, private mode, PIN, and a learning report."""


@parent.command("show")
@_profile_errors
def parent_show() -> None:
    """Show the current grown-up settings."""
    settings = _store().parent()
    limit = f"{settings.daily_minutes} minutes" if settings.daily_minutes else "none"
    click.echo(f"Daily limit:  {limit}")
    click.echo(f"Private mode: {'on' if settings.private_mode else 'off'}")
    click.echo(f"PIN:          {'set' if settings.has_pin else 'not set'}")


@parent.command("set")
@click.option("--daily-minutes", type=int, help="Daily play limit per player (0 = no limit).")
@click.option(
    "--private/--no-private",
    "private_mode",
    default=None,
    help="Private mode keeps only stars and solved levels.",
)
@click.option(
    "--pilot/--no-pilot",
    default=None,
    help="Take part in a pilot: record the pilot metrics on this computer (see `codezoo pilot`).",
)
@_profile_errors
def parent_set(daily_minutes: int | None, private_mode: bool | None, pilot: bool | None) -> None:
    """Change the daily limit, private mode or pilot recording."""
    store = _store()
    pin = _ask_pin(store)
    minutes: int | None | str = "keep"
    if daily_minutes is not None:
        minutes = None if daily_minutes == 0 else daily_minutes
    store.update_parent(pin=pin, daily_minutes=minutes, private_mode=private_mode, pilot=pilot)
    click.echo("Saved.")


@parent.command("pin")
@click.option("--clear", is_flag=True, help="Remove the PIN.")
@_profile_errors
def parent_pin(clear: bool) -> None:
    """Set, change or clear the grown-up PIN (4 to 8 digits)."""
    store = _store()
    pin = _ask_pin(store)
    if clear:
        store.update_parent(pin=pin, clear_pin=True)
        click.echo("PIN removed.")
        return
    new_pin = click.prompt("New PIN", hide_input=True, confirmation_prompt=True)
    store.update_parent(pin=pin, new_pin=new_pin)
    click.echo("PIN saved.")


@parent.command("report")
@click.argument("name")
@_profile_errors
def parent_report(name: str) -> None:
    """What a player has learned so far."""
    store = _store()
    _ask_pin(store)
    report = store.report(name, [load_level(path) for path in level_files()])
    who = report["profile"]
    click.echo(f"{who['name']} ({who['picture']})")
    click.echo(
        f"Solved {_plural(report['levelsSolved'], 'level')}, {_plural(report['stars'], 'star')}, "
        f"{_plural(report['minutesThisWeek'], 'minute')} in the last 7 days"
    )
    click.echo("Ideas:")
    for row in report["concepts"]:  # in course order
        done = f"({row['solved']}/{row['levels']} levels)"
        click.echo(f"  {row['name']:<26} {row['status']:<10} {done}")
    if report["mistakes"]:
        click.echo("Often:")
        for row in report["mistakes"]:
            click.echo(f"  {row['text']} ({row['count']}x)")


# --- levels -----------------------------------------------------------------------


@main.group()
def levels() -> None:
    """List and validate levels."""


@levels.command("list")
def levels_list() -> None:
    """List bundled levels."""
    files = level_files()
    for path in files:
        try:
            level = load_level(path)
            only = f"  ({level.animal} only)" if level.signature else ""
            if level.min_python:
                skipped = skipped_reason(level)
                only += f"  [Python {version_text(level.min_python)}+" + (
                    ", locked here]" if skipped else "]"
                )
            click.echo(f"{level.id:<10} {level.shown_title}{only}")
        except LevelError as exc:
            click.echo(f"{path.relative_to(LEVELS_DIR).as_posix():<10} (invalid: {exc})")
    click.echo(f"{len(files)} level(s)")


def describe_goal(goal: dict[str, Any], world: World) -> str:
    match goal.get("type"):
        case "collect_all":
            text = f"collect every {world.pack.noun(goal['item'])}"
            if goal.get("avoid"):
                text += f", but no {world.pack.noun(goal['avoid'])}"
            return text
        case "reach":
            x, y = goal["at"]
            return f"reach square ({x}, {y})"
        case "say" if "texts" in goal:
            return "say " + ", then ".join(f'"{text}"' for text in goal["texts"])
        case "say":
            return f'say "{goal["text"]}"'
        case "avoid":
            return f"leave every {world.pack.noun(goal['item'])} alone"
        case "build":
            logs = ", ".join(f"{count} {kind}" for kind, count in goal["logs"].items())
            return f"build a dam from exactly {logs}"
        case "all":
            return " and ".join(describe_goal(part, world) for part in goal["goals"])
    return str(goal.get("type"))


@levels.command("show")
@click.argument("level")
@click.option("--animal", help="Show it for another animal (default: the level's animal).")
@click.option("--solution", is_flag=True, help="Also print the reference solution (spoiler!).")
def levels_show(level: str, animal: str | None, solution: bool) -> None:
    """Show one level: goal, limits, blocks, the grid and hints."""
    try:
        lvl = find_level(level)
        world = World.from_spec(lvl.world, load_pack(animal or lvl.animal))
    except LevelError as exc:
        raise click.ClickException(str(exc)) from None

    click.echo(_level_header(lvl, animal))
    click.echo(f"Module: {lvl.module}   Mode: {lvl.mode}   Concepts: {', '.join(lvl.concepts)}")
    click.echo(f"Goal: {describe_goal(lvl.goal, world)}")
    limits = []
    if "maxLines" in lvl.constraints:
        limits.append(f"{lvl.constraints['maxLines']} lines or fewer")
    if lvl.constraints.get("mustUse"):
        limits.append("use " + ", ".join(lvl.constraints["mustUse"]))
    click.echo(f"Stars for: {'; '.join(limits) if limits else 'just solving it'}")
    if lvl.unlocked_blocks:
        click.echo(f"Blocks: {', '.join(lvl.unlocked_blocks)}")
    click.echo(f"Start: ({world.x}, {world.y}) facing {world.facing}")
    click.echo("")
    click.echo(_indent(world.render(), "    "))
    click.echo("")
    pack = world.pack
    for number, (spec, goal) in enumerate(lvl.worlds()[1:], 2):
        other = World.from_spec(spec, pack)
        click.echo(f"World {number}: {describe_goal(goal, other)}")
        click.echo(_indent(other.render(), "    "))
        click.echo("")
    for number, hint in enumerate(lvl.shown_hints, 1):
        click.echo(f"Hint {number}: {hint}")
    if solution and lvl.path is not None:
        click.echo("")
        click.echo("Reference solution:")
        click.echo(_indent(solution_path(lvl.path).read_text(encoding="utf-8"), "    "))
    click.echo("")
    click.echo(f"Try it: codezoo check {lvl.id} your_program.py")


@levels.command("validate")
@click.argument("paths", nargs=-1, type=click.Path(exists=True, path_type=Path))
@click.option("--all", "all_levels", is_flag=True, help="Validate every bundled level.")
def levels_validate(paths: tuple[Path, ...], all_levels: bool) -> None:
    """Validate level files and run each reference solution (it must earn every star)."""
    if all_levels:
        targets = level_files()
    elif paths:
        targets = [f for p in paths for f in (level_files(p) if p.is_dir() else [p])]
    else:
        raise click.UsageError("give level paths or --all")

    failed = skipped = 0
    map_problems = concept_map_errors()  # the ideas every level's "concepts" name
    for problem in map_problems:
        click.echo(f"FAIL  {problem}", err=True)
    for path in targets:
        shown = _short_path(path)
        errors = validate_level(path).errors
        reason = None
        if not errors:
            level = load_level(path)
            reason = skipped_reason(level)
            errors = [] if reason else solution_errors(level)
        if errors:
            failed += 1
            for error in errors:
                click.echo(f"FAIL  {shown}: {error}", err=True)
        elif reason:
            skipped += 1
            click.echo(f"skip  {shown}: its solution {reason}")
        else:
            click.echo(f"ok    {shown}")
    note = f" ({skipped} release-island level(s) not run on this Python)" if skipped else ""
    click.echo(f"{len(targets) - failed}/{len(targets)} level(s) valid{note}")
    if map_problems:
        click.echo(f"{len(map_problems)} problem(s) in content/concepts.json", err=True)
    if failed or map_problems:
        raise SystemExit(1)


# --- graduation and the offline web build -----------------------------------------------

GRADUATION_SHIM = """\
# --- made by `codezoo graduate`: the zoo's commands, for plain Python -------------------
# In the zoo these moved an animal. Here they print what the animal would do, so the
# program runs in normal Python. Delete this part once your program doesn't need it.
def _tell(what):
    print(f"[{what}]")
def step(n=1): _tell(f"step {n}")
def turn_left(): _tell("turn left")
def turn_right(): _tell("turn right")
def grab(): _tell("grab")
def say(text=""): print(text)
# --- your program -----------------------------------------------------------------------
"""


@main.command()
@click.argument("program", type=ProgramPath)
@click.option(
    "-o",
    "--output",
    type=click.Path(dir_okay=False, path_type=Path),
    help="Write the real-Python version here (default: PROGRAM_real.py next to it).",
)
@click.option("--run", "run_it", is_flag=True, help="Then run it in this computer's Python.")
def graduate(program: Path, output: Path | None, run_it: bool) -> None:
    """Turn PROGRAM into a plain .py file that runs in normal Python (module 15).

    The zoo's commands (step, say, ...) become small stand-ins that print what the animal
    would do. Only use --run on your own programs: real Python can do anything a program
    asks, unlike the zoo.
    """
    import subprocess

    source = program.read_text(encoding="utf-8")
    parsed = parse(source)
    if not parsed.ok:
        _echo_diagnostics(parsed)
        raise SystemExit(1)
    target = output or program.with_name(f"{program.stem}_real.py")
    target.write_text(GRADUATION_SHIM + source, encoding="utf-8")
    click.echo(f"Wrote {target}. Run it with: python {target}")
    if run_it:
        click.echo("--- running it in real Python ---")
        finished = subprocess.run([sys.executable, str(target)], check=False)
        raise SystemExit(finished.returncode)


@main.command("build-web")
@click.argument("output", type=click.Path(file_okay=False, path_type=Path))
@click.option(
    "--pyodide",
    "pyodide_url",
    default=None,
    help="Where the page loads Pyodide from (a URL or a folder next to the page). "
    "Default: the jsDelivr CDN; the page caches it after the first visit.",
)
@click.option(
    "--pyodide-dir",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    help="Copy this Pyodide distribution (for example node_modules/pyodide) into the site, "
    "so nothing is loaded from a CDN.",
)
@click.option(
    "--no-voices",
    is_flag=True,
    help="Leave the natural voices out (about 160 MB smaller; devices use their own voice).",
)
def build_web(
    output: Path, pyodide_url: str | None, pyodide_dir: Path | None, no_voices: bool
) -> None:
    """Build the offline web version into OUTPUT: static files for any web host.

    The engine runs in the browser (Pyodide in a web worker); a service worker keeps
    everything for offline use, and players' progress stays in the browser. The natural
    voices go in too (fetched first if this computer doesn't have them yet).
    """
    from mse_codezoo import voice
    from mse_codezoo.webbuild import build

    for download in [] if no_voices else voice.missing_downloads():
        with click.progressbar(length=download.size, label=f"Fetching {download.name}") as bar:
            last = [0]

            def moved(done: int, _total: int, bar: Any = bar, last: list[int] = last) -> None:
                bar.update(done - last[0])
                last[0] = done

            try:
                voice.download_voice(download, progress=moved)
            except voice.DownloadError as exc:  # the site is built without this voice
                click.echo(f"\n{download.name} could not be fetched ({exc}); built without it.")
    report = build(output, pyodide_url, pyodide_dir, voices=not no_voices)
    click.echo(report)


# --- saved runs, storybook, cards, new worlds ------------------------------------------


def _read_run(path: Path) -> dict[str, Any]:
    from mse_codezoo.runs import RunFileError, check_run

    try:
        return check_run(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, json.JSONDecodeError, RunFileError) as exc:
        raise click.ClickException(f"Can't read {path.name}: {exc}") from None


@main.command()
@click.argument("run_file", metavar="RUN", type=ProgramPath)
@click.option("--speed", type=click.IntRange(1, 5), default=3, show_default=True)
@click.option("--no-color", is_flag=True, help="Plain text, no colours.")
def replay(run_file: Path, speed: int, no_color: bool) -> None:
    """Replay a saved run (from `codezoo run --save`) in the terminal."""
    from mse_codezoo.term import replay as show

    data = _read_run(run_file)
    color = not no_color and sys.stdout.isatty()
    show(
        data["start"],
        data["steps"],
        str(data.get("source", "")).splitlines(),
        echo=click.echo,
        color=color,
        animate=sys.stdout.isatty(),
        speed=speed,
        header=f"Level {data.get('level')}: {data.get('title', '')}",
    )
    check_data = data.get("check") or {}
    if check_data.get("message"):
        click.echo(check_data["message"])


@main.group()
def story() -> None:
    """Storybooks made from saved runs."""


@story.command("export")
@click.argument("run_file", metavar="RUN", type=ProgramPath)
@click.option("-o", "--output", type=click.Path(dir_okay=False, path_type=Path), required=True)
def story_export(run_file: Path, output: Path) -> None:
    """Turn a saved run into a printable HTML storybook."""
    from mse_codezoo.story import storybook_html

    output.write_text(storybook_html(_read_run(run_file)), encoding="utf-8")
    click.echo(f"Wrote {output}. Open it in a browser to add your own lines and print it.")


@main.group()
def cards() -> None:
    """Printable unplugged cards with unlock codes."""


@cards.command("print")
@click.option("--animal", default="monkey", show_default=True, help="Whose cards.")
@click.option("-o", "--output", type=click.Path(dir_okay=False, path_type=Path), required=True)
def cards_print(animal: str, output: Path) -> None:
    """Write the cards for ANIMAL as an HTML page; print it on paper or to PDF."""
    from mse_codezoo.cards import cards_html

    try:
        load_pack(animal)
    except LevelError as exc:
        raise click.ClickException(str(exc)) from None
    output.write_text(cards_html(animal, _all_levels()), encoding="utf-8")
    click.echo(f"Wrote {output}.")


@cards.command("unlock")
@click.argument("code")
@click.option("--profile", "player", required=True, help="The player who played the card.")
@_profile_errors
def cards_unlock(code: str, player: str) -> None:
    """Unlock a card's sticker with the code printed on it."""
    from mse_codezoo.cards import card_for_code

    levels = _all_levels()
    card = card_for_code(code, levels)
    if card is None:
        raise click.ClickException("That code doesn't match any card. Check the spelling.")
    result = _store().unlock_card(player, card)
    sticker = result["sticker"]
    click.echo(
        f"{sticker['emoji']} {sticker['name']}" + ("" if result["new"] else " (already yours)")
    )
    click.echo(f"Now play it on the screen: codezoo play --level {card.level_id}")


@main.group()
def world() -> None:
    """Animal worlds."""


SPEC_TEMPLATE = """# {title} world: SPEC

The plan for a new animal world, filled in before any level is built
(see "Agent workflow for a new animal world" in IMPLEMENTATION_PLAN.md).

## Characters

- The {animal}: ...

## Mechanic

- Core actions it renames (for example `grab` -> `catch`): ...
- Its own tricks, and the module each one teaches: ...

## Concept mapping

| Module | Signature level idea |
| --- | --- |
| ... | ... |

## Level list

1. {first_id}: first steps (generated by `codezoo world new`)

## Fun pass and playtest notes

- ...
"""


@world.command("new")
@click.argument("animal")
@click.option(
    "--content",
    type=click.Path(file_okay=False, path_type=Path),
    default=None,
    help="Content folder to write into (default: the bundled mse_codezoo/content).",
)
def world_new(animal: str, content: Path | None) -> None:
    """Scaffold SPEC.md, pack.json and a first level for a new animal world."""
    import re

    from mse_codezoo.levels import CONTENT_DIR

    if not re.fullmatch(r"[a-z][a-z0-9_]{1,23}", animal):
        raise click.ClickException("Animal names are lowercase letters, like 'otter'.")
    root = content or CONTENT_DIR
    folder = root / "animals" / animal
    if folder.exists():
        raise click.ClickException(f"{folder} already exists.")
    folder.mkdir(parents=True)
    actions = {
        name: name
        for name in World.from_spec({"tiles": ["."], "start": [0, 0, "east"]}).pack.all_actions()
    }
    pack = {
        "id": animal,
        "animal": animal,
        "world": "world",
        "emoji": "🐾",
        "tricks": [],
        "actions": actions,
        "items": {"B": "treat", "C": "bonus", "R": "bad"},
        "names": {
            "en": {
                "animal": animal,
                "world": "world",
                "items": {
                    "B": {"one": "treat", "many": "treats"},
                    "C": {"one": "bonus", "many": "bonuses"},
                    "R": {"one": "bad treat", "many": "bad treats"},
                },
            }
        },
    }
    (folder / "pack.json").write_text(
        json.dumps(pack, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    level_dir = root / "levels" / f"w-{animal}"
    level_dir.mkdir(parents=True, exist_ok=True)
    first_id = f"{animal}-l01"
    level = {
        "id": first_id,
        "title": "First steps",
        "module": "sequences",
        "concepts": ["sequence"],
        "animal": animal,
        "signature": True,
        "world": {"tiles": [".B"], "start": [0, 0, "east"]},
        "goal": {"type": "collect_all", "item": "B"},
        "constraints": {"maxLines": 2, "mustUse": []},
        "unlockedBlocks": ["step", "grab"],
        "hints": ["One step, then grab()."],
        "mode": "blocks_only",
    }
    (level_dir / "l01.json").write_text(json.dumps(level, indent=2) + "\n", encoding="utf-8")
    (level_dir / "l01.solution.py").write_text("step(1)\ngrab()\n", encoding="utf-8")
    title = animal.capitalize()
    (folder / "SPEC.md").write_text(
        SPEC_TEMPLATE.format(title=title, animal=animal, first_id=first_id), encoding="utf-8"
    )
    click.echo(f"Created {folder}/SPEC.md, pack.json and {level_dir}/l01.json.")
    click.echo("Fill in SPEC.md, then loop on `codezoo levels validate --all`.")


# --- classes and workshops: the classroom hub (phase 5) --------------------------------


def _classes() -> Any:
    from mse_codezoo.classes import ClassStore

    ctx = click.get_current_context()
    return ClassStore((ctx.find_object(dict) or {}).get("class_home"))


@main.group("class")
@click.option(
    "--data-dir",
    type=click.Path(file_okay=False, path_type=Path),
    help="Keep classes here (default: CODEZOO_HOME or the OS user-data folder).",
)
@click.pass_context
def class_(ctx: click.Context, data_dir: Path | None) -> None:
    """Classes and workshops on a classroom hub: this computer, on the local network.

    No cloud and no accounts: children join with a class code and a picture, and
    everything stays on this computer.
    """
    ctx.ensure_object(dict)["class_home"] = data_dir


@class_.command("new")
@click.argument("name")
@click.option(
    "--type",
    "class_type",
    type=click.Choice(["workshop", "class"]),
    default="workshop",
    show_default=True,
    help="workshop: one session, children pick any picture, data deleted at the end. "
    "class: meets regularly, the teacher sets up the players, data kept.",
)
@click.option("--names/--no-names", default=None, help="Let children type a first name.")
@click.option("--roster/--no-roster", default=None, help="Only the teacher adds players.")
@click.option(
    "--delete-at-end/--keep", "delete_at_end", default=None, help="Delete the data when it ends."
)
@click.option(
    "--class-lang",
    "class_lang",
    type=click.Choice(["en", "sk"]),
    help="The language children's devices open in (default: each device's own).",
)
@_profile_errors
def class_new(
    name: str,
    class_type: str,
    names: bool | None,
    roster: bool | None,
    delete_at_end: bool | None,
    class_lang: str | None,
) -> None:
    """Create a class or a workshop."""
    settings = {
        key: value
        for key, value in {"names": names, "roster": roster, "deleteAtEnd": delete_at_end}.items()
        if value is not None
    }
    info = _classes().create(name, class_type, lang=class_lang, **settings)
    s = info.settings
    click.echo(
        f"Created {info.type} {info.name!r}: "
        f"{'the teacher adds players' if s['roster'] else 'children pick a picture'}, "
        f"{'names allowed' if s['names'] else 'pictures only'}, "
        f"{'deleted' if s['deleteAtEnd'] else 'kept'} at the end."
    )
    click.echo(f"Start it with: codezoo class serve {info.name!r}")


@class_.command("list")
@_profile_errors
def class_list() -> None:
    """List classes and workshops on this computer."""
    store = _classes()
    found = store.classes()
    for info in found:
        count = len(store.players(info.id).profiles())
        click.echo(f"{info.name:<40}  {info.type:<8}  {count} player(s), created {info.created}")
    click.echo(f"{len(found)} class(es) in {store.root}")


@class_.command("add-player")
@click.argument("class_name")
@click.argument("name")
@click.option("--picture", required=True, help="One of the animal pictures (monkey, zebra, ...).")
@click.option("--cub", is_flag=True, help="Start in Cub mode (ages 6-8).")
@_profile_errors
def class_add_player(class_name: str, name: str, picture: str, cub: bool) -> None:
    """Add a player to a class's list."""
    profile = _classes().players(class_name).add(name, picture, cub=cub)
    click.echo(f"Added {profile.name} ({profile.picture}).")


@class_.command("add-level")
@click.argument("class_name")
@click.argument("level", type=click.Path(exists=True, dir_okay=False, path_type=Path))
@click.option(
    "--solution",
    type=click.Path(exists=True, dir_okay=False, path_type=Path),
    help="The reference solution (default: LEVEL.solution.py next to it).",
)
@_profile_errors
def class_add_level(class_name: str, level: Path, solution: Path | None) -> None:
    """Add your own level (from the level editor) to a class; it is checked first."""
    solution = solution or solution_path(level)
    try:
        data = json.loads(level.read_text(encoding="utf-8"))
        source = solution.read_text(encoding="utf-8")
    except (OSError, json.JSONDecodeError) as exc:
        raise click.ClickException(f"Can't read the level: {exc}") from None
    errors = _classes().add_level(class_name, data, source)
    if errors:
        raise click.ClickException("\n".join(errors))
    click.echo(f"Added level {data['id']}.")


@class_.command("export")
@click.argument("class_name")
@click.option("-o", "--output", type=click.Path(dir_okay=False, path_type=Path), required=True)
@_profile_errors
def class_export(class_name: str, output: Path) -> None:
    """Save the whole class to one file (every player as in `codezoo profile export`)."""
    data = _classes().export(class_name)
    output.write_text(json.dumps(data, indent=2), encoding="utf-8")
    click.echo(f"Saved {len(data['players'])} player(s) of {data['class']['name']} to {output}")


@class_.command("delete")
@click.argument("class_name")
@click.option("--yes", is_flag=True, help="Don't ask for confirmation.")
@_profile_errors
def class_delete(class_name: str, yes: bool) -> None:
    """Delete a class and all its players' progress."""
    store = _classes()
    info = store.find(class_name)
    if not yes:
        click.confirm(f"Delete {info.name} and all its players' progress?", abort=True)
    store.delete(info.id)
    click.echo(f"Deleted {info.name}.")


@class_.command("serve")
@click.argument("class_name")
@click.option(
    "--host",
    default="0.0.0.0",
    show_default=True,
    help="Address to listen on (0.0.0.0: every network of this computer).",
)
@click.option("--port", default=8765, show_default=True, help="Port to listen on.")
@click.option("--open/--no-open", "open_browser", default=True, help="Open the teacher's screen.")
@click.option(
    "--device-voice",
    is_flag=True,
    help="Read aloud with each device's own voice, even when natural voices are installed.",
)
@click.option(
    "--no-voice-download",
    is_flag=True,
    help="Don't fetch the natural voices when they are missing (about 126 MB, once).",
)
@click.option("--verbose", is_flag=True, help="Log every request.")
@_profile_errors
def class_serve(
    class_name: str,
    host: str,
    port: int,
    open_browser: bool,
    device_voice: bool,
    no_voice_download: bool,
    verbose: bool,
) -> None:
    """Run the classroom hub: children join over the local network with the class code."""
    import threading
    import webbrowser

    from mse_codezoo.hub import Hub, local_address
    from mse_codezoo.server import CodeZooServer

    store = _classes()
    holder: dict[str, Any] = {}

    def stop_soon() -> None:  # after the answer to "end the workshop" has gone out
        threading.Timer(1.0, holder["server"].shutdown).start()

    hub = Hub(store, class_name, on_end=stop_soon, start_paused=True)
    try:
        server = CodeZooServer(
            host, port, verbose=verbose, hub=hub, natural_voices=not device_voice
        )
    except OSError as exc:
        raise click.ClickException(_cannot_listen(host, port, exc)) from None
    holder["server"] = server
    real_port = server.server_address[1]
    address = local_address() if host in ("0.0.0.0", "::") else host
    hub.base_url = f"http://{address}:{real_port}/"
    teacher = f"http://localhost:{real_port}/teacher.html#key={hub.teacher_token}"
    info = hub.info()
    click.echo(f"Classroom hub for {info.name} ({info.type})")
    click.echo(f"  Children open:  {hub.base_url}   class code: {hub.code}")
    click.echo(f"  Teacher screen: {teacher}")
    click.echo(f"  {_voices_line(device_voice)}")
    _fetch_voices(device_voice, no_voice_download, indent="  ")
    click.echo("  Keep the teacher address to yourself: it opens the teacher's screen.")
    click.echo(
        '  Children who join wait until you press "Start the lesson" on the teacher\'s screen.'
    )
    click.echo("Press Ctrl+C to stop.")
    if open_browser:
        webbrowser.open(teacher)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        click.echo("\nBye!")
    finally:
        server.server_close()
    if hub.ended:
        click.echo("The workshop has ended and its data was deleted.")


# --- translations: a file for a translator to review, and its review read back ---


def _translation_format(path: Path, fmt: str | None) -> str:
    if fmt:
        return fmt
    return "xliff" if path.suffix.lower() in (".xlf", ".xliff", ".xml") else "csv"


@main.group()
def translations() -> None:
    """Every text and its translation, in a file for a translator to check."""


@translations.command("export")
@click.argument("file", type=click.Path(dir_okay=False, path_type=Path))
@click.option(
    "--format",
    "fmt",
    type=click.Choice(["csv", "xliff"]),
    default=None,
    help="csv: a spreadsheet, fix the 'translation' column or fill in 'reviewed'; "
    "xliff: for a translator's CAT tool. Default: from the file's ending "
    "(.xlf/.xliff -> xliff).",
)
@click.option("--lang", default="sk", show_default=True, help="The language to review.")
@click.option(
    "--area",
    "areas",
    multiple=True,
    type=click.Choice(["engine", "web", "concept", "level", "animal", "game", "checks"]),
    help="Only these kinds of text (repeat for several). Default: all.",
)
def translations_export(file: Path, fmt: str | None, lang: str, areas: tuple[str, ...]) -> None:
    """Write every English text with its translation to FILE."""
    from collections import Counter

    from mse_codezoo.translations import AREAS, collect, export_units

    fmt = _translation_format(file, fmt)
    units = collect(lang, areas or AREAS)
    file.write_text(export_units(units, fmt, lang), encoding="utf-8", newline="\n")
    counts = Counter(u.area for u in units)
    missing = sum(1 for u in units if u.status == "missing")
    same = sum(1 for u in units if u.status == "same as English")
    click.echo(
        f"Wrote {len(units)} texts to {file} ({fmt}): "
        + ", ".join(f"{area} {n}" for area, n in counts.items())
    )
    click.echo(f"{missing} not translated, {same} the same as in English.")
    if fmt == "csv":
        click.echo(
            "The translator fixes the 'translation' column in place (or writes the new "
            "text in 'reviewed') and anything to tell in 'comment'. Read it back with "
            f"`codezoo translations import {file.name}`."
        )


@translations.command("import")
@click.argument("file", type=click.Path(exists=True, dir_okay=False, path_type=Path))
@click.option(
    "--format",
    "fmt",
    type=click.Choice(["csv", "xliff"]),
    default=None,
    help="Default: from the file's ending.",
)
@click.option("--lang", default="sk", show_default=True, help="The language reviewed.")
@click.option("--dry-run", is_flag=True, help="Only show what would change.")
def translations_import(file: Path, fmt: str | None, lang: str, dry_run: bool) -> None:
    """Put the reviewed translations from FILE into the levels, packs and message files."""
    from mse_codezoo.translations import import_review

    fmt = _translation_format(file, fmt)
    review = import_review(file.read_text(encoding="utf-8"), fmt, lang, write=not dry_run)
    verb = "Would change" if dry_run else "Changed"
    click.echo(f"{verb} {len(review.changed)} translation(s).")
    for unit, new in review.changed:
        click.echo(f"  {unit.id}: {unit.target or '(none)'!r} -> {new!r}")
    for name in review.files:
        click.echo(f"Wrote {name}")
    for problem in review.problems:
        click.echo(f"Skipped {problem}", err=True)
    if review.unknown:
        click.echo(
            f"{len(review.unknown)} id(s) not found (the text moved or is gone): "
            + ", ".join(review.unknown[:10])
            + (" ..." if len(review.unknown) > 10 else ""),
            err=True,
        )
    if review.comments:
        click.echo("The translator's comments:")
        for key, comment in review.comments:
            click.echo(f"  {key}: {comment}")
    if review.problems:
        raise SystemExit(1)


# --- voice phrases: what can be said for each voice command, and its aliases --------------


def _phrases_format(path: Path, fmt: str | None) -> str:
    return fmt or ("json" if path.suffix.lower() == ".json" else "csv")


_phrases_format_option = click.option(
    "--format",
    "fmt",
    type=click.Choice(["csv", "json"]),
    default=None,
    help="Default: from the file's ending (.json -> json, else csv, for a spreadsheet).",
)


@main.group("voice-phrases")
def voice_phrases_() -> None:
    """What to say for each voice command, with aliases, in a file to edit."""


@voice_phrases_.command("export")
@click.argument("file", type=click.Path(dir_okay=False, path_type=Path))
@_phrases_format_option
@click.option(
    "--lang",
    "langs",
    multiple=True,
    type=click.Choice(LANGS),
    help="Only this language (repeat for several). Default: all.",
)
def voice_phrases_export(file: Path, fmt: str | None, langs: tuple[str, ...]) -> None:
    """Write every voice action with its command and aliases to FILE."""
    from mse_codezoo import voice_phrases as vp

    fmt = _phrases_format(file, fmt)
    langs = tuple(lang for lang in vp.LANGS if not langs or lang in langs)
    rows = vp.load_phrases()
    file.write_text(vp.export_phrases(fmt, langs, rows), encoding="utf-8", newline="\n")
    click.echo(
        f"Wrote {len(rows)} actions to {file} ({fmt}): "
        + ", ".join(f"{lang} {sum(len(row[lang]) - 1 for row in rows)} aliases" for lang in langs)
    )
    if fmt == "csv":
        click.echo(
            "Aliases are separated by |. Keep the words in braces, like {n}: they are slots."
        )
    click.echo(f"Read it back with `codezoo voice-phrases import {file.name}`.")


@voice_phrases_.command("import")
@click.argument("file", type=click.Path(exists=True, dir_okay=False, path_type=Path))
@_phrases_format_option
@click.option("--dry-run", is_flag=True, help="Only show what would change.")
def voice_phrases_import(file: Path, fmt: str | None, dry_run: bool) -> None:
    """Put the commands and aliases from FILE into the game (web/voice-phrases.js)."""
    from mse_codezoo.voice_phrases import import_phrases

    try:
        text = file.read_text(encoding="utf-8")
        report = import_phrases(text, _phrases_format(file, fmt), write=not dry_run)
    except UnicodeDecodeError:
        raise click.ClickException(
            f"{file} isn't in UTF-8. In Excel save it as 'CSV UTF-8'."
        ) from None
    except ValueError as error:
        raise click.ClickException(f"{file} can't be read: {error}") from None
    verb = "Would change" if dry_run else "Changed"
    click.echo(f"{verb} {len(report.changed)} action(s).")
    for action, lang, old, new in report.changed:
        click.echo(f"  {action} ({lang}): {' | '.join(old)} -> {' | '.join(new)}")
    if report.written:
        click.echo("Wrote mse_codezoo/web/voice-phrases.js")
    if report.unknown:
        click.echo("Not an action (left alone): " + ", ".join(report.unknown), err=True)
    for problem in report.problems:
        click.echo(f"Skipped {problem}", err=True)
    if report.problems:
        raise SystemExit(1)


# --- block icons: SVG files for a designer, and their work read back ---------------------


@main.group()
def icons() -> None:
    """The block icons as SVG files, for a designer to review and redraw."""


@icons.command("export")
@click.argument("folder", type=click.Path(file_okay=False, path_type=Path))
def icons_export(folder: Path) -> None:
    """Write every block icon to FOLDER: an SVG file each, a preview sheet and the rules."""
    from mse_codezoo.block_icons import export_icons

    count = export_icons(folder)
    click.echo(f"Wrote {count} icons to {folder}: .svg files, icons.json, preview.html, README")
    click.echo(f"The designer edits the .svg files and colours: `codezoo icons import {folder}`")


@icons.command("import")
@click.argument("folder", type=click.Path(exists=True, file_okay=False, path_type=Path))
@click.option("--dry-run", is_flag=True, help="Only show what would change.")
def icons_import(folder: Path, dry_run: bool) -> None:
    """Read the designer's SVG files from FOLDER into the block icons (web/block-icons.js)."""
    from mse_codezoo.block_icons import import_icons

    report = import_icons(folder, write=not dry_run)
    verb = "Would change" if dry_run else "Changed"
    names = ", ".join(name for name, _, _ in report.changed)
    click.echo(f"{verb} {len(report.changed)} icon(s)" + (f": {names}" if names else "."))
    if report.written:
        click.echo("Wrote mse_codezoo/web/block-icons.js")
    for note in report.notes:
        click.echo(f"  note: {note}")
    if report.unknown:
        click.echo("Not an icon's file (left alone): " + ", ".join(report.unknown), err=True)
    for problem in report.problems:
        click.echo(f"Skipped {problem}", err=True)
    if report.problems:
        raise SystemExit(1)


# --- pilots (phase 6) ---------------------------------------------------------------------


@main.group()
def voices() -> None:
    """Natural voices for read aloud: which are there, and fetching them ahead of time."""


@voices.command("list")
def voices_list() -> None:
    """The natural voices in the voices folder, and the ones CodeZoo would still fetch."""
    from mse_codezoo import voice

    click.echo(f"Voices folder: {voice.voices_dir()}")
    files = voice.voice_files()
    for lang, path in sorted(files.items()):
        click.echo(f"  {lang}: {path.stem}")
    for download in voice.missing_downloads():
        size = download.size / 1e6
        click.echo(
            f"  {download.lang}: none yet ({download.name}, {size:.0f} MB: codezoo voices download)"
        )
    if not files and not voice.missing_downloads():
        click.echo("  none")


@voices.command("download")
@click.option(
    "--lang",
    "langs",
    multiple=True,
    type=click.Choice(["sk", "en"]),
    help="Only this language (repeat for more). Default: every language without a voice.",
)
def voices_download(langs: tuple[str, ...]) -> None:
    """Fetch the natural voices now (serve and the classroom hub otherwise do it on their
    first start): from huggingface.co, checked file by file."""
    from mse_codezoo import voice

    wanted = [d for d in voice.missing_downloads() if not langs or d.lang in langs]
    if not wanted:
        click.echo("Every language already has a voice (codezoo voices list).")
        return
    for download in wanted:
        with click.progressbar(length=download.size, label=download.name) as bar:
            last = [0]

            def moved(done: int, _total: int, bar: Any = bar, last: list[int] = last) -> None:
                bar.update(done - last[0])
                last[0] = done

            try:
                voice.download_voice(download, progress=moved)
            except voice.DownloadError as exc:
                raise click.ClickException(f"{download.name} could not be fetched: {exc}") from None
        click.echo(f"  {download.credit}")


@main.group("pilot")
def pilot_() -> None:
    """Pilot data: an anonymised export from this computer, and the report from many exports."""


@pilot_.command("export")
@click.option("-o", "--output", type=click.Path(dir_okay=False, path_type=Path), required=True)
@_profile_errors
def pilot_export(output: Path) -> None:
    """Save this computer's pilot data (no names, pictures or programs) to a file."""
    from mse_codezoo import pilot

    store = _store()
    _ask_pin(store)
    data = pilot.export(store, _all_levels())
    click.echo("The file holds:")
    for line in pilot.describe_export(data):
        click.echo(f"  - {line}")
    output.write_text(json.dumps(data, indent=2), encoding="utf-8")
    click.echo(f"Saved {len(data['players'])} player(s) to {output}")


METRIC_NAMES = {
    "moduleCompletion": ("Module completion", "share", ">="),
    "medianMinutesToFirstStar": ("Median minutes to the first star", "minutes", "<="),
    "solvedBeforeLastHint": ("Solved before the last hint", "share", ">="),
    "worstDropOff": ("Worst drop-off on one level", "share", "<="),
    "learningGainShare": ("Better after the module than before", "share", ">="),
    "playAgainShare": ("Want to play again (4-5 of 5)", "share", ">="),
}


def _metric(value: float | None, kind: str) -> str:
    if value is None:
        return "no data"
    return f"{value:.0%}" if kind == "share" else f"{value:.1f}"


@pilot_.command("report")
@click.argument("files", nargs=-1, required=True, type=ProgramPath)
@click.option("-o", "--output", type=click.Path(dir_okay=False, path_type=Path))
def pilot_report(files: tuple[Path, ...], output: Path | None) -> None:
    """Merge pilot exports into the pilot metrics table (Markdown), each with its target."""
    from mse_codezoo import pilot

    try:
        loaded = [json.loads(f.read_text(encoding="utf-8")) for f in files]
        result = pilot.report(loaded)
    except (OSError, json.JSONDecodeError, ValueError, KeyError, TypeError) as exc:
        raise click.ClickException(f"Can't read the pilot files: {exc}") from None
    lines = [
        f"# Pilot report ({result['players']} players, {len(files)} file(s))",
        "",
        "| Metric | Value | Target | Met |",
        "| --- | --- | --- | --- |",
    ]
    for row in result["metrics"]:
        name, kind, sign = METRIC_NAMES[row["metric"]]
        met = {True: "yes", False: "no", None: "-"}[row["met"]]
        value, target = _metric(row["value"], kind), _metric(row["target"], kind)
        lines.append(f"| {name} | {value} | {sign} {target} | {met} |")
    lines += [
        "",
        f"Level with the most drop-off: {result['worstLevel'] or '-'}",
        f"Players with both concept checks in a module: {result['checkPairs']}",
        f"Errors the page saw: {result['errors']}",
    ]
    text = "\n".join(lines) + "\n"
    if output:
        output.write_text(text, encoding="utf-8")
        click.echo(f"wrote {output}")
    else:
        click.echo(text, nl=False)


@main.command("teacher")
@click.option("--port", default=8765, show_default=True, help="Port to listen on.")
@click.option(
    "--device-voice",
    is_flag=True,
    help="Read aloud with each device's own voice, even when natural voices are installed.",
)
@click.option(
    "--no-voice-download",
    is_flag=True,
    help="Don't fetch the natural voices when they are missing (about 126 MB, once).",
)
@click.pass_context
@_profile_errors
def teacher(ctx: click.Context, port: int, device_voice: bool, no_voice_download: bool) -> None:
    """Start a class or workshop step by step (what the one-file teacher app runs)."""
    ctx.ensure_object(dict)
    store = _classes()
    found = store.classes()
    click.echo("CodeZoo classroom hub: children join from tablets on this network.\n")
    for number, info in enumerate(found, 1):
        click.echo(f"  {number}. {info.name} ({info.type})")
    click.echo(f"  {len(found) + 1}. a new class or workshop")
    choice = click.prompt("Which one", type=click.IntRange(1, len(found) + 1), default=1)
    if choice <= len(found):
        name = found[choice - 1].name
    else:
        name = click.prompt("Name of the class or workshop")
        kind = click.prompt(
            "Type (workshop: one session, data deleted at the end; class: meets regularly)",
            type=click.Choice(["workshop", "class"]),
            default="workshop",
        )
        name = store.create(name, kind).name
    ctx.invoke(
        class_serve,
        class_name=name,
        host="0.0.0.0",
        port=port,
        open_browser=True,
        device_voice=device_voice,
        no_voice_download=no_voice_download,
    )


# --- plugins: other packages that add commands and pages (plugins.py) ---------------------


def _plugin_warning(text: str) -> None:
    click.echo(text, err=True)


@main.command("plugins")
def plugins_list() -> None:
    """The installed plugins: packages that add commands and pages to CodeZoo."""
    from mse_codezoo.plugins import plugins

    loaded = plugins()  # what went wrong was said when they were loaded
    for name, package in loaded.packages.items():
        click.echo(f"{name}  ({package})")
    if not loaded.packages:
        click.echo('No plugins. See the README\'s "Plugins" section.')


def _add_plugin_commands() -> None:
    from mse_codezoo.plugins import plugins

    plugins(_plugin_warning).add_commands(main)


_add_plugin_commands()
