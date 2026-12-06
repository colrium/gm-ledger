/** Linked account usernames, lower-cased for case-insensitive matching. */
export function toUsernameSet(
  accounts: Array<{ username: string }>,
): Set<string> {
  return new Set(accounts.map((account) => account.username.toLowerCase()));
}

/**
 * Case-insensitive membership. The direct lookup hits for the normal path
 * (`toUsernameSet` lower-cases), so a dashboard pass pays no allocation per
 * row; a caller that supplies mixed case still matches via the scan.
 */
function hasUsername(usernames: Set<string>, username: string): boolean {
  const lower = username.toLowerCase();
  if (usernames.has(lower)) return true;
  for (const entry of usernames) {
    if (entry.toLowerCase() === lower) return true;
  }
  return false;
}

/**
 * 'w' | 'b' if the user can be matched to a side, else null. Platform PGNs and
 * API payloads do not agree on case, so both sides are lower-cased.
 */
export function userColor(
  game: { whiteUsername?: string | null; blackUsername?: string | null },
  usernames: Set<string>,
): 'w' | 'b' | null {
  if (game.whiteUsername && hasUsername(usernames, game.whiteUsername)) {
    return 'w';
  }
  if (game.blackUsername && hasUsername(usernames, game.blackUsername)) {
    return 'b';
  }
  return null;
}
