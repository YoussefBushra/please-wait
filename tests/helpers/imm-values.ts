// Fictional answers for IMM 5257 pages 1 and 2 (SOM-keyed), as one value map.
import { readFileSync } from "node:fs";

export const PAGE1 = JSON.parse(readFileSync("fixtures/imm5257/synthetic_page1.json", "utf8")) as Record<string, string>;
export const PAGE2 = JSON.parse(readFileSync("fixtures/imm5257/synthetic_page2.json", "utf8")) as Record<string, string>;
export const VALUES: Record<string, string> = { ...PAGE1, ...PAGE2 };
