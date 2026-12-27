"""Before CodeZoo is imported: the tests run without the plugins installed on this computer."""

import os

os.environ["CODEZOO_LOAD_PLUGINS"] = ""
# Levels and Game are tested though they are not in the release (extras.py); test_extras.py
# tests the release itself
os.environ["CODEZOO_EXTRA_MODES"] = "1"
