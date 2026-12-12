"""Local web dashboard for Basilisk scripts (``basilisk-mcp dashboard``)."""

from .app import create_app, ensure_starter

__all__ = ["create_app", "ensure_starter"]
