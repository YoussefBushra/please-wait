// XFA packet access: the AcroForm /XFA entry is either one XDP stream or an
// array of (packet name, stream) pairs such as template, datasets, form.
import type { PdfDocument } from "./pdf/document.ts";
import { PdfDict, PdfError, PdfRef, PdfStream, PdfString, textString } from "./pdf/objects.ts";

export interface XfaPacket {
  name: string;
  /** Indirect reference of the packet stream; null if stored directly. */
  ref: PdfRef | null;
  stream: PdfStream;
}

export async function getXfaPackets(doc: PdfDocument): Promise<XfaPacket[]> {
  const catalog = await doc.catalog();
  const acro = await doc.resolve(catalog.get("AcroForm"));
  if (!(acro instanceof PdfDict)) throw new PdfError("not-xfa", "this PDF has no interactive form");
  const rawXfa = acro.get("XFA");
  const xfa = await doc.resolve(rawXfa);
  if (xfa === undefined || xfa === null) throw new PdfError("not-xfa", "this PDF form is not an XFA form");
  if (xfa instanceof PdfStream) return [{ name: "<xdp>", ref: rawXfa instanceof PdfRef ? rawXfa : null, stream: xfa }];
  if (!Array.isArray(xfa)) throw new PdfError("syntax", "invalid /XFA entry");
  const packets: XfaPacket[] = [];
  for (let i = 0; i + 1 < xfa.length; i += 2) {
    const name = await doc.resolve(xfa[i]);
    const raw = xfa[i + 1];
    const stream = await doc.resolve(raw);
    if (!(name instanceof PdfString) || !(stream instanceof PdfStream)) throw new PdfError("syntax", `invalid XFA packet #${i / 2}`);
    packets.push({ name: textString(name), ref: raw instanceof PdfRef ? raw : null, stream });
  }
  return packets;
}

export async function packetText(doc: PdfDocument, packet: XfaPacket): Promise<string> {
  return new TextDecoder().decode(await doc.streamData(packet.stream));
}

export async function findPacket(doc: PdfDocument, name: string): Promise<XfaPacket> {
  const packets = await getXfaPackets(doc);
  const p = packets.find((x) => x.name === name);
  if (!p) {
    const single = packets.length === 1 && packets[0].name === "<xdp>";
    throw new PdfError(single ? "unsupported" : "not-xfa", single ? "single-stream XFA forms are not supported yet" : `no XFA ${name} packet`);
  }
  return p;
}
