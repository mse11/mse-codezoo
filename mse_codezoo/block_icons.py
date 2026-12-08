"""The block icons, for a designer to review and redraw, and their work read back.

The icons live in ``web/block-icons.js`` (generated): black line drawings on a 24×24 grid,
each shown on a small white disc on its block. ``export_icons(folder)`` writes:

- one ``<name>.svg`` per icon, ready to open in Figma, Illustrator or Inkscape
- ``preview.html``: every icon on the block colours, at the size it has on a block and large
- ``icons.json``: each file's icon, what it stands for, and whether it is a drawing or a sign
- ``README.txt``: how to draw them so they fit

``import_icons(folder)`` reads the SVG files back. Only plain shapes are kept (``path``,
``circle``, ``ellipse``, ``rect``, ``line``, ``polyline``, ``polygon``, ``g``) with their
geometry; everything else a design tool adds (styles, metadata, editor attributes) is left
out, and so is anything that could run or load something (scripts, images, links). A file
with a DOCTYPE or entities is refused. Standard library only.
"""

from __future__ import annotations

import html
import json
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

PACKAGE = Path(__file__).parent
ICONS_FILE = PACKAGE / "web" / "block-icons.js"
EXPORT_KEY = "export const BLOCK_ICONS = "
SVG_NS = "http://www.w3.org/2000/svg"
GRID = 24
# the look every drawing shares (blocks.js iconImage draws them the same way)
STROKE = (
    'fill="none" stroke="#000" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"'
)
# block colours, for the preview sheet
COLOURS = {
    "motion": "#4C97FF",
    "action": "#FFAB19",
    "say": "#CF63CF",
    "loop": "#59C059",
    "logic": "#5CB1D6",
    "var": "#FF8C1A",
}

SHAPES = {"path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "g"}
GEOMETRY = {
    "path": {"d"},
    "circle": {"cx", "cy", "r"},
    "ellipse": {"cx", "cy", "rx", "ry"},
    "rect": {"x", "y", "width", "height", "rx", "ry"},
    "line": {"x1", "y1", "x2", "y2"},
    "polyline": {"points"},
    "polygon": {"points"},
    "g": set(),
}
NUMBER = re.compile(r"^-?(\d+\.?\d*|\.\d+)(e-?\d+)?(px)?$", re.I)
PATH_DATA = re.compile(r"^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$")
POINTS = re.compile(r"^[0-9eE.,+\-\s]*$")
TRANSFORM = re.compile(
    r"^(\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\([0-9eE.,+\-\s]*\)\s*,?)*\s*$"
)
BLACK = {"#000", "#000000", "black", "currentcolor", "#000000ff"}


def load_icons(path: Path | None = None) -> dict[str, dict]:
    """{key: {name, about, draw | text}} from block-icons.js."""
    text = (path or ICONS_FILE).read_text(encoding="utf-8")
    start = text.index(EXPORT_KEY) + len(EXPORT_KEY)
    return json.loads(text[start : text.rindex(";")])


def save_icons(icons: dict[str, dict], path: Path | None = None) -> None:
    path = path or ICONS_FILE
    text = path.read_text(encoding="utf-8")
    header = text[: text.index(EXPORT_KEY)]
    body = json.dumps(icons, ensure_ascii=False, indent=2)
    path.write_text(f"{header}{EXPORT_KEY}{body};\n", encoding="utf-8", newline="\n")


# --- export -------------------------------------------------------------------------------


def icon_svg(icon: dict, size: int = 96) -> str:
    """One icon as a standalone SVG file (the designer's working copy)."""
    title = f"<title>{html.escape(icon['name'])}: {html.escape(icon['about'])}</title>"
    if "draw" in icon:
        inner = icon["draw"]
        attrs = STROKE
    else:  # a sign set in bold: replace it with a drawing if you like
        inner = (
            f'<text x="12" y="12.5" font-size="{11 if len(icon["text"]) > 1 else 14}" '
            'font-weight="700" '
            f'text-anchor="middle" dominant-baseline="central" fill="#000" '
            f'font-family="system-ui, Segoe UI, sans-serif">{html.escape(icon["text"])}</text>'
        )
        attrs = 'fill="none"'
    return (
        f'<svg xmlns="{SVG_NS}" width="{size}" height="{size}" '
        f'viewBox="0 0 {GRID} {GRID}" {attrs}>\n'
        f"  {title}\n  {inner}\n</svg>\n"
    )


def disc_svg(icon: dict, px: int) -> str:
    """The icon as it shows on a block: on a white disc."""
    if "draw" in icon:
        inner = f'<g transform="translate(8 8) scale(1.1667)" {STROKE}>{icon["draw"]}</g>'
    else:
        inner = (
            f'<text x="22" y="23" font-size="{19 if len(icon["text"]) > 1 else 24}" '
            'font-weight="700" '
            f'text-anchor="middle" dominant-baseline="central" fill="#000" '
            f'font-family="system-ui, Segoe UI, sans-serif">{html.escape(icon["text"])}</text>'
        )
    return (
        f'<svg xmlns="{SVG_NS}" width="{px}" height="{px}" viewBox="0 0 44 44">'
        f'<circle cx="22" cy="22" r="21" fill="#fff"/>{inner}</svg>'
    )


README = """Block icons for CodeZoo
=======================

Each .svg file here is the icon of one block (icons.json says which; preview.html shows them
all on the block colours, at their real size and large). On a block the icon sits on a
small white disc, about 26 pixels wide, so it must read at that size.

How to draw them
- Keep the 24 × 24 grid (viewBox 0 0 24 24), with about 2 units of air at the edges.
- Black lines, 2 units wide, round ends and corners: the file's <svg> already says so, so
  shapes need no colour of their own. Fill a small shape black (fill="#000") where a solid
  dot or triangle reads better.
- Use only plain shapes: path, circle, ellipse, rect, line, polyline, polygon (groups are
  fine). No text, images, gradients, masks, filters or styles: those are dropped.
- Keep the file names: the name says which block the icon belongs to.
- An icon that is a sign set in bold (λ, ±, Aa) can be replaced by a drawing, or left as it is.

Send the folder back; it is read in with `codezoo icons import <folder>` (`--dry-run` first
shows what would change). Files you didn't change change nothing.
"""


def export_icons(folder: Path) -> int:
    folder.mkdir(parents=True, exist_ok=True)
    icons = load_icons()
    listing = []
    cells = []
    colours = list(COLOURS.values())
    for i, (key, icon) in enumerate(icons.items()):
        name = icon["name"]
        (folder / f"{name}.svg").write_text(icon_svg(icon), encoding="utf-8", newline="\n")
        listing.append(
            {
                "file": f"{name}.svg",
                "icon": key,
                "about": icon["about"],
                "kind": "drawing" if "draw" in icon else "sign",
            }
        )
        colour = colours[i % len(colours)]
        cells.append(
            f'<div class="cell" style="background:{colour}">'
            f"{disc_svg(icon, 64)}{disc_svg(icon, 26)}"
            f"<div><b>{html.escape(name)}</b><br><small>{html.escape(icon['about'])}</small></div></div>"
        )
    (folder / "icons.json").write_text(
        json.dumps(listing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (folder / "README.txt").write_text(README, encoding="utf-8", newline="\n")
    preview = (
        "<!DOCTYPE html><meta charset=utf-8><title>CodeZoo block icons</title><style>"
        "body{font:14px system-ui,sans-serif;background:#1e1f1c;color:#fff;margin:16px}"
        ".grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px}"
        ".cell{display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px}"
        "small{opacity:.85}</style><h1>CodeZoo block icons</h1>"
        f"<p>{len(icons)} icons, each on its white disc: large, "
        "then at its real size on a block.</p>"
        f'<div class="grid">{"".join(cells)}</div>'
    )
    (folder / "preview.html").write_text(preview, encoding="utf-8", newline="\n")
    return len(icons)


# --- import -------------------------------------------------------------------------------


@dataclass
class IconImport:
    changed: list[tuple[str, str, str]] = field(default_factory=list)  # name, old, new
    notes: list[str] = field(default_factory=list)  # things left out of a drawing
    problems: list[str] = field(default_factory=list)  # files not read
    unknown: list[str] = field(default_factory=list)  # files that are no icon's
    written: bool = False


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _number(value: str) -> float:
    return float(value.lower().removesuffix("px"))


def _paint(value: str | None) -> str | None:
    """fill/stroke kept as black or none; any other colour becomes black (one colour)."""
    if value is None:
        return None
    value = value.strip().lower()
    if value in ("none", "transparent"):
        return "none"
    return "#000"


def _clean(element: ET.Element, notes: list[str], name: str) -> str:
    """The element and its children as safe SVG text, or "" when nothing is left."""
    tag = _local(element.tag)
    if tag not in SHAPES:
        if tag not in ("title", "desc", "metadata", "defs", "namedview"):
            notes.append(f"{name}: left out <{tag}>")
        return ""
    attrs: list[str] = []
    for raw_key, value in element.attrib.items():
        key = _local(raw_key)
        if "}" in raw_key and not raw_key.startswith(f"{{{SVG_NS}}}"):
            continue  # an editor's own attribute (inkscape:, sodipodi:, figma)
        value = value.strip()
        if key in GEOMETRY[tag]:
            ok = {
                "d": PATH_DATA.fullmatch(value),
                "points": POINTS.fullmatch(value),
            }.get(key, NUMBER.fullmatch(value))
            if not ok:
                notes.append(f"{name}: left out {key}={value[:30]!r}")
                continue
            attrs.append(f'{key}="{html.escape(value)}"')
        elif key == "transform":
            if TRANSFORM.fullmatch(value):
                attrs.append(f'transform="{html.escape(value)}"')
            else:
                notes.append(f"{name}: left out transform={value[:30]!r}")
        elif key in ("fill", "stroke"):
            paint = _paint(value)
            if (key, paint) not in (("stroke", "#000"),):  # black strokes are the default
                attrs.append(f'{key}="{paint}"')
        elif key == "stroke-width" and NUMBER.fullmatch(value) and 0.5 <= _number(value) <= 4:
            attrs.append(f'stroke-width="{_number(value):g}"')
        elif key in ("style", "class", "id", "data-name", "clip-rule", "fill-rule", "opacity"):
            if key in ("fill-rule", "clip-rule") and value in ("evenodd", "nonzero"):
                attrs.append(f'{key}="{value}"')
            elif key == "style":
                notes.append(f"{name}: left out a style (use plain fill/stroke)")
        elif key not in ("stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "vector-effect"):
            notes.append(f"{name}: left out {key}")
    children = "".join(_clean(child, notes, name) for child in element)
    if tag == "g":
        if not children:
            return ""
        return f"<g{''.join(' ' + a for a in attrs)}>{children}</g>"
    if not any(a.split("=")[0] in GEOMETRY[tag] for a in attrs):
        return ""
    return f"<{tag} {' '.join(attrs)}/>"


def read_icon(text: str, name: str, notes: list[str]) -> dict:
    """{"draw": svg} or {"text": sign} from an icon's SVG file; ValueError when it can't be read."""
    if re.search(r"<!(DOCTYPE|ENTITY)", text, re.I):
        raise ValueError("has a DOCTYPE or entities (not allowed)")
    try:
        root = ET.fromstring(text)
    except ET.ParseError as error:
        raise ValueError(f"is not valid SVG ({error})") from None
    if _local(root.tag) != "svg":
        raise ValueError("is not an SVG file")
    texts = [el for el in root.iter() if _local(el.tag) == "text"]
    shapes = [el for el in root if _local(el.tag) in SHAPES]
    if texts and not shapes:  # still the bold sign
        return {"text": "".join(texts[0].itertext()).strip()}
    box = (
        (root.get("viewBox") or f"0 0 {root.get('width', GRID)} {root.get('height', GRID)}")
        .replace(",", " ")
        .split()
    )
    try:
        x0, y0, width, height = (_number(v) for v in box)
    except ValueError:
        raise ValueError("has an odd viewBox") from None
    drawing = "".join(_clean(child, notes, name) for child in root)
    if not drawing:
        raise ValueError("has no shapes left to draw")
    if (x0, y0, width, height) != (0, 0, GRID, GRID):  # another grid: scale it onto 24×24
        scale = GRID / max(width, height)
        move = f" translate({0 - x0:g} {0 - y0:g})" if x0 or y0 else ""
        drawing = f'<g transform="scale({scale:g}){move}">{drawing}</g>'
    return {"draw": drawing}


def import_icons(folder: Path, *, write: bool = True) -> IconImport:
    icons = load_icons()
    by_name = {icon["name"]: key for key, icon in icons.items()}
    report = IconImport()
    for file in sorted(folder.glob("*.svg")):
        key = by_name.get(file.stem)
        if key is None:
            report.unknown.append(file.name)
            continue
        try:
            new = read_icon(file.read_text(encoding="utf-8"), file.stem, report.notes)
        except (ValueError, UnicodeDecodeError) as error:
            report.problems.append(f"{file.name}: {error}")
            continue
        icon = icons[key]
        old = icon.get("draw") or icon.get("text", "")
        now = new.get("draw") or new.get("text", "")
        if now == old:
            continue
        report.changed.append((file.stem, old, now))
        icon.pop("draw", None)
        icon.pop("text", None)
        icon.update(new)
    if write and report.changed:
        save_icons(icons)
        report.written = True
    return report
