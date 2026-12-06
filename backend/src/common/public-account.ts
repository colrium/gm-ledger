/**
 * Response-safe projection of a `PlatformAccount`.
 *
 * `lichessToken` is a user secret that only the sync adapter needs; Prisma
 * returns it on every `include: { account: true }`. Endpoints that echo an
 * account (`GET /api/games/:id`, `GET /api/analysis/:gameId`) must pass it
 * through here so the token never reaches the browser.
 */
export function withoutAccountSecret<
  T extends { lichessToken?: string | null },
>(account: T): Omit<T, 'lichessToken'> {
  const { lichessToken: _omit, ...safe } = account;
  return safe;
}
