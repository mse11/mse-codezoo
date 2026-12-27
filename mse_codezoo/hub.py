"""The classroom hub behind ``codezoo class serve`` (phase 5): one class on the local network.

The teacher's computer runs the usual web server, listening on the local network instead
of only on this computer. Children open the hub's address (or scan the QR code on the
teacher's screen with their device's own camera app) and join with the class code; the
engine, the levels and the class's players all live on the teacher's computer. Nothing
goes to the internet.

Two keys guard the API:

* the **class code** (``X-Class-Code`` header), shown on the teacher's screen; a new one
  is made every time the hub starts and when the teacher ends the class. Wrong codes are
  counted per device, and too many in a row wait a few minutes.
* the **teacher's key** (``X-Teacher-Token``), printed in the terminal as part of the
  teacher page's address; only the teacher screen has it.

Routes on top of ``server.dispatch``:

    POST /api/class/join {code}             -> the class, its players, free pictures
    GET  /api/class/state                   -> paused, locked, assigned levels, shares count
    POST /api/class/me {picture, name?}     -> a new player (when children may add themselves)
    POST /api/class/import {data}           -> a player from a home export file
    POST /api/class/export {profile}        -> that player's progress, to take home
    GET  /api/class/shares                  -> programs and levels the teacher approved
    POST /api/class/share {profile, kind, title, payload}
    POST /api/class/report {share}          -> hides a share until the teacher looks at it
    POST /api/class/screen {profile, level, title?, animal?, text, run?}
                                            -> what this child has open now, for "Watch"
    POST /api/class/message {profile, quick | text}  a message to the teacher: one of the quick
                                            replies, or text when children may type names
    POST /api/class/snapshot {profile, html, width, height}
                                            -> a still copy of this child's page, sent while
                                               the teacher looks (state says "snapshot": true)
    POST /api/class/file {profile, message} -> a picture or sound the teacher sent this child
    (GET /api/class/state?profile= also gives that child's messages with the teacher)

Game mode on the hub (phase 8): games and shared worlds (``/api/room/*``, see
``gamerooms.py``) need the class code like everything else; the event stream
(``GET /api/room/events``) takes it as ``?code=`` because a browser's EventSource can't
send headers. Only the class's own players can open or join a world. "Pause" stops every
game and every shared world; ending the class closes the worlds.

    GET  /api/teacher/overview              -> everything the teacher's screen shows
    POST /api/teacher/settings {roster?, names?, deleteAtEnd?, locked?, assigned?, cub?,
                              lang?, views?, sounds?, themes?,
                              panes?, blockFilters?}
    POST /api/teacher/player/cub {profile, on}   Cub mode for one child (phase 7)
    POST /api/teacher/player/settings {profile, views?: class|2d|3d|both,
                                      lang?: class|device|en|sk}  one child's own settings
    POST /api/teacher/pause {paused}
    POST /api/teacher/player {name, picture}          (also /rename, /remove, /report, /export)
    POST /api/teacher/player/screen {profile}  -> that child's open level, program, last run
    POST /api/teacher/player/snapshot {profile}  -> the latest copy of that child's page
    POST /api/teacher/player/messages {profile}  -> the chat with that child (marks it read)
    POST /api/teacher/player/message {profile, text}  a message to that child
    POST /api/teacher/player/file {profile, kind, name, data}  a picture or sound for that
                                            child (`data`: a data: URL); /player/file/get
                                            {profile, message} gives one back
    POST /api/teacher/level {level, solution}         (also /remove {id})
    POST /api/teacher/share {share, status}           approved | rejected | deleted
    POST /api/teacher/export                -> the whole class as one file
    POST /api/teacher/code                  -> a new class code
    POST /api/teacher/end                   -> ends the class (a workshop deletes its data)

Grown-up routes (``/api/parent/*``) and adding players through ``/api/profiles`` are closed
in a class: the teacher's screen does that. Standard library only.
"""

from __future__ import annotations

import hmac
import re
import secrets
import socket
import threading
import time
from collections.abc import Callable, Mapping
from http import HTTPStatus
from typing import Any
from urllib.parse import unquote

from mse_codezoo import concepts as concept_map
from mse_codezoo import extras, gamerooms, pilot, qr
from mse_codezoo.classes import (
    CLASS_PICTURES,
    LEVEL_ID,
    ClassError,
    ClassInfo,
    ClassStore,
    new_code,
    normalize_code,
)
from mse_codezoo.i18n import t
from mse_codezoo.profiles import MISTAKE_KINDS, PRACTICE_AFTER, ProfileStore, module_name
from mse_codezoo.server import ApiError, _all_levels, dispatch, list_levels

MAX_FAILURES = 10  # wrong class codes from one device ...
FAILURE_WINDOW = 300  # ... within this many seconds, then it waits
LOCKED = HTTPStatus.LOCKED  # 423: the class is paused


def local_address() -> str:
    """This computer's address on the local network (no packet is sent)."""
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(("10.255.255.255", 1))
        return probe.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        probe.close()


class Hub:
    def __init__(
        self,
        classes: ClassStore,
        class_ref: str,
        *,
        base_url: str = "/",
        on_end: Callable[[], None] | None = None,
        start_paused: bool = False,
    ) -> None:
        self.classes = classes
        self.class_id = classes.find(class_ref).id
        self.base_url = base_url  # "http://192.168.1.20:8765/": what the QR code points to
        self.on_end = on_end
        self.code = new_code()
        self.teacher_token = secrets.token_urlsafe(18)
        # `class serve` starts paused: children who join wait on a "getting ready" screen
        # until the teacher has set up the lesson and lets everyone play
        self.paused = start_paused
        self.started = not start_paused
        self.ended = False
        self.lock = threading.RLock()  # one request at a time: files stay consistent
        self.failures: dict[str, list[float]] = {}
        # "Watch" on the teacher's screen: each child's open level, program and last run, as
        # their page last sent it. Kept in memory only: it is gone when the hub stops.
        self.screens: dict[str, dict[str, Any]] = {}
        # the chat between the teacher and each child, also in memory only; `unread` counts
        # the child's messages the teacher hasn't opened yet
        self.chats: dict[str, list[dict[str, Any]]] = {}
        self.unread: dict[str, int] = {}
        self.chat_seq = 0
        # the pictures and sounds in the chats, by message id: {"profile", "data"}
        self.files: dict[int, dict[str, str]] = {}
        # the copy of each child's page ("Look"), and when the teacher last looked: a child's
        # page sends copies only while the teacher is looking at that child
        self.snapshots: dict[str, dict[str, Any]] = {}
        self.looked: dict[str, float] = {}
        self.snapshot_seq = 0
        # shared game worlds stop ticking while the class is paused
        gamerooms.ROOMS.paused = lambda: self.paused

    # --- addresses -------------------------------------------------------------------

    @property
    def join_url(self) -> str:
        """What the QR code and the shared link open: the class code, and the class's
        language when the teacher picked one."""
        lang = self.info().public()["lang"]
        return f"{self.base_url}?class={self.code}" + (f"&lang={lang}" if lang else "")

    @property
    def teacher_url(self) -> str:
        return f"{self.base_url}teacher.html#key={self.teacher_token}"

    # --- the class ---------------------------------------------------------------------

    def info(self) -> ClassInfo:
        return self.classes.find(self.class_id)

    def players(self) -> ProfileStore:
        return self.classes.players(self.class_id)

    def _public(self) -> dict[str, Any]:
        info = self.info()
        store = self.players()
        profiles = store.profiles()
        return {
            "class": info.public(),
            "players": [{"id": p.id, "name": p.name, "picture": p.picture} for p in profiles],
            "pictures": list(CLASS_PICTURES),
            "paused": self.paused,
        }

    def _state(self) -> dict[str, Any]:
        info = self.info()
        return {
            "name": info.name,
            "type": info.type,
            "paused": self.paused,
            "started": self.started,
            "views": info.public()["views"],
            "sounds": info.public()["sounds"],
            "themes": info.public()["themes"],
            "panes": info.public()["panes"],
            "blockFilters": info.public()["blockFilters"],
            "locked": bool(info.settings["locked"]),
            "assigned": list(info.settings["assigned"]),
            "shares": len(self.classes.shares(self.class_id, "approved")),
        }

    # --- requests ----------------------------------------------------------------------

    def handle(
        self,
        method: str,
        path: str,
        query: dict[str, str],
        body: dict[str, Any],
        headers: Mapping[str, str],
        client: str,
    ) -> Any:
        if path == "/api/status" and method == "GET":
            return {"ok": True}  # the page's "is the server there?" check: no code, no lock
        with self.lock:
            if path == "/api/info" and method == "GET":
                data = dispatch(method, path, query, body, self.players())
                if not self.ended:
                    info = self.info()
                    data["hub"] = {
                        "name": info.name,
                        "type": info.type,
                        "lang": info.public()["lang"],
                    }
                return data
            if path.startswith("/api/teacher/"):
                self._check_teacher(headers)
                if self.ended:
                    raise ApiError(HTTPStatus.GONE, t("This class has ended."))
                return self._teacher(method, path.removeprefix("/api/teacher/"), body)
            if self.ended:
                raise ApiError(HTTPStatus.GONE, t("This class has ended. Thank you for playing!"))
            if path == "/api/class/join" and method == "POST":
                return self._join(body, client)
            if not self._is_teacher(headers):  # the teacher may open levels and the editor
                code = headers.get("X-Class-Code") or ""
                if path == "/api/room/events" and method == "GET":
                    code = code or query.get("code", "")
                self._check_code({"X-Class-Code": code})
            if path.startswith("/api/class/"):
                return self._class(method, path.removeprefix("/api/class/"), body, query)
            return self._game(method, path, query, body)

    def _is_teacher(self, headers: Mapping[str, str]) -> bool:
        key = headers.get("X-Teacher-Token") or ""
        return hmac.compare_digest(key.encode(), self.teacher_token.encode())

    def _check_teacher(self, headers: Mapping[str, str]) -> None:
        if not self._is_teacher(headers):
            raise ApiError(HTTPStatus.FORBIDDEN, t("This is the teacher's screen."))

    def _check_code(self, headers: Mapping[str, str]) -> None:
        code = normalize_code(headers.get("X-Class-Code") or "")
        if not hmac.compare_digest(code.encode(), self.code.encode()):
            raise ApiError(
                HTTPStatus.FORBIDDEN,
                t("Join the class first: type the class code from the teacher's screen."),
            )

    def _join(self, body: dict[str, Any], client: str) -> dict[str, Any]:
        now = time.monotonic()
        recent = [s for s in self.failures.get(client, []) if now - s < FAILURE_WINDOW]
        self.failures[client] = recent
        if len(recent) >= MAX_FAILURES:
            raise ApiError(
                HTTPStatus.TOO_MANY_REQUESTS,
                t("Too many wrong codes. Wait a few minutes, then try again."),
            )
        code = normalize_code(body.get("code") or "")
        if not hmac.compare_digest(code.encode(), self.code.encode()):
            recent.append(now)
            raise ApiError(
                HTTPStatus.FORBIDDEN, t("That class code isn't right. Check the teacher's screen.")
            )
        self.failures.pop(client, None)
        return {**self._public(), "code": self.code}

    def _game(self, method: str, path: str, query: dict[str, str], body: dict[str, Any]) -> Any:
        """The usual routes, with the class's players and levels and the teacher's rules."""
        # the grown-up area and the family player list (with everyone's stars) are closed
        if path.startswith("/api/parent/") or path == "/api/profiles":
            raise ApiError(
                HTTPStatus.FORBIDDEN, t("In a class, the teacher's screen has these settings.")
            )
        if method == "GET" and path.startswith("/api/levels/"):
            if not LEVEL_ID.match(unquote(path.removeprefix("/api/levels/"))):
                raise ApiError(HTTPStatus.NOT_FOUND, "no such level")
        info = self.info()
        assigned = list(info.settings["assigned"])
        locked = bool(info.settings["locked"]) and bool(assigned)
        playing = ("/api/run", "/api/pond", "/api/game/start", "/api/game/tick", "/api/game/test")
        playing += ("/api/room/open", "/api/room/start", "/api/room/keys", "/api/dance")
        if method == "POST" and path in ("/api/room/open", "/api/room/join"):
            if not any(p.id == body.get("profile") for p in self.players().profiles()):
                raise ApiError(
                    HTTPStatus.FORBIDDEN, t("Pick your picture first, then play together.")
                )
        if method == "POST" and path in playing:
            if self.paused and not self.started:
                raise ApiError(LOCKED, t("The teacher is getting the lesson ready."))
            if self.paused:
                raise ApiError(LOCKED, t("The teacher paused the class. Eyes on the teacher!"))
        if method == "POST" and path == "/api/run":
            if locked and ("levelData" in body or body.get("level") not in assigned):
                raise ApiError(
                    HTTPStatus.FORBIDDEN,
                    t("Today the class plays the levels the teacher picked."),
                )
        extra = self.classes.levels(self.class_id)
        data = dispatch(method, path, query, body, self.players(), extra)
        if method == "GET" and path == "/api/levels":
            for level in data:
                level["assigned"] = level["id"] in assigned
            if locked:
                order = {level_id: i for i, level_id in enumerate(assigned)}
                data = sorted((lv for lv in data if lv["assigned"]), key=lambda lv: order[lv["id"]])
        return data

    # --- children ----------------------------------------------------------------------

    def _class(
        self, method: str, route: str, body: dict[str, Any], query: dict[str, str] | None = None
    ) -> Any:
        info = self.info()
        store = self.players()
        if method == "GET" and route == "state":
            # with ?profile=: the stage views and language of that child (the teacher may
            # have set them for this child only)
            state = self._state()
            player = (query or {}).get("profile")
            profile = (
                next((p for p in store.profiles() if p.id == player), None) if player else None
            )
            if profile:
                state |= self.classes.effective(self.class_id, player)
                state["messages"] = self.chats.get(player, [])
                state["snapshot"] = time.time() - self.looked.get(player, 0) < LOOK_SECONDS
                # the teacher may have renamed the child: their page shows the new name
                state["name"] = profile.name
            elif player:
                state["removed"] = True  # the teacher removed this child: they pick again
            return state
        if method == "GET" and route == "shares":
            shares = self.classes.shares(self.class_id, "approved")
            # a game shared while game mode was on can't be opened without it
            return {"shares": [s for s in shares if extras.on() or s["kind"] != "game"]}
        if method != "POST":
            raise ApiError(HTTPStatus.NOT_FOUND, "no such API")
        if route == "me":
            if info.settings["roster"]:
                raise ApiError(
                    HTTPStatus.FORBIDDEN,
                    t("Pick your picture from the list. Ask the teacher if it is missing."),
                )
            picture = body.get("picture")
            if picture not in CLASS_PICTURES:
                raise ClassError(t("Pick a picture first."))
            # several children may pick the same picture; a first name (or a number after
            # the picture's name: "cat 2") tells them apart on the list
            name = body.get("name") if info.settings["names"] else None
            name = " ".join(str(name or "").split()) or _numbered(picture, store)
            profile = store.add(name, picture, cub=bool(info.settings.get("cub")))
            return {"id": profile.id, "name": profile.name, "picture": profile.picture}
        if route == "import":
            if info.settings["roster"]:
                raise ApiError(
                    HTTPStatus.FORBIDDEN,
                    t("Pick your picture from the list. Ask the teacher if it is missing."),
                )
            data = body.get("data")
            if not isinstance(data, dict):
                raise ClassError(t("This is not a CodeZoo profile file."))
            info_part = dict(data.get("profile") or {})
            picture = info_part.get("picture")
            named_by_picture = re.fullmatch(rf"{picture} ?\d*", str(info_part.get("name", "")))
            if picture in CLASS_PICTURES and named_by_picture:
                info_part["name"] = _numbered(picture, store)  # "panda" -> "panda 2" if taken
            profile = store.import_({**data, "profile": info_part})
            return {"id": profile.id, "name": profile.name, "picture": profile.picture}
        if route == "export":
            return store.export(_text(body, "profile"))
        if route == "share":
            if body.get("kind") in extras.SHARES and not extras.on():
                raise ApiError(HTTPStatus.NOT_FOUND, "no such API")
            return self.classes.share(
                self.class_id,
                _text(body, "profile"),
                _text(body, "kind"),
                body.get("title"),
                body.get("payload"),
            )
        if route == "screen":
            profile = _text(body, "profile")
            if not any(p.id == profile for p in store.profiles()):
                raise ClassError(t("Pick your picture first."))
            self.screens[profile] = _screen(body)
            return {"ok": True}
        if route == "snapshot":
            profile = _text(body, "profile")
            if not any(p.id == profile for p in store.profiles()):
                raise ClassError(t("Pick your picture first."))
            html = _text(body, "html")
            if len(html) > MAX_SNAPSHOT:
                raise ClassError("snapshot too large")
            self.snapshot_seq += 1
            self.snapshots[profile] = {
                "id": self.snapshot_seq,
                "html": html,
                "width": _size(body.get("width")),
                "height": _size(body.get("height")),
                "at": time.time(),
            }
            return {"ok": True}
        if route == "file":
            return {"data": self._file(_text(body, "profile"), body.get("message"))}
        if route == "message":
            profile = _text(body, "profile")
            if not any(p.id == profile for p in store.profiles()):
                raise ClassError(t("Pick your picture first."))
            quick = body.get("quick")
            if quick in QUICK_REPLIES:
                message = self._say(profile, "child", quick=quick)
            elif info.settings["names"]:  # typing only where children may type their name
                message = self._say(profile, "child", text=_message_text(body))
            else:
                raise ClassError(t("Pick one of the answers."))
            self.unread[profile] = self.unread.get(profile, 0) + 1
            return message
        if route == "report":
            share_id = _text(body, "share")
            approved = {s["id"] for s in self.classes.shares(self.class_id, "approved")}
            if share_id not in approved:
                raise ClassError(t("That share doesn't exist any more."))
            self.classes.set_share(self.class_id, share_id, "reported")
            return {"ok": True}
        raise ApiError(HTTPStatus.NOT_FOUND, "no such API")

    # --- the teacher -------------------------------------------------------------------

    def _teacher(self, method: str, route: str, body: dict[str, Any]) -> Any:
        if method == "GET" and route == "overview":
            return self.overview()
        if method != "POST":
            raise ApiError(HTTPStatus.NOT_FOUND, "no such API")
        store = self.players()
        if route == "settings":
            changes = {
                key: body.get(key)
                for key in (
                    "roster",
                    "names",
                    "deleteAtEnd",
                    "locked",
                    "assigned",
                    "cub",
                    "lang",
                    "views",
                    "sounds",
                    "themes",
                    "panes",
                    "blockFilters",
                )  # fmt: skip
            }
            self.classes.update(self.class_id, **changes)
            if body.get("pilot") is not None:  # pilot recording for this class (phase 6)
                store.update_parent(pilot=bool(body["pilot"]))
            return self.overview()
        if route == "room/close":  # the teacher closes one game world
            try:
                gamerooms.ROOMS.close(body.get("room"), t("The teacher closed this world."))
            except gamerooms.RoomError as exc:
                raise ApiError(HTTPStatus.NOT_FOUND, str(exc)) from None
            return self.overview()
        if route == "pause":
            self.paused = bool(body.get("paused"))
            self.started = self.started or not self.paused
            return self._state()
        if route == "player":
            cub = body.get("cub") if isinstance(body.get("cub"), bool) else None
            if cub is None:
                cub = bool(self.info().settings.get("cub"))
            profile = store.add(_text(body, "name"), _text(body, "picture"), cub=cub)
            return {"id": profile.id, "name": profile.name, "picture": profile.picture}
        if route == "player/cub":
            profile = store.set_cub(_text(body, "profile"), body.get("on") is True)
            return {"id": profile.id, "cub": profile.cub}
        if route == "player/rename":
            profile = store.rename(_text(body, "profile"), _text(body, "name"))
            return {"id": profile.id, "name": profile.name, "picture": profile.picture}
        if route == "player/settings":  # stage views and language for one child
            views, lang = body.get("views"), body.get("lang")
            return self.classes.set_player_settings(
                self.class_id,
                _text(body, "profile"),
                views if isinstance(views, str) else None,
                lang if isinstance(lang, str) else None,
            )
        if route == "player/screen":  # "Watch": what the child has open now
            profile = _text(body, "profile")
            self.looked[profile] = time.time()  # their page sends copies of itself for a while
            snapshot = self.snapshots.get(profile)
            screen = self.screens.get(profile)
            return {
                "screen": None if screen is None else {**screen, "ago": _ago(screen["at"])},
                # which copy of their page is the latest (fetched with player/snapshot)
                "snapshot": None
                if snapshot is None
                else {"id": snapshot["id"], "ago": _ago(snapshot["at"])},
            }
        if route == "player/snapshot":
            snapshot = self.snapshots.get(_text(body, "profile"))
            return {
                "snapshot": None if snapshot is None else {**snapshot, "ago": _ago(snapshot["at"])}
            }
        if route == "player/messages":  # the chat with one child: now read
            profile = _text(body, "profile")
            self.unread.pop(profile, None)
            return {"messages": self.chats.get(profile, [])}
        if route == "player/message":
            profile = store.find(_text(body, "profile")).id
            return self._say(profile, "teacher", text=_message_text(body))
        if route == "player/file":
            profile = store.find(_text(body, "profile")).id
            kind = body.get("kind")
            data = _text(body, "data")
            if kind not in ("image", "audio") or not data.startswith(f"data:{kind}/"):
                raise ClassError(t("Send a picture or a sound."))
            if len(data) > MAX_FILE:
                raise ClassError(t("This file is too big. Pick one up to 1 MB."))
            name = " ".join(str(body.get("name") or "").split())[:80]
            message = self._say(profile, "teacher", attachment={"kind": kind, "name": name})
            self.files[message["id"]] = {"profile": profile, "data": data}
            self._forget_files(profile)
            return message
        if route == "player/file/get":
            return {"data": self._file(_text(body, "profile"), body.get("message"))}
        if route == "player/remove":
            removed = store.remove(_text(body, "profile"))
            self.screens.pop(removed.id, None)
            self.chats.pop(removed.id, None)
            self.files = {k: v for k, v in self.files.items() if v["profile"] != removed.id}
            self.snapshots.pop(removed.id, None)
            self.looked.pop(removed.id, None)
            self.unread.pop(removed.id, None)
            self.classes.forget_player(self.class_id, removed.id)
            return {"removed": removed.id}
        if route == "player/report":
            return store.report(_text(body, "profile"), self._levels())
        if route == "player/export":
            return store.export(_text(body, "profile"))
        if route == "player/age":
            return pilot.set_age_band(store, _text(body, "profile"), body.get("ageBand"))
        if route == "pilot-export":
            data = pilot.export(store, self._levels())
            return {"file": data, "contents": pilot.describe_export(data)}
        if route == "export":
            return self.classes.export(self.class_id)
        if route == "level":
            errors = self.classes.add_level(self.class_id, body.get("level"), body.get("solution"))
            return {"ok": not errors, "errors": errors}
        if route == "level/remove":
            self.classes.remove_level(self.class_id, _text(body, "id"))
            return {"ok": True}
        if route == "share":
            status = _text(body, "status")
            if status not in ("approved", "rejected", "deleted"):
                raise ApiError(
                    HTTPStatus.BAD_REQUEST, "`status` must be approved, rejected or deleted"
                )
            return self.classes.set_share(self.class_id, _text(body, "share"), status)
        if route == "code":
            self.code = new_code()
            self.failures.clear()
            return {"code": self.code, "joinUrl": self.join_url}
        if route == "end":
            return self.end()
        raise ApiError(HTTPStatus.NOT_FOUND, "no such API")

    def _say(self, profile: str, sender: str, **content: str) -> dict[str, Any]:
        """Add a message to the chat with one child; the oldest go once there are too many."""
        self.chat_seq += 1
        message = {"id": self.chat_seq, "from": sender, **content, "at": time.time()}
        chat = self.chats.setdefault(profile, [])
        chat.append(message)
        del chat[:-MAX_MESSAGES]
        self._forget_files(profile)
        return message

    def _forget_files(self, profile: str) -> None:
        """A child's chat keeps the files of its newest messages only (MAX_FILES)."""
        kept = [m["id"] for m in self.chats.get(profile, []) if m.get("attachment")][-MAX_FILES:]
        for message_id in [k for k, v in self.files.items() if v["profile"] == profile]:
            if message_id not in kept:
                del self.files[message_id]

    def _file(self, profile: str, message_id: Any) -> str:
        file = self.files.get(message_id) if isinstance(message_id, int) else None
        if file is None or file["profile"] != profile:
            raise ClassError(t("This picture or sound isn't here any more."))
        return file["data"]

    def end(self) -> dict[str, Any]:
        """End the class: the code stops working; a workshop also deletes its data."""
        info = self.info()
        deleted = bool(info.settings["deleteAtEnd"])
        self.paused = False
        gamerooms.ROOMS.close_all(t("This class has ended. Thank you for playing!"))
        self.screens.clear()
        self.chats.clear()
        self.unread.clear()
        self.files.clear()
        self.snapshots.clear()
        self.looked.clear()
        if deleted:
            self.classes.delete(self.class_id)
            self.ended = True
            if self.on_end is not None:
                self.on_end()
            return {"deleted": True, "ended": True}
        self.code = new_code()  # the old code stops working; next session gets a new one
        self.failures.clear()
        return {"deleted": False, "ended": False, "code": self.code, "joinUrl": self.join_url}

    def _levels(self) -> list[Any]:
        return [*_all_levels(), *self.classes.levels(self.class_id).values()]

    def overview(self) -> dict[str, Any]:
        """Everything on the teacher's screen: who is here, how far, who is stuck."""
        info = self.info()
        store = self.players()
        extra = self.classes.levels(self.class_id)
        levels = self._levels()
        titles = {lv["id"]: lv for lv in list_levels(None, None, extra)}
        own_settings = self.classes.player_settings(self.class_id)
        modules: dict[str, list[str]] = {}
        for level in levels:
            modules.setdefault("mine" if level.id in extra else level.module, []).append(level.id)
        players = []
        concepts: dict[str, dict[str, int]] = {}
        mistakes: dict[str, int] = {}
        reached: dict[str, list[int]] = {}  # level id -> [players who tried, who solved]
        for profile in store.profiles():
            data = store.progress(profile.id)
            entries = data["levels"]
            per_module = {}
            for module, ids in modules.items():
                stars = sum(entries.get(i, {}).get("stars", 0) for i in ids)
                solved = sum(1 for i in ids if entries.get(i, {}).get("solved"))
                if stars or solved or any(i in entries for i in ids):
                    per_module[module] = {"stars": stars, "solved": solved, "levels": len(ids)}
            stuck = [
                {"level": level_id, "title": titles.get(level_id, {}).get("title", level_id),
                 "fails": entry.get("fails", 0)}
                for level_id, entry in entries.items()
                if not entry.get("solved") and entry.get("fails", 0) >= PRACTICE_AFTER
            ]  # fmt: skip
            for level_id, entry in entries.items():
                row = reached.setdefault(level_id, [0, 0])
                row[0] += 1
                row[1] += int(bool(entry.get("solved")))
            for kind, count in data["mistakes"].items():
                mistakes[kind] = mistakes.get(kind, 0) + count
            report = store.report(profile.id, levels)
            for row in report["concepts"]:
                if row["status"] == "not yet":
                    continue
                counts = concepts.setdefault(
                    row["concept"], {"met": 0, "practised": 0, "mastered": 0}
                )
                counts[row["status"]] += 1
            players.append(
                {
                    "id": profile.id,
                    "name": profile.name,
                    "picture": profile.picture,
                    "stars": sum(e.get("stars", 0) for e in entries.values()),
                    "solved": sum(1 for e in entries.values() if e.get("solved")),
                    "modules": per_module,
                    "stuck": stuck,
                    "minutesToday": store.today_status(profile.id)["minutesToday"],
                    "cub": profile.cub,
                    "own": own_settings.get(profile.id, {}),  # this child's own settings
                    "unread": self.unread.get(profile.id, 0),  # their chat messages not read yet
                    "ageBand": data.get("pilot", {}).get("ageBand"),
                }
            )
        return {
            "class": {**info.public(), "created": info.created, "settings": info.settings},
            "code": self.code,
            "joinUrl": self.join_url,
            "qr": qr.svg(self.join_url, module=6, label=t("Class code")),
            "paused": self.paused,
            "started": self.started,
            "pilot": pilot.enabled(store),
            "ageBands": list(pilot.AGE_BANDS),
            "players": players,
            # the game worlds children opened (G3): who plays what, how far
            "rooms": gamerooms.ROOMS.teacher_list(),
            "pictures": list(CLASS_PICTURES),
            "modules": [
                {
                    "id": module,
                    "name": t("Our own levels") if module == "mine" else module_name(module),
                    "levels": [
                        {
                            "id": i,
                            "title": titles.get(i, {}).get("title", i),
                            "task": titles.get(i, {}).get("task", "build"),
                        }
                        for i in ids
                    ],
                }
                for module, ids in modules.items()
            ],  # fmt: skip
            "concepts": [  # in course order (content/concepts.json)
                {"concept": c, "name": concept_map.concept_name(c), **concepts[c]}
                for c in sorted(concepts, key=concept_map.order_key)
            ],
            "mistakes": [
                {"kind": k, "text": t(MISTAKE_KINDS.get(k, k)), "count": n}
                for k, n in sorted(mistakes.items(), key=lambda kv: -kv[1])[:5]
            ],
            "levelStats": [
                {
                    "level": level_id,
                    "title": titles.get(level_id, {}).get("title", level_id),
                    "tried": tried,
                    "solved": solved,
                }
                for level_id, (tried, solved) in reached.items()
            ],  # fmt: skip
            "levels": [
                {"id": level_id, "title": entry["level"].get("title", level_id)}
                for level_id, entry in self.classes.level_entries(self.class_id).items()
            ],
            "shares": self.classes.shares(self.class_id),
        }


def _numbered(picture: str, store: ProfileStore) -> str:
    """A name from the picture for a child who typed none: "cat", then "cat 2", "cat 3"..."""
    taken = {p.name.casefold() for p in store.profiles()}
    name, number = picture, 2
    while name.casefold() in taken:
        name, number = f"{picture} {number}", number + 1
    return name


MAX_SCREEN_TEXT = 20_000  # characters of a child's program kept for "Watch"
MAX_MESSAGES = 50  # per child: the chat keeps the newest
MAX_SNAPSHOT = 1_900_000  # characters of a page copy (the server takes 2 MiB per request)
LOOK_SECONDS = 6  # a child's page sends copies this long after the teacher last asked


def _ago(at: float) -> int:
    return max(0, round(time.time() - at))


def _size(value: Any) -> int:
    return value if isinstance(value, int) and 0 < value < 20_000 else 0


MAX_MESSAGE_TEXT = 300
MAX_FILE = 1_450_000  # characters of a data: URL, about 1 MB of picture or sound
MAX_FILES = 10  # per child: the pictures and sounds of the newest messages are kept
# what a child can always answer with one tap (the page shows them in its language)
QUICK_REPLIES = ("stuck", "done", "look", "ok", "thanks")


def _message_text(body: dict[str, Any]) -> str:
    text = " ".join(_text(body, "text").split())[:MAX_MESSAGE_TEXT]
    if not text:
        raise ClassError(t("Write a message first."))
    return text


def _short(value: Any, limit: int) -> str:
    return value[:limit] if isinstance(value, str) else ""


def _screen(body: dict[str, Any]) -> dict[str, Any]:
    """A child's screen for "Watch", from what their page sent: only known fields, cut short."""
    run = body.get("run")
    summary = None
    if isinstance(run, dict):
        stars = run.get("stars")
        line = run.get("line")
        summary = {
            "solved": run.get("solved") is True,
            "stars": stars if isinstance(stars, int) and 0 <= stars <= 3 else 0,
            "message": _short(run.get("message"), 500),
            "line": line if isinstance(line, int) and line > 0 else None,
            "changed": run.get("changed") is True,  # the program changed since that run
        }
    return {
        "level": _short(body.get("level"), 200),
        "title": _short(body.get("title"), 200),
        "animal": _short(body.get("animal"), 50),
        "text": _short(body.get("text"), MAX_SCREEN_TEXT),
        "run": summary,
        "at": time.time(),
    }


def _text(body: dict[str, Any], key: str) -> str:
    value = body.get(key)
    if not isinstance(value, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, f"`{key}` must be text")
    return value
