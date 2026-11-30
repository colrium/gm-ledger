# Collection pagination audit

Every authenticated collection route is bounded. This is the audit behind
backend Milestone 11; the rules below apply to new routes too.

## Contract

- A collection read never returns an unbounded user-owned set.
- Default page size is **20** rows. A caller may pass `take`; the DTO
  validates it and the service clamps it, so a bad client cannot widen the
  query past the documented maximum.
- Cursor pagination is keyset, not offset. The cursor is opaque
  (base64url JSON) and records the last row's sort value + id plus the sort
  key and direction it was issued for. A malformed cursor, an unknown sort
  key, or a cursor replayed with another sort/direction is a `400`.
- Every query is scoped by the token owner, not by a client-supplied user id.
  A detail route checks ownership and answers `403`; a list route constrains
  with `account.userId = req.user.id`.

## Audited routes

| Route | Owner scope | Default | Max | Cursor | Notes |
| ----- | ----------- | ------- | --- | ------ | ----- |
| `GET /api/games` | `account.userId`; optional `accountId` ownership-checked | 20 | 100 | keyset `(playedAt, id)` | One stream across all linked accounts; allowlisted filters and `sort=playedAt&dir=asc\|desc`. |
| `GET /api/goals` | `userId` must equal token owner | 20 | 100 | no | Short list; newest first. |
| `GET /api/platforms` | `userId` must equal token owner | 20 | 50 | no | A user has a handful of links; newest links beyond 50 are not a real product case. |
| `GET /api/progress/timeline` | `userId` must equal token owner | 20 | 365 | no | Chart window; the frontend asks for the 90 days it draws. |
| `GET /api/progress/summary` | `userId` must equal token owner | n/a | 365 days | no | Aggregate, one object. |
| `GET /api/progress/coaching` | `userId` must equal token owner | n/a | n/a | no | Aggregate report, capped by the game window inside the service. |
| `GET /api/analysis/:gameId/moves` | game owner | n/a | n/a | no | Bounded by one game's ply count. |
| `GET /api/puzzles/next` | token owner | 1 | 1 | n/a | Single item, not a collection. |
| `GET /api/puzzles/stats` | token owner | n/a | n/a | no | Aggregate over the latest 2,000 attempts. |
| `GET /api/openings*` | public read-only catalog | 100 / 50 | `limit` max | no | Seeded catalog, not user data. |
| `GET /api/bots` | token required, static catalog | 4 | 4 | n/a | Static catalog. |

## Rules for new routes

1. Use `Default(20)` + `Max` in the DTO and clamp again in the service.
2. Order with a unique tie-breaker (`id`) so a keyset cursor cannot skip or
   repeat a row.
3. Put `account.userId` (or `userId`) into the Prisma `where`; never trust a
   client `userId`/`accountId` without an ownership check.
4. Allowlist sort keys and filter fields; never interpolate them into SQL.
5. Document the shape, default, maximum and cursor semantics in Swagger and
   in this file.
6. If the sort column is nullable, order `NULLS LAST` and include the null
   bucket in the page after a non-null cursor in both directions. Otherwise
   undated/unnamed rows become unreachable or repeat.
