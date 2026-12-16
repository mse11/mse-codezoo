"""Has the speech model behind the voice commands learned Slovak yet?

    uv run python scripts/check_slovak_speech.py
    uv run python scripts/check_slovak_speech.py --language cs

Asks Hugging Face which languages Cohere's speech models list, and Earshot's code which ones
it offers (the languages come from Cohere; Earshot then has to convert the new model). Ends
with exit code 1 when the language turned up, so the monthly job in
.github/workflows/slovak-speech.yml turns red and GitHub sends an e-mail; with 2 when the
answer can't be had.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request

MODELS = (
    "https://huggingface.co/api/models?author=CohereLabs"
    "&pipeline_tag=automatic-speech-recognition&full=true"
)
EARSHOT = "https://raw.githubusercontent.com/rjwittams/earshot/main/src/modelstore.ts"


def fetch(url: str) -> str:
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.read().decode("utf-8")


def model_languages(listing: str) -> dict[str, list[str]]:
    """Model id -> its language codes, from Hugging Face's list (two-letter tags)."""
    return {
        model["id"]: sorted(tag for tag in model["tags"] if re.fullmatch("[a-z]{2}", tag))
        for model in json.loads(listing)
    }


def earshot_languages(source: str) -> list[str]:
    """The codes in Earshot's ``export const LANGUAGES = [...]``."""
    found = re.search(r"LANGUAGES\s*=\s*\[([^\]]*)\]", source)
    return re.findall(r'"([a-z]{2})"', found[1]) if found else []


def main() -> int:
    parser = argparse.ArgumentParser(description="Does the speech model know a language yet?")
    parser.add_argument("--language", default="sk", help="two-letter code (default: sk)")
    wanted = parser.parse_args().language
    try:
        places = model_languages(fetch(MODELS))
        places["Earshot"] = earshot_languages(fetch(EARSHOT))
    except (OSError, ValueError, KeyError) as error:
        print(f"Can't tell: {error}")
        return 2
    # an empty list means the page changed, not that there are no languages
    if len(places) < 2 or not places["Earshot"]:
        print("Can't tell: Hugging Face or Earshot lists its languages in another way now.")
        return 2
    for name, languages in places.items():
        print(f"{'YES' if wanted in languages else 'no ':3}  {name}: {' '.join(languages)}")
    found = [name for name, languages in places.items() if wanted in languages]
    print(f"\n{wanted} is in: {', '.join(found)}" if found else f"\n{wanted} isn't there yet.")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
