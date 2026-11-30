// Pure: which HTML control a model field gets (design §6.2, R6.4).
import type { Field, Option } from "../schema.ts";

export type Control =
  | { kind: "text"; maxLength: number | null; inputMode: "text" | "numeric" | "decimal" }
  | { kind: "date" }
  | { kind: "select"; options: Option[] }
  | { kind: "radio"; options: Option[] }
  /** Checkbox: options[0] is the "on" value, options[1] the "off" value (the order form technologies list them in). */
  | { kind: "check"; on: string; off: string }
  /** Set by the form's own scripts or by the original software; the applicant is not asked. */
  | { kind: "derived" }
  /** We cannot offer a safe control (for example a list whose options we could not read). */
  | { kind: "unavailable"; reason: string };

export function controlFor(field: Field): Control {
  if (field.role === "derived") return { kind: "derived" };
  switch (field.uiType) {
    case "textEdit":
      return {
        kind: "text",
        maxLength: field.maxChars,
        inputMode: field.pictures?.data?.startsWith("num{") ? "numeric" : "text",
      };
    case "numericEdit":
      return { kind: "text", maxLength: field.maxChars, inputMode: "decimal" };
    case "dateTimeEdit":
      return { kind: "date" };
    case "choiceList":
      return field.options?.length
        ? { kind: "select", options: field.options }
        : { kind: "unavailable", reason: "The list of choices could not be read from the form." };
    case "exclGroup":
      return field.options?.length
        ? { kind: "radio", options: field.options }
        : { kind: "unavailable", reason: "The choices could not be read from the form." };
    case "checkButton":
      return field.options?.length === 2
        ? { kind: "check", on: field.options[0].value, off: field.options[1].value }
        : { kind: "unavailable", reason: "The on and off values of this checkbox could not be read from the form." };
    default:
      return { kind: "unavailable", reason: `This kind of field (${field.uiType}) is not supported.` };
  }
}
