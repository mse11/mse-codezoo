"""`codezoo serve --forced`: stops a `codezoo serve` on the port, and nothing else."""

import socket

import pytest
from click.testing import CliRunner

from mse_codezoo import running
from mse_codezoo.cli import main


@pytest.mark.parametrize(
    ("command", "serve"),
    [
        (r'"C:\py\python.exe"  "D:\zoo\.venv\Scripts\codezoo.exe" serve --open', True),
        ("/usr/bin/python3 /home/a/.venv/bin/codezoo serve", True),
        ("python -m mse_codezoo serve --port 8765", True),
        ("codezoo class serve Frogs", False),  # children may be in it
        ("codezoo class --data-dir x serve Frogs", False),
        ("codezoo teacher", False),
        ("python -m http.server 8765", False),
        ("node /work/mse-codezoo/server.js serve", False),
        ("", False),
    ],
)
def test_only_codezoo_serve_is_taken_for_one(command, serve):
    assert running.is_serve(command) is serve


@pytest.fixture
def busy():
    with socket.socket() as taken:
        taken.bind(("127.0.0.1", 0))
        taken.listen()
        yield taken.getsockname()[1]


def test_another_program_is_left_alone(busy, monkeypatch, tmp_path):
    killed = []
    monkeypatch.setattr(running.os, "kill", lambda *args: killed.append(args))
    monkeypatch.setattr(running, "listeners", lambda port: {7: "codezoo serve", 8: "nginx"})
    args = ["serve", "--port", str(busy), "--no-voice-download", "--data-dir", str(tmp_path)]
    done = CliRunner().invoke(main, [*args, "--forced"])
    assert done.exit_code == 1 and "left alone: nginx" in done.output
    assert killed == []  # not even the one that is CodeZoo
    plain = CliRunner().invoke(main, args)
    assert plain.exit_code == 1 and "--forced" in plain.output


def test_the_codezoo_on_the_port_is_stopped(monkeypatch):
    killed = []
    monkeypatch.setattr(running.os, "kill", lambda process, _: killed.append(process))
    monkeypatch.setattr(running, "listeners", lambda port: {7: "codezoo serve --open"})
    assert running.stop_serve(8765) == [7] and killed == [7]
    monkeypatch.setattr(running, "listeners", lambda port: {})
    with pytest.raises(running.CannotStop):
        running.stop_serve(8765)
