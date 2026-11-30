// Minimal XML tree with exact source offsets, so the writer can replace one element's bytes and
// leave every other byte unchanged (necropolis-kit K3.4). Browser-compatible.
// Handles elements, attributes (quoted), text, comments, CDATA, processing instructions and the
// five predefined entities plus numeric character references. No DTDs (rejected).

export interface XNode {
  name: string;
  attrs: Record<string, string>;
  children: XNode[];
  /** Offset of "<" of the start tag. */
  start: number;
  /** Offset just after ">" of the start tag (equals `end` for an empty element). */
  openEnd: number;
  /** Offset of "<" of the end tag (equals `end` for an empty element). */
  closeStart: number;
  /** Offset just after the element. */
  end: number;
  /** Decoded text directly inside the element (children's text excluded). */
  text: string;
  empty: boolean;
}

export class XmlError extends Error {}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

export function decode(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e: string) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    if (e in ENTITIES) return ENTITIES[e];
    throw new XmlError(`unknown entity ${m}`);
  });
}

export function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Characters XML 1.0 cannot carry. */
export const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;

export function parse(src: string): XNode {
  const root: XNode = { name: "#document", attrs: {}, children: [], start: 0, openEnd: 0, closeStart: src.length, end: src.length, text: "", empty: false };
  const stack: XNode[] = [root];
  let i = 0;
  const top = () => stack[stack.length - 1];
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    const textEnd = lt < 0 ? src.length : lt;
    if (textEnd > i) top().text += decode(src.slice(i, textEnd));
    if (lt < 0) break;
    if (src.startsWith("<!--", lt)) {
      const e = src.indexOf("-->", lt + 4);
      if (e < 0) throw new XmlError("unclosed comment");
      i = e + 3;
    } else if (src.startsWith("<![CDATA[", lt)) {
      const e = src.indexOf("]]>", lt + 9);
      if (e < 0) throw new XmlError("unclosed CDATA");
      top().text += src.slice(lt + 9, e);
      i = e + 3;
    } else if (src.startsWith("<?", lt)) {
      const e = src.indexOf("?>", lt + 2);
      if (e < 0) throw new XmlError("unclosed processing instruction");
      i = e + 2;
    } else if (src.startsWith("<!", lt)) {
      throw new XmlError("DOCTYPE and DTD declarations are not supported");
    } else if (src[lt + 1] === "/") {
      const e = src.indexOf(">", lt);
      if (e < 0) throw new XmlError("unclosed end tag");
      const name = src.slice(lt + 2, e).trim();
      const node = stack.pop()!;
      if (node === root || node.name !== name) throw new XmlError(`mismatched </${name}> at ${lt}`);
      node.closeStart = lt;
      node.end = e + 1;
      i = e + 1;
    } else {
      const m = /^<([A-Za-z_][\w.:-]*)/.exec(src.slice(lt, lt + 200));
      if (!m) throw new XmlError(`bad tag at ${lt}`);
      let j = lt + m[0].length;
      const attrs: Record<string, string> = {};
      for (;;) {
        while (/\s/.test(src[j] ?? "")) j++;
        if (src[j] === ">" || src.startsWith("/>", j)) break;
        const a = /^([A-Za-z_][\w.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/.exec(src.slice(j, j + 4096));
        if (!a) throw new XmlError(`bad attribute at ${j}`);
        attrs[a[1]] = decode(a[3] ?? a[4] ?? "");
        j += a[0].length;
      }
      const empty = src.startsWith("/>", j);
      const openEnd = j + (empty ? 2 : 1);
      const node: XNode = { name: m[1], attrs, children: [], start: lt, openEnd, closeStart: openEnd, end: openEnd, text: "", empty };
      top().children.push(node);
      if (!empty) stack.push(node);
      i = openEnd;
    }
  }
  if (stack.length !== 1) throw new XmlError(`unclosed <${top().name}>`);
  return root;
}

export const child = (n: XNode, name: string) => n.children.find((c) => c.name === name);
export const children = (n: XNode, name: string) => n.children.filter((c) => c.name === name);
