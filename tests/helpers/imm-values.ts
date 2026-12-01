// Fictional answers for IMM 5257 pages 1-3 (SOM-keyed), as one value map.
import { readFileSync } from "node:fs";

const read = (n: number) => JSON.parse(readFileSync(`fixtures/imm5257/synthetic_page${n}.json`, "utf8")) as Record<string, string>;
export const PAGE1 = read(1);
export const PAGE2 = read(2);
export const PAGE3 = read(3);
export const VALUES: Record<string, string> = { ...PAGE1, ...PAGE2, ...PAGE3 };
