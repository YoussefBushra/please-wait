// Words the shared UI needs that depend on the form and its technology. Apps supply them.
export interface Labels {
  /** e.g. "PDF" */
  fileNoun: string;
  /** Shown after a successful download: what to do with the file next. */
  nextStep: string;
  /** The applicant ticks this before download. */
  acknowledgement: string;
  /** One line under the download button. */
  aboutFile: string;
  /** Footer disclaimer. */
  footer: string;
}

let current: Labels = {
  fileNoun: "file",
  nextStep: "Open it in the original software to check it.",
  acknowledgement: "I understand some checks were not run, and I am responsible for my answers.",
  aboutFile: "The file is the original form with your answers written in.",
  footer: "Independent open-source project. Not legal advice. You are responsible for your answers.",
};

export function setLabels(l: Labels): void {
  current = l;
}

export function labels(): Labels {
  return current;
}
