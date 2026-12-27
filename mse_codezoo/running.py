"""A CodeZoo that already runs on a port: found and stopped, for ``codezoo serve --forced``.

Only a ``codezoo serve`` is ever stopped. Another program isn't, and a classroom hub isn't either:
children may be in it, and stopping a workshop would lose it.
"""

from __future__ import annotations

import json
import os
import re
import signal
import subprocess
import sys

# "...\\codezoo.exe" serve, codezoo serve, python -m mse_codezoo serve; not "codezoo class serve"
SERVE = re.compile(r"""(^|[\\/\s"'])(codezoo(\.exe)?|mse_codezoo)["']?\s+serve(\s|$)""", re.I)


class CannotStop(Exception):
    """Why nothing was stopped."""


def is_serve(command: str) -> bool:
    return SERVE.search(command) is not None


def _output(*command: str) -> str:
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=30, errors="replace")
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise CannotStop(f"can't find out what uses the port ({exc})") from None
    return done.stdout.strip()


def listeners(port: int) -> dict[int, str]:
    """The programs that listen on the port: {process id: its command line}."""
    if sys.platform == "win32":
        script = (
            f"$ids = Get-NetTCPConnection -LocalPort {port} -State Listen"
            " -ErrorAction SilentlyContinue | Select-Object -Expand OwningProcess -Unique;"
            "ConvertTo-Json -Compress @($ids | ForEach-Object {"
            ' $p = Get-CimInstance Win32_Process -Filter "ProcessId=$_";'
            " @{ id = $_; command = [string]$p.CommandLine } })"
        )
        found = _output("powershell", "-NoProfile", "-NonInteractive", "-Command", script)
        return {one["id"]: one["command"] for one in json.loads(found or "[]")}
    ids = _output("lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN", "-t").split()
    return {int(one): _output("ps", "-o", "command=", "-p", one) for one in ids}


def stop_serve(port: int) -> list[int]:
    """Stop the ``codezoo serve`` on this port and give its process ids. Raises CannotStop, with
    nothing stopped, when it is something else."""
    found = listeners(port)
    if not found:
        raise CannotStop(f"can't find what uses port {port}")
    for process, command in found.items():
        if not is_serve(command):
            what = command or "a program that can't be looked at"
            raise CannotStop(
                f"port {port} is used by something other than `codezoo serve`, so it was left"
                f" alone: {what} (process {process})"
            )
    for process in found:
        try:
            os.kill(process, signal.SIGTERM)
        except ProcessLookupError:
            pass  # gone meanwhile
        except OSError as exc:
            raise CannotStop(f"process {process} can't be stopped: {exc}") from None
    return list(found)
