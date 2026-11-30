// XFA picture clauses: compile, match, format. Data, not code: nothing here is generated or eval'd.
// Design §5.3. Covers exactly the clauses on IMM 5257 page 1; anything else compiles to null
// so the mapper marks it unsupported.
import type { PictureClause, Rule } from "./schema.ts";

const NUM = /^num\{(9+)\}$/;
const DATE = /^date\{([^{}]+)\}$/;

export function compilePicture(src: string): PictureClause | null {
  const parts = src.split("|");
  if (parts.length > 1) {
    const clauses: PictureClause[] = [];
    for (const p of parts) {
      const c = compileOne(p);
      if (!c) return null;
      clauses.push(c);
    }
    return { kind: "alternatives", clauses };
  }
  return compileOne(src);
}

function compileOne(src: string): PictureClause | null {
  const n = NUM.exec(src);
  if (n) return { kind: "num", width: n[1].length };
  const d = DATE.exec(src);
  if (d && isDatePattern(d[1])) return { kind: "date", pattern: d[1] };
  return null;
}

/** YYYY, MM and DD exactly once each, separated by nothing or one of - / . */
function isDatePattern(p: string): boolean {
  const rest = p.replace("YYYY", "\u0001").replace("MM", "\u0002").replace("DD", "\u0003");
  if (!/^[\u0001\u0002\u0003\-/.]+$/.test(rest)) return false;
  return ["\u0001", "\u0002", "\u0003"].every((t) => rest.split(t).length === 2);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** The canonical value if `input` fits the clause, else null.
 *  num → left-padded digits; date → ISO "YYYY-MM-DD"; alternatives → first that fits. */
export function matchPicture(clause: PictureClause, input: string): string | null {
  switch (clause.kind) {
    case "num":
      return new RegExp(`^\\d{1,${clause.width}}$`).test(input) ? input.padStart(clause.width, "0") : null;
    case "date": {
      const order: string[] = [];
      const source = clause.pattern
        .replace(/[.]/g, "\\.")
        .replace(/YYYY|MM|DD/g, (t) => {
          order.push(t);
          return t === "YYYY" ? "(\\d{4})" : "(\\d{2})";
        });
      const m = new RegExp(`^${source}$`).exec(input);
      if (!m) return null;
      const part = (t: string) => Number(m[order.indexOf(t) + 1]);
      const y = part("YYYY"), mo = part("MM"), d = part("DD");
      if (mo < 1 || mo > 12 || d < 1 || d > (mo === 2 && isLeap(y) ? 29 : DAYS[mo - 1])) return null;
      return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    case "alternatives":
      for (const c of clause.clauses) {
        const r = matchPicture(c, input);
        if (r !== null) return r;
      }
      return null;
    default:
      return null;
  }
}

/** Renders a canonical value (see matchPicture) in the clause's own shape. */
export function formatPicture(clause: PictureClause, canonical: string): string {
  switch (clause.kind) {
    case "num":
      return canonical.padStart(clause.width, "0");
    case "date": {
      const [y, m, d] = canonical.split("-");
      return clause.pattern.replace("YYYY", y).replace("MM", m).replace("DD", d);
    }
    case "alternatives":
      return formatPicture(clause.clauses[0], canonical);
    default:
      return canonical;
  }
}

function pictureOf(rules: Rule[], role: "edit" | "data"): PictureClause | undefined {
  for (const r of rules) {
    if (r.status === "supported" && r.implementation?.kind === "picture" && r.implementation.role === role) {
      return r.implementation.clause;
    }
  }
  return undefined;
}

/** What goes into the datasets for one field: edit picture normalises, data picture formats.
 *  Values no picture can convert are returned as entered (XFA stores them unformatted). Values with no picture
 *  rules pass through unchanged. `rules` are the field's rules (any kinds). */
export function dataValue(rules: Rule[], value: string): string {
  const edit = pictureOf(rules, "edit");
  const data = pictureOf(rules, "data");
  if (!edit && !data) return value;
  let canonical = value;
  if (edit) {
    // Not parseable with the edit picture: XFA keeps the value as entered.
    canonical = matchPicture(edit, value) ?? value;
  }
  if (data) {
    // Not formattable with the bind picture: stored as entered (design §5.3).
    const c = matchPicture(data, canonical);
    return c === null ? canonical : formatPicture(data, c);
  }
  return canonical;
}
