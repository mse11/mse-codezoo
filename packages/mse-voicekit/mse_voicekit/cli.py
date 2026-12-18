"""``mse-voicekit``: teach and test voice commands for any word list."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import click

from mse_voicekit import __version__, model, sentences
from mse_voicekit import words as word_lists

WordFile = click.Path(exists=True, dir_okay=False, path_type=Path)


@click.group(context_settings={"help_option_names": ["-h", "--help"]})
@click.version_option(__version__, prog_name="mse-voicekit")
def main() -> None:
    """Private speech recognition in the browser: commands in your own words (experimental)."""
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is not None:
            reconfigure(errors="replace")  # a console that can't show "ľ" shows "?"


def _need_model(source: Path | None = None) -> None:
    try:
        model.download(click.echo, source)
    except model.DownloadError as exc:
        raise click.ClickException(str(exc)) from None


@main.command()
@click.option(
    "--words",
    "files",
    multiple=True,
    type=WordFile,
    help="A word list (repeat for several languages). Default: CodeZoo's commands.",
)
@click.option("--port", default=8795, show_default=True, help="Port to listen on.")
@click.option("--open/--no-open", "open_browser", default=True, help="Open the page.")
def serve(files: tuple[Path, ...], port: int, open_browser: bool) -> None:
    """Teach the words of a list and test them, in the browser on this computer."""
    import webbrowser

    from mse_voicekit.server import make_server

    try:
        lists = [word_lists.load(file) for file in files] or None
    except word_lists.WordListError as exc:
        raise click.ClickException(str(exc)) from None
    _need_model()
    try:
        server = make_server(port, lists)
    except OSError as exc:
        raise click.ClickException(f"cannot listen on port {port}: {exc}") from None
    url = f"http://localhost:{server.server_address[1]}/"
    click.echo(f"Teach your words at {url}  (Ctrl+C stops)")
    if open_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        click.echo("\nBye!")
    finally:
        server.server_close()


@main.command()
@click.argument("files", nargs=-1, required=True, type=WordFile)
def check(files: tuple[Path, ...]) -> None:
    """Find mistakes in word lists, and words that will be hard to tell apart."""
    failed = False
    for file in files:
        try:
            report = word_lists.check(json.loads(file.read_text(encoding="utf-8")))
        except ValueError as exc:
            report = word_lists.Report(errors=[f"not JSON: {exc}"])
        for error in report.errors:
            click.echo(f"{file.name}: error: {error}")
        for warning in report.warnings:
            click.echo(f"{file.name}: {warning}")
        if not report.errors and not report.warnings:
            click.echo(f"{file.name}: fine")
        failed = failed or bool(report.errors)
    if failed:
        raise SystemExit(1)


@main.command()
@click.option(
    "--from",
    "source",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    help="Copy the files from this folder when they are there, instead of the internet.",
)
@click.option(
    "--sentences",
    "languages",
    multiple=True,
    type=click.Choice(sorted(sentences.LANGUAGES)),
    help="Also make the model for whole sentences in this language (repeat for several): "
    "about 300 MB fetched, 80 MB kept.",
)
def download(source: Path | None, languages: tuple[str, ...]) -> None:
    """Get the speech model ahead of time (about 480 MB, once)."""
    if model.missing():
        _need_model(source)
    else:
        model.write_manifest()
        click.echo("Already there: the speech model")
    for language in languages:
        try:
            sentences.prepare(language, click.echo, source)
        except model.DownloadError as exc:
            raise click.ClickException(str(exc)) from None
    click.echo(f"Ready in {model.home()}")
