"""Private speech recognition in the browser, for any app.

So far: voice commands a person teaches in their own words. Planned: speech as text.

The listening is JavaScript (``web/``); the Python part ships it, fetches the speech model,
checks word lists and serves the page for teaching and testing words.
"""

from pathlib import Path

__version__ = "0.1.0"

WEB_DIR = Path(__file__).parent / "web"
