// Builds a tiny, unencrypted XFA PDF with a classic xref table, so the
// table-based writer path is tested without any official form.
import { ascii, concat } from "../../plugins/xfa/src/pdf/objects.ts";

export function minimalXfaPdf(): Uint8Array {
  const datasets =
    '<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data>' +
    "<form1><Applicant><FamilyName/><GivenName>OLD</GivenName></Applicant></form1>" +
    "</xfa:data></xfa:datasets>";
  const objects = [
    "<</Type/Catalog/Pages 2 0 R/AcroForm 3 0 R/NeedsRendering true>>",
    "<</Type/Pages/Kids[]/Count 0>>",
    "<</Fields[]/XFA[(datasets) 4 0 R]>>",
    `<</Length ${datasets.length}>>\nstream\n${datasets}\nendstream`,
  ];
  let body = "%PDF-1.7\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f\r\n`;
  for (const off of offsets) body += `${String(off).padStart(10, "0")} 00000 n\r\n`;
  body += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R/ID[<0123456789abcdef><0123456789abcdef>]>>\nstartxref\n${xref}\n%%EOF\n`;
  return concat([ascii(body)]);
}
