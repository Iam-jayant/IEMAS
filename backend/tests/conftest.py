"""
Shared test setup.

app.database connects at import time unless DEV_MODE is on, so unit tests
import the app in DEV_MODE (no real database) and wire an in-memory SQLite
database per test where they need one.
"""
import os

os.environ.setdefault("DEV_MODE", "true")
