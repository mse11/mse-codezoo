"""Whole spoken sentences ("na riadku 2 zmeň krok na 4"): Whisper, made ready for the browser on
this computer the first time.

The page doesn't write down what was said: it asks which of the sentences allowed now fits the
sound best (web/whisper/). That needs Whisper as ONNX, 8-bit and able to take less than 30 s:

- Slovak: KInIT's ``kinit/whisper-base-sk`` is published only as PyTorch weights. It has exactly
  the structure of OpenAI's ``whisper-base``, whose ONNX files exist, so its weights are put into
  those (whisper_sk_map.json says which goes where).
- English: OpenAI's ``whisper-base.en`` as ONNX.

Then both are shrunk to 8 bits and the encoder is changed to take a sound of any length up to
30 s. That needs ``numpy``, ``onnx`` and ``onnxruntime`` (``pip install mse-voicekit[sentences]``).
Without them the finished files are fetched from mse-codezoo's GitHub releases instead.

Every file fetched comes from one fixed revision and is checked against its hash. The original
files are deleted once the model is made: only the result is kept.
"""

from __future__ import annotations

import hashlib
import json
import logging
import shutil
import tempfile
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from mse_voicekit import model

HF = "https://huggingface.co/"
RELEASE_URL = "https://github.com/mse11/mse-codezoo/releases/download/voice-sentences-1/"
MAP = Path(__file__).with_name("whisper_sk_map.json")
# what the page needs, all in sentences/LANGUAGE/
OUTPUTS = ("encoder.onnx", "decoder.onnx", "tokenizer.json")


@dataclass(frozen=True)
class Source:
    repo: str
    revision: str
    path: str
    size: int
    sha256: str

    @property
    def name(self) -> str:
        return f"{self.repo.replace('/', '--')}--{Path(self.path).name}"

    @property
    def url(self) -> str:
        return f"{HF}{self.repo}/resolve/{self.revision}/{self.path}"


@dataclass(frozen=True)
class Language:
    model: str  # what the person is told
    license: str
    encoder: Source
    decoder: Source
    tokenizer: Source
    # the tokens the decoder starts from: "transcribe, in this language, without times"
    prefix: tuple[str, ...]
    weights: Source | None = None  # put into the graphs when they aren't the model's own
    # the finished files, for a computer that can't make them: {name: (size, sha256)}. Made
    # with onnx 1.23.2 and onnxruntime 1.32.0; the same versions make them byte for byte.
    ready: dict[str, tuple[int, str]] | None = None


WHISPER_BASE = "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c"
WHISPER_BASE_EN = "51eefc0af78b103839eda9e7e4f4186acc6517fe"
KINIT = "d33c836202b33c75bd3d04633cb7ffa638fed0c5"

LANGUAGES: dict[str, Language] = {
    "sk": Language(
        model="kinit/whisper-base-sk (KInIT, Apache-2.0)",
        license="Apache-2.0",
        encoder=Source(
            "onnx-community/whisper-base",
            WHISPER_BASE,
            "onnx/encoder_model.onnx",
            82468078,
            "a9f3b752833b49e880dec91ee5b6d936112be7c3ea07c221024ba493439f46fe",
        ),
        decoder=Source(
            "onnx-community/whisper-base",
            WHISPER_BASE,
            "onnx/decoder_model_merged.onnx",
            208521528,
            "514903744bb1b45803ec571af99b31110491c6f77b0a154825866995fb124b73",
        ),
        weights=Source(
            "kinit/whisper-base-sk",
            KINIT,
            "model.safetensors",
            290403936,
            "9f27419f9c28edbe5c3b6b2a702433c641b0b2eb074246b8c521ffe163cbe5d1",
        ),
        tokenizer=Source(
            "kinit/whisper-base-sk",
            KINIT,
            "tokenizer.json",
            3931230,
            "e219ec3fba63df814299785ff6caaf7be3c474a52962fe48c0710b12f4b9bb05",
        ),
        prefix=("<|startoftranscript|>", "<|sk|>", "<|transcribe|>", "<|notimestamps|>"),
        ready={
            "encoder.onnx": (
                23355251,
                "77948b1aeb3ae7449e7f7a5434451636f192454c0e09e0be32d6919327c69631",
            ),
            "decoder.onnx": (
                53893295,
                "02175ef1f70ebfa8d60b2cd95d7340a92eee28c5080d247dc4ba2282acde7564",
            ),
        },
    ),
    "en": Language(
        model="openai/whisper-base.en (OpenAI, Apache-2.0)",
        license="Apache-2.0",
        encoder=Source(
            "onnx-community/whisper-base.en",
            WHISPER_BASE_EN,
            "onnx/encoder_model.onnx",
            82468078,
            "1cc86302d480b061452d348638064383ab41b6f3333ddd0e423532d14edaf535",
        ),
        decoder=Source(
            "onnx-community/whisper-base.en",
            WHISPER_BASE_EN,
            "onnx/decoder_model_merged.onnx",
            208519480,
            "e98d168e2d82e7fb4fabcceabc4ec8ef986c864ddd5fc66ff3ef1410cd2c5cff",
        ),
        tokenizer=Source(
            "onnx-community/whisper-base.en",
            WHISPER_BASE_EN,
            "tokenizer.json",
            2405679,
            "5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0",
        ),
        prefix=("<|startoftranscript|>", "<|notimestamps|>"),
        ready={
            "encoder.onnx": (
                23355982,
                "692ded039e635dcc494facbf627f73f22ea5c2a7bcd33fa900d18cbe854742da",
            ),
            "decoder.onnx": (
                53892783,
                "fc31a74571f8e233891652d5271f64eb2bca0a7c79ad6cf9a1e0c5125c5be305",
            ),
        },
    ),
}


def folder(language: str) -> Path:
    return model.folder("sentences") / language


def ready(language: str) -> bool:
    """Made already: the manifest is written last, and only when every file is there."""
    target = folder(language)
    try:
        manifest = json.loads((target / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    files = manifest.get("files", {})
    return all(
        (target / name).is_file()
        and (target / name).stat().st_size == files.get(name, {}).get("size")
        for name in OUTPUTS
    )


def _sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _fetch(
    url: str,
    name: str,
    size: int,
    sha256: str,
    into: Path,
    say: Callable[[str], None],
    source: Path | None,
) -> Path:
    """One file, checked: copied from ``source`` when it is there (any name), else downloaded."""
    target = into / name
    copy = None
    if source is not None:
        for candidate in source.rglob("*"):
            if (
                candidate.is_file()
                and candidate.stat().st_size == size
                and _sha256(candidate) == sha256
            ):
                copy = candidate
                break
    say(f"{'copying' if copy else 'fetching'} {Path(url).name} ({size / 1e6:.0f} MB)")
    part = target.with_name(target.name + ".part")
    try:
        if copy:
            shutil.copyfile(copy, part)
        else:
            urllib.request.urlretrieve(url, part)
    except OSError as exc:
        part.unlink(missing_ok=True)
        raise model.DownloadError(f"{Path(url).name} could not be fetched: {exc}") from None
    if _sha256(part) != sha256:
        part.unlink()
        raise model.DownloadError(f"{Path(url).name} isn't the expected file; nothing was kept")
    part.replace(target)
    return target


def read_safetensors(path: Path) -> dict[str, Any]:
    """{name: numpy array} from a .safetensors file (its format is a length, JSON, then the
    numbers), without the safetensors package."""
    import numpy as np

    types = {"F32": np.float32, "F16": np.float16, "BF16": None, "I64": np.int64}
    data = path.read_bytes()
    length = int.from_bytes(data[:8], "little")
    header = json.loads(data[8 : 8 + length])
    start = 8 + length
    arrays = {}
    for name, info in header.items():
        if name == "__metadata__":
            continue
        kind = types.get(info["dtype"])
        if kind is None:
            raise model.DownloadError(
                f"{path.name}: numbers of type {info['dtype']} aren't supported"
            )
        first, last = info["data_offsets"]
        arrays[name] = np.frombuffer(
            data, kind, (last - first) // np.dtype(kind).itemsize, start + first
        )
        arrays[name] = arrays[name].reshape(info["shape"])
    return arrays


def put_weights(graph: Any, weights: dict[str, Any], plan: dict[str, list[Any]]) -> int:
    """Replaces the graph's numbers by the model's own: plan is {graph name: [model name,
    transposed]}. Gives how many were replaced; every one in the plan must be."""
    import numpy as np
    from onnx import numpy_helper

    done = 0
    for init in graph.graph.initializer:
        if init.name not in plan:
            continue
        name, transposed = plan[init.name]
        array = weights[name].T if transposed else weights[name]
        if tuple(array.shape) != tuple(init.dims):
            raise model.DownloadError(
                f"{name} doesn't fit {init.name}: {array.shape} != {init.dims}"
            )
        init.CopyFrom(
            numpy_helper.from_array(np.ascontiguousarray(array, dtype=np.float32), init.name)
        )
        done += 1
    if done != len(plan):
        raise model.DownloadError(
            f"only {done} of {len(plan)} parts of the model found their place"
        )
    return done


def shorten(graph: Any) -> None:
    """Lets the encoder take less than 30 s: its position table is cut to the sound's length
    (embed_positions[:frames]) instead of being added whole. Faster, and more often right."""
    from onnx import TensorProto, helper

    g = graph.graph
    add = next(n for n in g.node if n.op_type == "Add" and "embed_positions.weight" in n.input)
    other = next(i for i in add.input if i != "embed_positions.weight")
    nodes = [
        helper.make_node("Shape", [other], ["pos_shape"]),
        helper.make_node("Gather", ["pos_shape", "pos_one"], ["pos_len"], axis=0),
        helper.make_node(
            "Slice", ["embed_positions.weight", "pos_zero", "pos_len", "pos_zero"], ["pos_cut"]
        ),
    ]
    g.initializer.extend(
        [
            helper.make_tensor("pos_one", TensorProto.INT64, [1], [1]),
            helper.make_tensor("pos_zero", TensorProto.INT64, [1], [0]),
        ]
    )
    at = list(g.node).index(add)
    for k, node in enumerate(nodes):
        g.node.insert(at + k, node)
    add.input[list(add.input).index("embed_positions.weight")] = "pos_cut"


def special_tokens(tokenizer: Path, names: tuple[str, ...]) -> dict[str, int]:
    added = json.loads(tokenizer.read_text(encoding="utf-8"))["added_tokens"]
    ids = {token["content"]: token["id"] for token in added}
    return {name: ids[name] for name in (*names, "<|endoftext|>")}


def _make(
    language: Language, work: Path, out: Path, say: Callable[[str], None], source: Path | None
) -> None:
    import onnx
    from onnxruntime.quantization import QuantType, quantize_dynamic

    got = {
        part: _fetch(s.url, s.name, s.size, s.sha256, work, say, source)
        for part, s in (
            ("encoder", language.encoder),
            ("decoder", language.decoder),
            ("weights", language.weights),
        )
        if s is not None
    }
    plan = json.loads(MAP.read_text(encoding="utf-8")) if language.weights else None
    weights = read_safetensors(got["weights"]) if language.weights else None
    for part, kind in (("encoder", QuantType.QUInt8), ("decoder", QuantType.QInt8)):
        graph = got[part]
        if weights is not None:
            say(f"putting the model's own weights into the {part}")
            loaded = onnx.load(graph)
            put_weights(loaded, weights, plan[part])
            graph = work / f"{part}-own.onnx"
            onnx.save(loaded, graph)
        say(f"shrinking the {part} to 8 bits")
        small = work / f"{part}-8bit.onnx"
        logging.disable(logging.WARNING)  # its advice to prepare the model first: not needed
        try:
            quantize_dynamic(
                graph,
                small,
                weight_type=kind,
                per_channel=True,
                reduce_range=False,
                extra_options={"EnableSubgraph": True},  # the decoder's two halves too
            )
        finally:
            logging.disable(logging.NOTSET)
        if part == "encoder":
            loaded = onnx.load(small)
            shorten(loaded)
            onnx.checker.check_model(loaded)
            onnx.save(loaded, out / "encoder.onnx")
        else:
            shutil.copyfile(small, out / "decoder.onnx")


def _ready_made(
    name: str, language: Language, out: Path, say: Callable[[str], None], source: Path | None
) -> None:
    if not language.ready:
        raise model.DownloadError("there are no ready-made files for it")
    for file, (size, sha256) in language.ready.items():
        got = _fetch(
            RELEASE_URL + f"{name}-{file}", f"{name}-{file}", size, sha256, out, say, source
        )
        got.replace(out / file)


def prepare(name: str, say: Callable[[str], None], source: Path | None = None) -> None:
    """Makes the sentence model for this language, unless it is made already. ``source``: a
    folder where the files to fetch may be already (checked by hash, any name)."""
    if name not in LANGUAGES:
        raise model.DownloadError(
            f"no sentence model for {name!r}: there are {', '.join(LANGUAGES)}"
        )
    if ready(name):
        return
    language = LANGUAGES[name]
    out = folder(name)
    out.mkdir(parents=True, exist_ok=True)
    (out / "manifest.json").unlink(missing_ok=True)
    say(f"sentence model for {name}: {language.model}")
    tokenizer = _fetch(
        language.tokenizer.url,
        "tokenizer.json",
        language.tokenizer.size,
        language.tokenizer.sha256,
        out,
        say,
        source,
    )
    try:
        import numpy  # noqa: F401
        import onnx  # noqa: F401
        import onnxruntime  # noqa: F401
    except ImportError:
        say("numpy, onnx and onnxruntime aren't here: fetching ready-made files")
        try:
            _ready_made(name, language, out, say, source)
        except model.DownloadError as exc:
            raise model.DownloadError(
                f"the sentence model can't be made here ({exc}). "
                "Install mse-voicekit[sentences] (numpy, onnx, onnxruntime) and try again."
            ) from None
    else:
        work = Path(tempfile.mkdtemp(prefix="mse-voicekit-", dir=out))
        try:
            _make(language, work, out, say, source)
        finally:
            shutil.rmtree(work, ignore_errors=True)
    files = {
        file: {"size": (out / file).stat().st_size, "sha256": _sha256(out / file)}
        for file in OUTPUTS
    }
    manifest = {
        "language": name,
        "model": language.model,
        "special": special_tokens(tokenizer, language.prefix),
        "prefix": list(language.prefix),
        "files": files,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    say(f"sentence model for {name} ready ({sum(f['size'] for f in files.values()) / 1e6:.0f} MB)")
