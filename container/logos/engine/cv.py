"""Compatibility import: one shared CV implementation for Logos and components."""
from pathlib import Path
import sys

studio_root = str(Path(__file__).resolve().parents[3])
if studio_root not in sys.path:
    sys.path.insert(0, studio_root)
from components.cv_runtime.runtime import CVRuntime, ref
