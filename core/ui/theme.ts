// Look of the shared UI. "kiroween" (default) and "plain". The choice lives in memory only:
// nothing is stored on the device (privacy steering for apps/).
export type Theme = "kiroween" | "plain";

let current: Theme = "kiroween";

export function initTheme(theme: Theme = current): void {
  setTheme(theme);
}

export function setTheme(theme: Theme): void {
  current = theme;
  if (typeof document !== "undefined") document.documentElement.dataset.theme = theme;
}

export function theme(): Theme {
  return current;
}
