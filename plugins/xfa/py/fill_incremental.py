"""Spike step 2: fill an XFA form by appending an incremental update.

Only the XFA `datasets` stream object is replaced. The original bytes are left
untouched (they stay a byte-for-byte prefix of the output), which is how Adobe
Reader itself saves a filled form and what the UR3 usage-rights signature
(Form: FillIn) is meant to permit.

Supports the Standard security handler, V4/R4 with AESV2 (what IRCC uses) and
unencrypted files. The new cross-reference section is written as an
uncompressed xref stream because the original file uses xref streams.

Usage: python -I fill_incremental.py <in.pdf> <values.json> <out.pdf>
values.json maps slash paths under xfa:data to strings, e.g.
  {"form1/Page1/PersonalDetails/Name/FamilyName": "TESTER"}
"""
import hashlib
import json
import os
import re
import struct
import sys
import zlib

import pikepdf
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from lxml import etree

XFA_DATA_NS = "http://www.xfa.org/schema/xfa-data/1.0/"


def find_datasets(pdf):
    xfa = pdf.Root.AcroForm.XFA
    for i in range(0, len(xfa), 2):
        if str(xfa[i]) == "datasets":
            return xfa[i + 1]
    raise SystemExit("no datasets packet")


def set_values(datasets_xml: bytes, values: dict) -> bytes:
    root = etree.fromstring(datasets_xml)
    data = root.find(f"{{{XFA_DATA_NS}}}data")
    if data is None:
        raise SystemExit("no xfa:data element")
    for path, value in values.items():
        node = data
        for part in path.split("/"):
            matches = [c for c in node if isinstance(c.tag, str) and etree.QName(c).localname == part]
            if not matches:
                raise SystemExit(f"path not found: {path} (at {part})")
            node = matches[0]
        if len([c for c in node if isinstance(c.tag, str)]):
            raise SystemExit(f"not a leaf: {path}")
        node.text = value
    # Keep the original serialisation style: no XML declaration, UTF-8.
    return etree.tostring(root, encoding="UTF-8")


def object_key(file_key: bytes, num: int, gen: int, aes: bool) -> bytes:
    h = hashlib.md5()
    h.update(file_key)
    h.update(struct.pack("<I", num)[:3])
    h.update(struct.pack("<I", gen)[:2])
    if aes:
        h.update(b"sAlT")
    return h.digest()[: min(len(file_key) + 5, 16)]


def aes_encrypt(key: bytes, plaintext: bytes) -> bytes:
    iv = os.urandom(16)
    padder = padding.PKCS7(128).padder()
    padded = padder.update(plaintext) + padder.finalize()
    enc = Cipher(algorithms.AES(key), modes.CBC(iv)).encryptor()
    return iv + enc.update(padded) + enc.finalize()


def raw_ref(trailer_bytes: bytes, key: bytes):
    m = re.search(rb"/" + key + rb"\s+(\d+\s+\d+\s+R)", trailer_bytes)
    return m.group(1).decode() if m else None


def main(in_path, values_path, out_path):
    original = open(in_path, "rb").read()
    values = json.load(open(values_path))

    pdf = pikepdf.open(in_path)
    ds = find_datasets(pdf)
    num, gen = ds.objgen
    new_xml = set_values(ds.read_bytes(), values)
    body = zlib.compress(new_xml, 9)

    enc = pdf.encryption if pdf.is_encrypted else None
    if enc is not None:
        if pdf.trailer.Encrypt.get("/V") != 4 or str(pdf.trailer.Encrypt.CF.StdCF.CFM) != "/AESV2":
            raise SystemExit("spike only supports V4 AESV2 encryption")
        body = aes_encrypt(object_key(enc.encryption_key, num, gen, aes=True), body)

    # Previous startxref and trailer info, read from the tail of the original.
    tail = original[-4096:]
    prev = int(re.findall(rb"startxref\s+(\d+)", tail)[-1])
    trailer_region = original[prev:prev + 4096]
    size = int(pdf.trailer.Size)
    root_ref = raw_ref(trailer_region, b"Root")
    info_ref = raw_ref(trailer_region, b"Info")
    encrypt_ref = raw_ref(trailer_region, b"Encrypt")
    id_match = re.search(rb"/ID\s*\[\s*(<[0-9A-Fa-f]+>)\s*(<[0-9A-Fa-f]+>)\s*\]", trailer_region)
    if not (root_ref and id_match):
        raise SystemExit("could not read trailer Root/ID")

    out = bytearray(original)
    if not out.endswith(b"\n"):
        out += b"\n"

    # 1. Replacement datasets stream (same object number/generation).
    ds_offset = len(out)
    out += (
        f"{num} {gen} obj\n<</Type/EmbeddedFile/Filter[/FlateDecode]/Length {len(body)}>>\nstream\n"
    ).encode()
    out += body + b"\nendstream\nendobj\n"

    # 2. Cross-reference stream for this update (xref streams are never encrypted).
    xref_num = size
    xref_offset = len(out)
    rows = sorted([(num, gen, ds_offset), (xref_num, 0, xref_offset)])
    entries = b"".join(struct.pack(">BIH", 1, off, g) for _, g, off in rows)
    index = " ".join(f"{n} 1" for n, _, _ in rows)
    trailer = f"/Type/XRef/Size {xref_num + 1}/Root {root_ref}/Prev {prev}/W[1 4 2]/Index[{index}]"
    if info_ref:
        trailer += f"/Info {info_ref}"
    if encrypt_ref:
        trailer += f"/Encrypt {encrypt_ref}"
    trailer += "/ID[" + id_match.group(1).decode() + id_match.group(2).decode() + "]"
    out += f"{xref_num} 0 obj\n<<{trailer}/Length {len(entries)}>>\nstream\n".encode()
    out += entries + b"\nendstream\nendobj\n"
    out += f"startxref\n{xref_offset}\n%%EOF\n".encode()

    open(out_path, "wb").write(out)
    print(f"wrote {out_path}: {len(original)} -> {len(out)} bytes; datasets obj {num} {gen}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
