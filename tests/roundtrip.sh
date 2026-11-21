#!/bin/sh
# Round-trip test: fill the official form with synthetic data, then verify it
# three ways (byte prefix + UR3 range, datasets read-back, pdf.js XFA render).
set -eu
cd "$(dirname "$0")/.."
PY=${PYTHON:-.venv/bin/python}
FORM=fixtures/imm5257/imm5257e.pdf
VALUES=fixtures/imm5257/synthetic_values.json
OUT=out/imm5257e-filled.pdf
[ -f "$FORM" ] || node tools/fetch_fixture.mjs
mkdir -p out
"$PY" -I plugins/xfa/py/fill_incremental.py "$FORM" "$VALUES" "$OUT"
"$PY" -I plugins/xfa/py/verify_fill.py "$FORM" "$OUT" "$VALUES"
node plugins/xfa/js/xfa_render.mjs "$OUT" "$VALUES"
echo "ROUNDTRIP: PASS"
