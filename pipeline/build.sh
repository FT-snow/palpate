#!/usr/bin/env bash
# Builds public/models from the source GLBs in pipeline/raw (see README).
# Usage: pipeline/build.sh [organ ...]
set -euo pipefail
cd "$(dirname "$0")/.."
BLENDER="${BLENDER:-/mnt/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
script=pipeline/build.py
[[ "$BLENDER" == *.exe ]] && script=$(wslpath -w "$script")
organs=("$@"); [ $# -eq 0 ] && organs=(heart lungs liver kidney eye brain)
"$BLENDER" --background --factory-startup --python-exit-code 1 --python "$script" -- "${organs[@]}" | grep -E 'BUILT|EMPTY|Error|error|File "|line ' || true
for o in "${organs[@]}"; do
  bunx gltf-transform meshopt "pipeline/raw/built/$o.glb" "public/models/$o.glb" --level high >/dev/null
  cp "pipeline/raw/built/$o.json" "public/models/$o.json"
done
ls -la public/models
