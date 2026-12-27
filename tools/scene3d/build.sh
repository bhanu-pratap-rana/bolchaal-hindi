#!/bin/zsh
# build.sh <sculta command> <output dir> [parts...]: models to GLB (in parallel), then one packed file
set -e; B=$1; O=$2; shift 2; cd ${0:A:h}
L=($@); (( $# )) || L=(head face hair body arm auto street)
for f in $L; do ( $B eval --strict --scene --out $O/$f.glb $f.sculta > $O/$f.log 2>&1 || { echo "== $f"; grep -v -E "^- |tags" $O/$f.log | head -5; } ) & done; wait
${PY:-python3} pack.py $O | head -1
