/**
 * Strings from the chain (package names, version texts, yank reasons) are shown through safeText(): C0/C1 control
 * characters become "?" and long values are cut. React already escapes HTML; this also keeps titles, meta tags and copied
 * text free of control characters. Same rule as safe() in cli/hypt.mjs.
 */
export function safeText(v: unknown, max = 200): string {
  const s = String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, "?");
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
