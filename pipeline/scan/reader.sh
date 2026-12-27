#!/usr/bin/env bash
# Starts the scan reader. The first run downloads the AI models, which takes a while.
set -euo pipefail
cd "$(dirname "$0")"
VENV="${PALPATE_VENV:-$HOME/.cache/palpate/venv}"
if [ ! -x "$VENV/bin/TotalSegmentator" ]; then
  uv venv -q --python 3.11 "$VENV"
  uv pip install -q --python "$VENV/bin/python" TotalSegmentator nibabel scikit-image trimesh fast-simplification pillow
fi
exec "$VENV/bin/python" reader.py
