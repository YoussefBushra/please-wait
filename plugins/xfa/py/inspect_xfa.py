"""Spike step 1: inspect an XFA PDF.

Reports: XFA packets, usage-rights (UR3) signature, field inventory,
script inventory (FormCalc vs JavaScript, by event), and the data packet shape.

Usage: python -I inspect_xfa.py <pdf> <outdir>
"""
import json
import sys
from collections import Counter
from pathlib import Path

import pikepdf
from lxml import etree

TEMPLATE_NS_PREFIX = "http://www.xfa.org/schema/xfa-template/"


def xfa_packets(pdf):
    xfa = pdf.Root.AcroForm.get("/XFA")
    if xfa is None:
        return None
    if isinstance(xfa, pikepdf.Array):
        names = [str(xfa[i]) for i in range(0, len(xfa), 2)]
        streams = [xfa[i + 1].read_bytes() for i in range(0, len(xfa), 2)]
        return list(zip(names, streams))
    return [("<single>", xfa.read_bytes())]


def localname(el):
    return etree.QName(el).localname if isinstance(el.tag, str) else None


def main(pdf_path, outdir):
    outdir = Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    pdf = pikepdf.open(pdf_path)
    report = {}

    perms = pdf.Root.get("/Perms")
    report["usage_rights"] = {
        "has_Perms": perms is not None,
        "Perms_keys": [str(k) for k in perms.keys()] if perms is not None else [],
    }
    acro = pdf.Root.AcroForm
    report["acroform_keys"] = [str(k) for k in acro.keys()]
    report["NeedsRendering"] = bool(pdf.Root.get("/NeedsRendering", False))
    report["pages"] = len(pdf.pages)

    packets = xfa_packets(pdf)
    report["packets"] = [(n, len(b)) for n, b in packets]
    for name, data in packets:
        safe = name.strip("<>").replace("/", "_") or "packet"
        (outdir / f"packet_{safe}.xml").write_bytes(data)

    # Template analysis
    template_xml = b"".join(b for n, b in packets if n == "template")
    tree = etree.fromstring(template_xml)
    fields = [e for e in tree.iter() if localname(e) == "field"]
    subforms = [e for e in tree.iter() if localname(e) == "subform"]
    ui_types = Counter()
    for f in fields:
        ui = next((c for c in f if localname(c) == "ui"), None)
        if ui is not None and len(ui):
            ui_types[localname(ui[0])] += 1
    scripts = [e for e in tree.iter() if localname(e) == "script"]
    script_langs = Counter((s.get("contentType") or "application/x-formcalc") for s in scripts)
    events = Counter()
    for s in scripts:
        parent = s.getparent()
        if localname(parent) == "event":
            events[parent.get("activity") or "?"] += 1
        else:
            events[f"<{localname(parent)}>"] += 1
    script_chars = sum(len(s.text or "") for s in scripts)
    repeatable = sum(
        1 for sf in subforms
        if any(localname(c) == "occur" and (c.get("max") not in (None, "1")) for c in sf)
    )
    validations = sum(1 for e in tree.iter() if localname(e) == "validate")
    patterns = sum(1 for e in tree.iter() if localname(e) == "picture")

    report["template"] = {
        "namespace": tree.nsmap.get(None),
        "fields": len(fields),
        "subforms": len(subforms),
        "repeatable_subforms": repeatable,
        "field_ui_types": dict(ui_types.most_common()),
        "scripts": len(scripts),
        "script_languages": dict(script_langs),
        "script_events": dict(events.most_common()),
        "script_total_chars": script_chars,
        "validate_elements": validations,
        "picture_clauses": patterns,
    }

    # Data packet shape
    ds = b"".join(b for n, b in packets if n == "datasets")
    if ds:
        dtree = etree.fromstring(ds)
        leaves = [e for e in dtree.iter() if isinstance(e.tag, str) and len(e) == 0]
        report["datasets"] = {
            "leaf_nodes": len(leaves),
            "nonempty_leaves": sum(1 for e in leaves if (e.text or "").strip()),
            "root_children": [localname(c) for c in dtree],
        }

    # Sample of named fields with captions
    sample = []
    for f in fields[:40]:
        cap = "".join(f.xpath(".//*[local-name()='caption']//text()")).strip()
        sample.append({"name": f.get("name"), "caption": cap[:80]})
    report["field_sample"] = sample

    (outdir / "report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps({k: v for k, v in report.items() if k != "field_sample"}, indent=2))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
