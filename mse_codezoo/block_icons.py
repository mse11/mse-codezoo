"""The block icons, for a designer to review and redraw, and their work read back.

The icons live in ``web/block-icons.js`` (generated): drawings on a 24×24 grid, each with a
``colour``. On its block an icon sits on a pale disc of that colour with a dark ring; its lines
are a dark shade of the colour ("ink") and its solid parts (``fill="#000"`` in the data) the
colour itself, unless the designer gave a shape a colour of its own.
``export_icons(folder)`` writes:

- one ``<name>.svg`` per icon, ready to open in Figma, Illustrator or Inkscape
- ``preview.html``: every icon on the block colours, at the size it has on a block and large
- ``icons.json``: each file's icon, what it stands for, its colour (the designer may change
  it there) and whether it is a drawing or a sign
- ``README.txt``: how to draw them so they fit

``import_icons(folder)`` reads the SVG files and the colours in icons.json back. Only plain
shapes are kept (``path``, ``circle``, ``ellipse``, ``rect``, ``line``, ``polyline``,
``polygon``, ``g``) with their geometry and flat colours (given as attributes, in a
``style`` attribute or as simple ``.class`` rules in a ``<style>`` block, as Illustrator
writes them); everything else a design tool adds (metadata, editor attributes, gradients) is
left out, and so is anything that could run or load something (scripts, images, links). A file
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
DEFAULT_COLOUR = "#555555"


def _mix(colour: str, other: str, amount: float) -> str:
    a = [int(colour[i : i + 2], 16) for i in (1, 3, 5)]
    b = [int(other[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * amount):02x}" for x, y in zip(a, b, strict=True))


def icon_colours(icon: dict) -> tuple[str, str, str]:
    """(colour, ink, pale): as blocks.js iconColours makes them."""
    colour = icon.get("colour") or DEFAULT_COLOUR
    return colour, _mix(colour, "#000000", 0.5), _mix(colour, "#ffffff", 0.82)


def _stroke(ink: str, width: float = 2.1) -> str:
    """The look every drawing shares (blocks.js iconImage draws them the same way)."""
    return (
        f'fill="none" stroke="{ink}" stroke-width="{width:g}" '
        'stroke-linecap="round" stroke-linejoin="round"'
    )


def _inked(icon: dict) -> str:
    """The drawing with its solid parts in the icon's colour."""
    return icon["draw"].replace('fill="#000"', f'fill="{icon_colours(icon)[0]}"')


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
HEX = re.compile(r"^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$")
COLOUR_FUNCTION = re.compile(r"^(rgba?|hsla?)\(\s*[0-9.%,\s/+\-deg]*\)$")
NAMED_COLOUR = re.compile(r"^[a-z]{3,20}$")
CLASS_RULE = re.compile(r"([^{}]+)\{([^{}]*)\}")
# how a shape is painted: kept when the value is plain
PAINT = {"fill", "stroke"}
LINE_STYLE = {
    "stroke-linecap": {"round", "butt", "square"},
    "stroke-linejoin": {"round", "miter", "bevel"},
    "fill-rule": {"evenodd", "nonzero"},
    "clip-rule": {"evenodd", "nonzero"},
}
OPACITY = {"opacity", "fill-opacity", "stroke-opacity"}
QUIET = {"stroke-miterlimit", "vector-effect", "isolation", "mix-blend-mode", "enable-background"}
LOOKS = PAINT | set(LINE_STYLE) | OPACITY | QUIET | {"stroke-width"}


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


# --- signs: a word set in bold, maybe with a small badge (a white disc with a code sign) ---


def sign_layout(text: str, badge: str = "") -> dict:
    """Where a sign and its badge sit on the 44-unit disc (blocks.js signLayout does the same)."""
    size = 30 if len(text) == 1 else min(23, 40 / (0.6 * len(text)))
    if not badge:
        return {"size": round(size, 2), "x": 22, "y": 23}
    return {
        "size": round(size, 2),
        "x": 22,
        "y": 18,
        "bx": 30.5,
        "by": 30.5,
        "br": 11.5,
        "bsize": round(min(12, 20 / (0.6 * len(badge))), 2),
    }


def sign_tone(icon: dict) -> str | None:
    """A var or type sign's one colour (its word's, if it has one) for its word, its ring and
    its badge's ring and sign; None for the others, ringed in ink (blocks.js signTone)."""
    if "text" not in icon:
        return None
    return icon.get("word") or (icon_colours(icon)[0] if icon["text"] == "var" else None)


def sign_markup(icon: dict, ink: str, unit: float = 1.0) -> str:
    """The sign (and badge) as SVG text, in 44-unit disc space times ``unit``. A sign with a
    badge is set in the icon's colour (its badge ringed in ink), as the designer drew them."""
    text, badge = icon["text"], icon.get("badge", "")
    at = sign_layout(text, badge)
    n = lambda v: f"{v * unit:.3g}"  # noqa: E731
    fill = icon_colours(icon)[0] if badge else ink
    font = (
        'font-weight="700" text-anchor="middle" dominant-baseline="central" '
        f'fill="{fill}" font-family="system-ui, Segoe UI, sans-serif"'
    )
    # a type's own colour for its word, when the icon gives one ("word")
    head = re.sub(r'fill="[^"]*"', f'fill="{icon["word"]}"', font) if icon.get("word") else font
    out = (
        f'<text x="{n(at["x"])}" y="{n(at["y"])}" font-size="{n(at["size"])}" {head}>'
        f"{html.escape(text)}</text>"
    )
    if badge:
        out += (
            f'<circle cx="{n(at["bx"])}" cy="{n(at["by"])}" r="{n(at["br"])}" fill="#fff" '
            f'stroke="{sign_tone(icon) or ink}" stroke-width="{n(1.5)}"/>'
        )
    if badge.startswith("<"):  # a drawn badge: art on a 100-unit grid, set in the badge's disc
        scale = at["br"] * 1.48 / 100
        corner = at["bx"] - at["br"] * 0.74
        art = badge.replace('fill="#000"', f'fill="{icon_colours(icon)[0]}"')
        out += (
            f'<g transform="translate({n(corner)} {n(corner)}) scale({scale * unit:.4g})" '
            f'fill="none" '
            f'stroke="{ink}" stroke-width="{1.6 / scale:.3g}" stroke-linecap="round" '
            f'stroke-linejoin="round">{art}</g>'
        )
    elif badge:
        tone = sign_tone(icon)
        badge_font = re.sub('fill="[^"]*"', f'fill="{tone}"', font) if tone else font
        out += (
            f'<text x="{n(at["bx"])}" y="{n(at["by"] + 0.5)}" font-size="{n(at["bsize"])}" '
            f"{badge_font}>"
            f"{html.escape(badge)}</text>"
        )
    return out


# --- export -------------------------------------------------------------------------------


def icon_svg(icon: dict, size: int = 96) -> str:
    """One icon as a standalone SVG file (the designer's working copy)."""
    title = f"<title>{html.escape(icon['name'])}: {html.escape(icon['about'])}</title>"
    _, ink, _ = icon_colours(icon)
    if "draw" in icon:
        inner = _inked(icon)
        attrs = _stroke(ink)
    else:  # a sign set in bold (its badge a second text): replace it with a drawing if you like
        inner = sign_markup(icon, ink, GRID / 44)
        attrs = 'fill="none"'
    return (
        f'<svg xmlns="{SVG_NS}" width="{size}" height="{size}" '
        f'viewBox="0 0 {GRID} {GRID}" {attrs}>\n'
        f"  {title}\n  {inner}\n</svg>\n"
    )


BLOCKS_FILE = PACKAGE / "web" / "blocks.js"
FIT_START = "// --- icon fit (start)"
FIT_END = "// --- icon fit (end)"


def fit_script() -> str:
    """The preview sheet's script: blocks.js's own fit (each drawing centred on its disc and
    scaled to fill it), run on every drawing of the sheet."""
    text = BLOCKS_FILE.read_text(encoding="utf-8")
    code = text[text.index(FIT_START) : text.index(FIT_END)].replace("export function", "function")
    return code + (
        'for (const g of document.querySelectorAll("g.fit")) {\n'
        "  const fit = fitOf(g);\n"
        "  if (!fit) continue;\n"
        '  g.setAttribute("transform", `translate(${fit.x} ${fit.y}) scale(${fit.scale})`);\n'
        '  g.setAttribute("stroke-width", LINE / fit.scale);\n'
        "}\n"
    )


def disc_svg(icon: dict, px: int) -> str:
    """The icon as it shows on a block: on its pale disc with a dark ring."""
    _, ink, pale = icon_colours(icon)
    if "draw" in icon:
        inner = (
            # placed by fit_script(), centred and scaled to fill the disc, as blocks.js iconFit does
            f'<g class="fit" transform="translate(3.5 3.5) scale(1.5417)" {_stroke(ink, 1.9)}>'
            f"{_inked(icon)}</g>"
        )
    else:
        inner = sign_markup(icon, ink)
    return (
        f'<svg xmlns="{SVG_NS}" width="{px}" height="{px}" viewBox="0 0 44 44">'
        f'<circle cx="22" cy="22" r="21" fill="{pale}" '
        f'stroke="{sign_tone(icon) or ink}" stroke-width="1.5"/>'
        f"{inner}</svg>"
    )


README = """Block icons for CodeZoo
=======================

Each .svg file here is the icon of one block (icons.json says which; preview.html shows them
all on their block colours, at their real size and large). On a block the icon sits on a
small disc, about 32 pixels wide, so it must read at that size.

Colours
- Every icon has a colour (in icons.json; change it there if you like). The disc is a pale
  tint of it with a dark ring, lines are a dark shade of it ("ink"), and solid parts are the
  colour itself. The .svg files are drawn in those colours, so a shape you leave alone
  keeps following the icon's colour.
- Any other flat colour you give a shape stays as you set it (#4C97FF, rgb(...); as
  attributes, in style="..." or as .class rules in a <style> block, the way Illustrator and
  Figma save them). Gradients are dropped.

How to draw them
- Keep the 24 × 24 grid (viewBox 0 0 24 24), with about 2 units of air at the edges.
- Lines are 2 units wide, with round ends and corners unless you say otherwise (stroke-width
  0.5 to 4, opacity as you like).
- Use only plain shapes: path, circle, ellipse, rect, line, polyline, polygon (groups are
  fine). No text, images, masks or filters: those are dropped.
- The disc is pale, so keep white parts on a coloured shape.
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
    for key, icon in icons.items():
        name = icon["name"]
        (folder / f"{name}.svg").write_text(icon_svg(icon), encoding="utf-8", newline="\n")
        listing.append(
            {
                "file": f"{name}.svg",
                "icon": key,
                "about": icon["about"],
                "colour": icon_colours(icon)[0],
                "kind": "drawing" if "draw" in icon else "sign",
            }
        )
        colour = icon_colours(icon)[0]
        cells.append(
            f'<div class="cell" style="background:{colour}">'
            f"{disc_svg(icon, 64)}{disc_svg(icon, 32)}"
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
        f"<p>{len(icons)} icons, each on its disc: large, then at its real size on a block. "
        "On a block a drawing is centred and scaled to fill its disc, with the same line width "
        "on every icon, so the air you leave around it doesn't matter.</p>"
        f'<div class="grid">{"".join(cells)}</div>'
        f"<script>{fit_script()}</script>"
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


def _paint(value: str) -> str | None:
    """A flat colour for fill/stroke, or None (a gradient, a pattern, anything odd)."""
    value = value.strip().lower()
    if value in ("none", "transparent"):
        return "none"
    if value in ("currentcolor", "black"):
        return "#000"
    if HEX.fullmatch(value) or COLOUR_FUNCTION.fullmatch(value) or NAMED_COLOUR.fullmatch(value):
        return value
    return None


def _declarations(text: str) -> dict[str, str]:
    """A style's text as properties: fill:#f00; stroke-width:2 -> {fill: #f00, ...}."""
    found = {}
    for part in text.split(";"):
        key, _, value = part.partition(":")
        if key.strip() and value.strip():
            found[key.strip().lower()] = value.strip().removesuffix("!important").strip()
    return found


def class_rules(root: ET.Element) -> dict[str, dict[str, str]]:
    """The simple ``.name { ... }`` rules of the file's <style> blocks."""
    rules: dict[str, dict[str, str]] = {}
    css = "".join("".join(el.itertext()) for el in root.iter() if _local(el.tag) == "style")
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    for selectors, body in CLASS_RULE.findall(css):
        for selector in selectors.split(","):
            selector = selector.strip()
            if re.fullmatch(r"\.[\w-]+", selector):
                rules.setdefault(selector[1:], {}).update(_declarations(body))
    return rules


def _look(key: str, value: str, notes: list[str], name: str) -> str | None:
    """A presentation property as an attribute, or None (with a note when it mattered)."""
    if key in PAINT:
        paint = _paint(value)
        if paint is None:
            notes.append(f"{name}: left out {key}={value[:30]!r} (use a flat colour)")
        return None if paint is None else f'{key}="{html.escape(paint)}"'
    if key == "stroke-width":
        if NUMBER.fullmatch(value) and 0.5 <= _number(value) <= 4:
            return f'stroke-width="{_number(value):g}"'
        notes.append(f"{name}: left out stroke-width={value[:30]!r} (0.5 to 4)")
        return None
    if key in LINE_STYLE:
        return f'{key}="{value}"' if value in LINE_STYLE[key] else None
    if key in OPACITY:
        try:
            amount = float(value.removesuffix("%")) / (100 if value.endswith("%") else 1)
        except ValueError:
            return None
        return f'{key}="{min(max(amount, 0), 1):g}"'
    if key not in QUIET:
        notes.append(f"{name}: left out {key}")
    return None


def _clean(
    element: ET.Element,
    notes: list[str],
    name: str,
    rules: dict[str, dict[str, str]],
    own: tuple[set[str], set[str]] = (set(), set()),
) -> str:
    """The element and its children as safe SVG text, or "" when nothing is left. own: the
    icon's colours and inks (as exported, and new), which stand for its solid parts and its
    lines."""
    tag = _local(element.tag)
    if tag not in SHAPES:
        if tag not in ("title", "desc", "metadata", "defs", "namedview", "style"):
            notes.append(f"{name}: left out <{tag}>")
        return ""
    attrs: list[str] = []
    looks: dict[str, str] = {}  # class rules, then attributes, then the style attribute
    for class_name in element.get("class", "").split():
        looks.update(rules.get(class_name, {}))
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
        elif key in LOOKS:
            looks[key] = value
        elif key not in ("style", "class", "id", "data-name"):
            notes.append(f"{name}: left out {key}")
    looks.update(_declarations(element.get("style", "")))
    for key, value in looks.items():
        paint = _paint(value) if key in PAINT else None
        if key == "stroke" and (paint == "#000" or paint in own[1]):
            continue  # lines in the icon's ink are the default
        if key == "fill" and paint in own[0]:
            value = "#000"  # the icon's colour: its solid parts
        attr = _look(key, value, notes, name)
        if attr:
            attrs.append(attr)
    children = "".join(_clean(child, notes, name, rules, own) for child in element)
    if tag == "g":
        if not children:
            return ""
        return f"<g{''.join(' ' + a for a in attrs)}>{children}</g>"
    if not any(a.split("=")[0] in GEOMETRY[tag] for a in attrs):
        return ""
    return f"<{tag} {' '.join(attrs)}/>"


def read_icon(text: str, name: str, notes: list[str], *icons: dict) -> dict:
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
    if texts and all(_local(el.tag) in ("circle", "g") for el in shapes):  # still the sign
        words = ["".join(el.itertext()).strip() for el in texts]
        if len(words) > 1 and words[1]:  # its badge a sign too
            return {"text": words[0], "badge": words[1]}
        drawn = [el for el in shapes if _local(el.tag) == "g"]
        if drawn:  # a drawn badge: its art as it is on its 100-unit grid
            rules = class_rules(root)
            own = (
                {c for c, _, _ in map(icon_colours, icons)},
                {k for _, k, _ in map(icon_colours, icons)},
            )
            art = "".join(_clean(child, notes, name, rules, own) for child in drawn[0])
            if art:
                return {"text": words[0], "badge": art}
        return {"text": words[0]}
    box = (
        (root.get("viewBox") or f"0 0 {root.get('width', GRID)} {root.get('height', GRID)}")
        .replace(",", " ")
        .split()
    )
    try:
        x0, y0, width, height = (_number(v) for v in box)
    except ValueError:
        raise ValueError("has an odd viewBox") from None
    rules = class_rules(root)
    # the icon's colours, as exported and as now: shapes in them follow the icon's colour
    shades = [icon_colours(icon) for icon in icons]
    own = ({c for c, _, _ in shades}, {ink for _, ink, _ in shades})
    drawing = "".join(_clean(child, notes, name, rules, own) for child in root)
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
    exported = {key: dict(icon) for key, icon in icons.items()}  # the colours the files have
    listing = folder / "icons.json"
    if listing.exists():  # the colours, which the designer may change there
        try:
            entries = json.loads(listing.read_text(encoding="utf-8"))
        except (ValueError, UnicodeDecodeError) as error:
            entries = []
            report.problems.append(f"icons.json: {error}")
        for entry in entries if isinstance(entries, list) else []:
            if not isinstance(entry, dict):
                continue
            key = by_name.get(str(entry.get("file", "")).removesuffix(".svg"))
            colour = str(entry.get("colour", "")).strip().lower()
            if key is None or not colour:
                continue
            if not re.fullmatch(r"#[0-9a-f]{6}", colour):
                report.problems.append(f"icons.json: {entry['file']} colour {colour!r} (#rrggbb)")
                continue
            old = icon_colours(icons[key])[0]
            if colour != old.lower():
                report.changed.append((f"{icons[key]['name']} colour", old, colour))
                icons[key]["colour"] = colour
    for file in sorted(folder.glob("*.svg")):
        key = by_name.get(file.stem)
        if key is None:
            report.unknown.append(file.name)
            continue
        try:
            text = file.read_text(encoding="utf-8")
            new = read_icon(text, file.stem, report.notes, exported[key], icons[key])
        except (ValueError, UnicodeDecodeError) as error:
            report.problems.append(f"{file.name}: {error}")
            continue
        icon = icons[key]
        old = icon.get("draw") or (icon.get("text", ""), icon.get("badge", ""))
        now = new.get("draw") or (new.get("text", ""), new.get("badge", ""))
        if now == old:
            continue
        report.changed.append((file.stem, old, now))
        icon.pop("draw", None)
        icon.pop("text", None)
        icon.pop("badge", None)
        icon.update(new)
    if write and report.changed:
        save_icons(icons)
        report.written = True
    return report
