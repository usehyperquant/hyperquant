/**
 * Turns an error thrown while reading the chain or fetching a file into one plain sentence for the verify page. Library
 * messages (viem, fetch, JSON-RPC) are never shown raw: a visitor sees what happened and what to do, not "invalid address:
 * empty hex string". Messages this site writes itself (they start with "This site") pass through unchanged.
 */
export function plainError(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  if (/^This site /.test(raw)) return raw.length > 200 ? `${raw.slice(0, 200)}…` : raw;
  const m = raw.toLowerCase();
  if (/address|hex string|abi|decode|selector/.test(m)) return "The registry address this page uses could not be read, so the file was not looked up. Reload the page and try again.";
  if (/rate|429|too many|limit exceeded/.test(m)) return "The Elysium RPC is busy right now and refused the request. Wait a minute and try again.";
  if (/failed to fetch|network|timeout|timed out|aborted|reach|econn|enotfound/.test(m)) return "The Elysium RPC could not be reached from this browser. Check the connection and try again.";
  if (/getlogs|range|block/.test(m)) return "The Elysium RPC did not answer the log query for this range. Try again in a moment.";
  return "The chain could not be read just now, so the file was not looked up. Try again in a moment.";
}
