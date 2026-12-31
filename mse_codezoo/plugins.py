"""Plugins: other packages that add commands and web pages to CodeZoo.

The same idea as Simon Willison's LLM: `pluggy <https://pluggy.readthedocs.io/>`_ hooks,
found through entry points once both packages are installed::

    # the plugin's pyproject.toml
    [project.entry-points.codezoo]
    my-plugin = "my_package.codezoo_plugin"

    # my_package/codezoo_plugin.py
    import pluggy
    hookimpl = pluggy.HookimplMarker("codezoo")

    @hookimpl
    def register_commands(cli): ...

    @hookimpl
    def register_web(register):
        register("my-plugin", {"": WEB_FOLDER}, module="codezoo.js")

A plugin that fails is left out with a message; the game starts without it. Plugins can run
any code, so a grown-up installs them outside the game. ``CODEZOO_LOAD_PLUGINS`` names the
ones to load (with commas); set but empty, it loads none, as the tests do.

Only cli.py and webbuild.py use this, and pluggy is imported when they do: the engine (and
the server module, in the offline build) runs without it.
"""

from __future__ import annotations

import os
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

GROUP = "codezoo"
SWITCH = "CODEZOO_LOAD_PLUGINS"
NAME = re.compile(r"^[a-z][a-z0-9-]{0,40}$")  # it becomes a part of an address


@dataclass(frozen=True)
class WebPart:
    """What a plugin adds to the web page, served under ``/plugins/<name>/``."""

    name: str
    # address under the plugin's -> folder; "" is the plugin's own web folder, the others
    # may be missing (a model that isn't downloaded yet)
    folders: Mapping[str, Path]
    # the JavaScript module the main page loads; it exports setup(codezoo) (web/plugins.js)
    module: str = ""
    # extra headers for its files, such as a Content-Security-Policy
    headers: Mapping[str, str] = field(default_factory=dict)
    # the Games page loads the module too
    games: bool = False

    def file(self, relative: str) -> Path | None:
        """The file for an address under this plugin's, or None; never outside its folders."""
        first, _, rest = relative.partition("/")
        prefix, inner = (first, rest) if first and first in self.folders else ("", relative)
        folder = self.folders.get(prefix)
        if folder is None or not inner:
            return None
        root = folder.resolve()
        target = (root / inner).resolve()
        return target if target.is_relative_to(root) and target.is_file() else None


def listing(parts: list[WebPart]) -> list[dict[str, Any]]:
    """``/plugins/index.json``: the modules the main page loads; the Games page only
    those with "games"."""
    return [
        {"name": p.name, "module": f"plugins/{p.name}/{p.module}"}
        | ({"games": True} if p.games else {})
        for p in parts
        if p.module
    ]


class Plugins:
    def __init__(self) -> None:
        self.errors: list[str] = []  # what was left out, and why
        self.packages: dict[str, str] = {}  # plugin -> "package 1.0"
        self._manager: Any = None

    def load(self, warn: Callable[[str], None] = lambda text: None) -> Plugins:
        wanted = os.environ.get(SWITCH)
        names = None if wanted is None else {n.strip() for n in wanted.split(",") if n.strip()}
        self._warn = warn
        from importlib.metadata import entry_points

        found = [e for e in entry_points(group=GROUP) if names is None or e.name in names]
        if names:
            for name in sorted(names - {e.name for e in found}):
                self._left_out(name, "not installed")
        if not found:
            return self
        import pluggy

        spec = pluggy.HookspecMarker(GROUP)

        class Hooks:
            @spec
            def register_commands(self, cli: Any) -> None:
                """Add click commands to the ``codezoo`` group."""

            @spec
            def register_web(self, register: Any) -> None:
                """Call ``register(name, folders, module="", headers={}, games=False)``
                (WebPart)."""

        self._manager = pluggy.PluginManager(GROUP)
        self._manager.add_hookspecs(Hooks)
        for entry in sorted(found, key=lambda e: e.name):
            try:
                self._manager.register(entry.load(), name=entry.name)
            except Exception as exc:  # whatever a plugin does wrong, the game starts
                self._left_out(entry.name, exc)
                continue
            dist = entry.dist
            self.packages[entry.name] = f"{dist.name} {dist.version}" if dist else "?"
        return self

    def _left_out(self, name: str, why: object) -> None:
        text = f"Plugin {name} was left out: {why}"
        self.errors.append(text)
        self._warn(text)

    def _each(self, hook: str, **arguments: Any) -> None:
        """Call a hook plugin by plugin, so one that fails doesn't stop the others."""
        if self._manager is None:
            return
        everyone = dict(self._manager.list_name_plugin())
        for name in list(self.packages):
            others = [plugin for other, plugin in everyone.items() if other != name]
            try:
                self._manager.subset_hook_caller(hook, others)(**arguments)
            except Exception as exc:
                self._left_out(name, exc)

    def add_commands(self, cli: Any) -> None:
        self._each("register_commands", cli=cli)

    def web_parts(self) -> list[WebPart]:
        parts: dict[str, WebPart] = {}

        def register(
            name: str,
            folders: Mapping[str, Path],
            module: str = "",
            headers: Mapping[str, str] | None = None,
            games: bool = False,
        ) -> None:
            if not NAME.match(name):
                raise ValueError(f"{name!r} can't be a part of an address (a-z, 0-9 and -)")
            if name in parts:
                raise ValueError(f"the name {name!r} is taken")
            parts[name] = WebPart(name, dict(folders), module, dict(headers or {}), games)

        self._each("register_web", register=register)
        return list(parts.values())


_plugins: Plugins | None = None


def plugins(warn: Callable[[str], None] = lambda text: None) -> Plugins:
    """The installed plugins, loaded once."""
    global _plugins
    if _plugins is None:
        _plugins = Plugins().load(warn)
    return _plugins
