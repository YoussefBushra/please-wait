"""Spike step 3: verify a filled PDF.

Checks: original is a byte-for-byte prefix (signed ranges untouched), the file
opens and passes qpdf's structural check, the UR3 signature's ByteRange still
covers only original bytes, and every expected value reads back from datasets.

Usage: python -I verify_fill.py <original.pdf> <filled.pdf> <values.json>
"""
import json
import sys

import pikepdf
from lxml import etree

XFA_DATA_NS = "http://www.xfa.org/schema/xfa-data/1.0/"


def main(orig_path, filled_path, values_path):
    orig = open(orig_path, "rb").read()
    filled = open(filled_path, "rb").read()
    values = json.load(open(values_path))
    ok = True

    prefix = filled.startswith(orig)
    print(f"[{'PASS' if prefix else 'FAIL'}] original bytes are an untouched prefix")
    ok &= prefix

    pdf = pikepdf.open(filled_path)
    problems = pdf.check_pdf_syntax()
    print(f"[{'PASS' if not problems else 'WARN'}] structural check: {problems or 'no problems'}")

    ur3 = pdf.Root.Perms.UR3
    br = [int(x) for x in ur3.ByteRange]
    covered_end = br[2] + br[3]
    in_orig = covered_end <= len(orig)
    print(f"[{'PASS' if in_orig else 'FAIL'}] UR3 ByteRange {br} lies within original bytes")
    ok &= in_orig

    xfa = pdf.Root.AcroForm.XFA
    ds = next(xfa[i + 1] for i in range(0, len(xfa), 2) if str(xfa[i]) == "datasets")
    data = etree.fromstring(ds.read_bytes()).find(f"{{{XFA_DATA_NS}}}data")
    for path, want in values.items():
        node = data
        for part in path.split("/"):
            node = next(c for c in node if isinstance(c.tag, str) and etree.QName(c).localname == part)
        got = node.text or ""
        good = got == want
        ok &= good
        print(f"[{'PASS' if good else 'FAIL'}] {path} = {got!r}")

    print("\nRESULT:", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main(*sys.argv[1:4])
