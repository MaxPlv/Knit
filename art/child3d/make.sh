#!/bin/bash
# Полная сборка модели: геометрия в Blender, затем сжатие для сайта.
set -eo pipefail; cd "$(dirname "$0")"
blender -b --python-exit-code 1 -P build.py -- "$@" 2>&1 | grep -E '##|Error|line' 
npx --yes @gltf-transform/cli@4 meshopt child-raw.glb ../../public/models/child.glb --level medium | tail -2
ls -la ../../public/models/child.glb
