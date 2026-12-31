"""A web page's picture and sound, for any app.

So far: recording the page as a video, saved on the person's computer, and still copies of the
page to show to somebody else. Planned: live streaming.

The work is JavaScript (``web/``); the Python part only ships it.
"""

from pathlib import Path

__version__ = "0.1.0"

WEB_DIR = Path(__file__).parent / "web"
