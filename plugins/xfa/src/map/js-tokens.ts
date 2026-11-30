// Minimal JS lexing and script classifiers. Design §4.3 and §4.4. Browser-compatible.
//
// This is not a JS parser. It does two safe things: it blanks comments and string contents so
// words inside them cannot trigger or hide anything, and it matches a few exact script shapes.
// Anything it does not recognise returns null and falls through to "no translator yet".

export type Classification =
  | { kind: "inert"; why: "comments-only" | "ui-only"; detail?: string }
  | { kind: "unsupported"; reason: string };

/** The code with comments removed and string/template contents emptied (quotes are kept). */
export function codeOnly(src: string): string {
  let out = "";
  for (let i = 0; i < src.length; ) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n" && src[i] !== "\r") i++;
    } else if (c === "/" && n === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end < 0 ? src.length : end + 2;
      out += " ";
    } else if (c === '"' || c === "'" || c === "`") {
      out += c;
      i++;
      while (i < src.length && src[i] !== c) i += src[i] === "\\" ? 2 : 1;
      out += c;
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

// Exact shape of the "advance focus when the box is full" change scripts (DOB year, month).
const FOCUS_ADVANCE =
  /^var (\w+) = xfa\.event\.newText; if \(\1\.length == \d+\) xfa\.host\.setFocus\([\w.]+\);$/;

const BLOCKLIST: { re: RegExp; reason: string }[] = [
  { re: /\bconsole\s*\./, reason: "uses the Acrobat debug console (console.*)" },
  { re: /\bresolveNodes?\s*\(\s*[^)"']*[+\[]|\bresolveNodes?\s*\([^)]*\+/, reason: "dynamic SOM expression (resolveNode with a built string)" },
  { re: /\.\s*(?:presence|h|w|x|y|layout)\s*=(?!=)/, reason: "changes layout or visibility (presence/size/position)" },
  { re: /\bglobValidatePressed\b/, reason: "reads or writes shared form state (globValidatePressed)" },
  { re: /\bxfa\.host\.(?:messageBox|response|gotoURL|exportData|importData|print)\b/, reason: "opens a dialog or leaves the form (xfa.host)" },
  { re: /\bxfa\.(?:layout|form\.remerge|form\.execCalculate|form\.execValidate)\b/, reason: "layout or form-wide execution (xfa.layout / xfa.form)" },
  { re: /\bapp\.(?:alert|response|launchURL)\b|\bSOAP\b|\bnet\./, reason: "network or app dialog call" },
];

/** Classifies one script. null means "no special handling": the translators or the
 *  fallback decide. Never guesses: only exact shapes become inert. */
export function classifyScript(src: string): Classification | null {
  const code = codeOnly(src);
  if (code.trim() === "") return { kind: "inert", why: "comments-only" };
  const flat = code.replace(/\s+/g, " ").trim();
  if (FOCUS_ADVANCE.test(flat)) {
    return { kind: "inert", why: "ui-only", detail: "moves keyboard focus to the next box; changes no data" };
  }
  for (const b of BLOCKLIST) if (b.re.test(code)) return { kind: "unsupported", reason: b.reason };
  return null;
}

/** Same length as `src`; comments and string contents become spaces (newlines are kept), so
 *  offsets found in the mask are valid in the source. */
export function maskCode(src: string): string {
  const out = src.split("");
  for (let i = 0; i < src.length; ) {
    const c = src[i];
    const n = src[i + 1];
    const blank = (from: number, to: number) => {
      for (let k = from; k < to; k++) if (out[k] !== "\n" && out[k] !== "\r") out[k] = " ";
    };
    if (c === "/" && n === "/") {
      let j = i;
      while (j < src.length && src[j] !== "\n" && src[j] !== "\r") j++;
      blank(i, j);
      i = j;
    } else if (c === "/" && n === "*") {
      const end = src.indexOf("*/", i + 2);
      const j = end < 0 ? src.length : end + 2;
      blank(i, j);
      i = j;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1;
      blank(i + 1, Math.min(j, src.length));
      i = j + 1;
    } else {
      i++;
    }
  }
  return out.join("");
}

/** Cuts `function name(...) { ... }` out of a script object by brace matching on the mask. */
export function cutFunction(src: string, name: string): string {
  const mask = maskCode(src);
  const m = new RegExp(`\\bfunction\\s+${name}\\s*\\(`).exec(mask);
  if (!m) throw new Error(`function ${name} not found`);
  const open = mask.indexOf("{", m.index);
  if (open < 0) throw new Error(`function ${name}: no body`);
  let depth = 0;
  for (let k = open; k < mask.length; k++) {
    if (mask[k] === "{") depth++;
    else if (mask[k] === "}" && --depth === 0) return src.slice(m.index, k + 1);
  }
  throw new Error(`function ${name}: unbalanced braces`);
}
