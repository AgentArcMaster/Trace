"""Vercel entrypoint for the TRACE FastAPI application."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from trace_api.main import app
