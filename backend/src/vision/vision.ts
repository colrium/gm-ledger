/**
 * Vision lab v2 rules (backend Milestone 45). Pure form: the service only
 * loads rows, validates with these helpers, stores, and scores blindfold
 * placements. Level decisions live here alone, so a level can never be
 * self-declared by a client.
 *
 * All FEN and board facts come from chess.js. Piece counts are read from
 * `Chess.board()`, never parsed from the FEN string by hand.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Chess, type PieceSymbol } from 'chess.js';

export const VISION_DRILLS = [
  'COORDINATES',
  'KNIGHT_PATH',
  'SQUARE_COLOR',
  'DIAGONALS',
  'ATTACK_MAP',
  'BLINDFOLD',
] as const;
export type VisionDrillName = (typeof VISION_DRILLS)[number];

export const VISION_MODES = ['TIMED', 'UNTIMED', 'ENDLESS'] as const;
export type VisionModeName = (typeof VISION_MODES)[number];

/** Non-king pieces a blindfold position holds at each level, kings added. */
export const BLINDFOLD_PIECES_BY_LEVEL: Record<number, number> = {
  1: 4,
  2: 6,
  3: 8,
  4: 12,
  5: 16,
};

/** How long a blindfold position stays visible, by level. */
export const BLINDFOLD_SHOW_MS_BY_LEVEL: Record<number, number> = {
  1: 15_000,
  2: 12_000,
  3: 9_000,
  4: 7_000,
  5: 5_000,
};

/** Blindfold tokens stay usable for one sitting, not for a day. */
export const BLINDFOLD_TOKEN_TTL_MS = 15 * 60_000;

/** Minimum total attempts across the last three runs to pass a level. */
export const MIN_TOTAL_ATTEMPTS: Record<VisionDrillName, number> = {
  COORDINATES: 30,
  KNIGHT_PATH: 6,
  SQUARE_COLOR: 30,
  DIAGONALS: 15,
  ATTACK_MAP: 6,
  BLINDFOLD: 3,
};

/** Most attempts one posted run may claim, per drill. */
export const MAX_ATTEMPTS: Record<VisionDrillName, number> = {
  COORDINATES: 300,
  KNIGHT_PATH: 50,
  SQUARE_COLOR: 300,
  DIAGONALS: 200,
  ATTACK_MAP: 200,
  BLINDFOLD: 32,
};

/** Longest plausible run duration per drill, in milliseconds. */
export const MAX_DURATION_MS: Record<VisionDrillName, number> = {
  COORDINATES: 600_000,
  KNIGHT_PATH: 1_800_000,
  SQUARE_COLOR: 600_000,
  DIAGONALS: 1_200_000,
  ATTACK_MAP: 1_200_000,
  BLINDFOLD: 900_000,
};

/**
 * Fastest correct answers per second a human can produce per drill. Above
 * this the run is rejected as impossible rather than stored.
 */
export const MAX_CORRECT_PER_SECOND: Record<VisionDrillName, number> = {
  COORDINATES: 4,
  KNIGHT_PATH: 1,
  SQUARE_COLOR: 4,
  DIAGONALS: 2,
  ATTACK_MAP: 6,
  BLINDFOLD: 2,
};

export const PASS_ACCURACY_PERCENT = 90;
export const DEMOTE_ACCURACY_PERCENT = 60;
export const RUNS_NEEDED = 3;
export const MAX_LEVEL = 5;

/** Accuracy as a percent with one decimal, null when nothing was attempted. */
export function accuracyPercent(correct: number, attempts: number): number | null {
  if (attempts <= 0) return null;
  return Math.round((correct / attempts) * 1000) / 10;
}

export interface VisionResultInput {
  drill: VisionDrillName;
  level: number;
  mode: VisionModeName;
  attempts: number;
  correct: number;
  score?: number;
  durationMs: number;
}

/**
 * Validate one client reported run. Returns an error sentence, or null when
 * the run is plausible. Bounds are per drill so a knight path run (a handful
 * of paths) and a coordinates run (dozens of taps) are judged differently.
 */
export function visionResultError(input: VisionResultInput): string | null {
  if (!(VISION_DRILLS as readonly string[]).includes(input.drill)) {
    return 'drill is not a known vision drill';
  }
  if (!(VISION_MODES as readonly string[]).includes(input.mode)) {
    return 'mode must be TIMED, UNTIMED or ENDLESS';
  }
  if (!Number.isInteger(input.level) || input.level < 1 || input.level > MAX_LEVEL) {
    return 'level must be an integer from 1 to 5';
  }
  if (!Number.isInteger(input.attempts) || input.attempts < 1) {
    return 'attempts must be a positive integer';
  }
  if (input.attempts > MAX_ATTEMPTS[input.drill]) {
    return `attempts is above the ${input.drill} limit of ${MAX_ATTEMPTS[input.drill]}`;
  }
  if (!Number.isInteger(input.correct) || input.correct < 0) {
    return 'correct must be a non-negative integer';
  }
  if (input.correct > input.attempts) {
    return 'correct cannot be more than attempts';
  }
  if (input.score !== undefined && (!Number.isInteger(input.score) || input.score < 0)) {
    return 'score must be a non-negative integer';
  }
  if (!Number.isInteger(input.durationMs) || input.durationMs < 0) {
    return 'durationMs must be a non-negative integer';
  }
  if (input.durationMs > MAX_DURATION_MS[input.drill]) {
    return `durationMs is above the ${input.drill} limit`;
  }
  if (input.correct > 0) {
    if (input.durationMs <= 0) {
      return 'a run with correct answers needs a duration';
    }
    const perSecond = input.correct / (input.durationMs / 1000);
    if (perSecond > MAX_CORRECT_PER_SECOND[input.drill]) {
      return 'that many correct answers in that time is not humanly possible';
    }
  }
  return null;
}

export interface VisionLevelRow {
  level: number;
  attempts: number;
  correct: number;
}

export interface VisionLevelState {
  drill: VisionDrillName;
  /** The level the server recommends now. */
  level: number;
  recommendedLevel: number;
  /** The level a pass promotes to, null at the top. */
  nextLevel: number | null;
  passAccuracyPercent: number;
  demoteAccuracyPercent: number;
  runsNeeded: number;
  minTotalAttempts: number;
  /** Honest rule sentence the UI can show verbatim. */
  rule: string;
}

export function levelRuleText(drill: VisionDrillName, level: number): string {
  const min = MIN_TOTAL_ATTEMPTS[drill];
  if (level >= MAX_LEVEL) {
    return `Level ${MAX_LEVEL} is the top level. Three runs under ${DEMOTE_ACCURACY_PERCENT}% move down one level.`;
  }
  return `Pass level ${level} with ${PASS_ACCURACY_PERCENT}% over your last three runs (${min} answers in total) to reach level ${level + 1}. Three runs under ${DEMOTE_ACCURACY_PERCENT}% move down one level.`;
}

/**
 * Decide the recommended level for one drill from its stored runs in
 * chronological order. Only runs played at the current level fill the
 * window: a pass needs the last three of them to average at least 90% with
 * the minimum total answers, and three under 60% demote one step. The
 * window slides until a decision is made, then resets at the new level.
 */
export function decideLevel(
  drill: VisionDrillName,
  rowsAsc: readonly VisionLevelRow[],
): VisionLevelState {
  let level = 1;
  let window: VisionLevelRow[] = [];
  for (const row of rowsAsc) {
    if (row.level !== level) continue;
    window.push(row);
    if (window.length < RUNS_NEEDED) continue;
    const totalAttempts = window.reduce((sum, r) => sum + r.attempts, 0);
    const totalCorrect = window.reduce((sum, r) => sum + r.correct, 0);
    const accuracy = totalAttempts > 0 ? totalCorrect / totalAttempts : 0;
    const enough = totalAttempts >= MIN_TOTAL_ATTEMPTS[drill];
    if (enough && accuracy >= PASS_ACCURACY_PERCENT / 100) {
      if (level < MAX_LEVEL) level++;
      window = [];
    } else if (enough && accuracy < DEMOTE_ACCURACY_PERCENT / 100) {
      if (level > 1) level--;
      window = [];
    } else {
      window = window.slice(1);
    }
  }
  return {
    drill,
    level,
    recommendedLevel: level,
    nextLevel: level < MAX_LEVEL ? level + 1 : null,
    passAccuracyPercent: PASS_ACCURACY_PERCENT,
    demoteAccuracyPercent: DEMOTE_ACCURACY_PERCENT,
    runsNeeded: RUNS_NEEDED,
    minTotalAttempts: MIN_TOTAL_ATTEMPTS[drill],
    rule: levelRuleText(drill, level),
  };
}

export interface BlindfoldPlacement {
  square: string;
  color: 'w' | 'b';
  type: PieceSymbol;
}

export interface BlindfoldDiff {
  correct: BlindfoldPlacement[];
  missing: BlindfoldPlacement[];
  extra: BlindfoldPlacement[];
  total: number;
}

const SQUARE_RE = /^[a-h][1-8]$/;
const PIECE_TYPES: readonly string[] = ['p', 'n', 'b', 'r', 'q', 'k'];

/** Error sentence for a placement list, or null when it is well formed. */
export function placementsError(placements: readonly BlindfoldPlacement[]): string | null {
  if (!Array.isArray(placements) || placements.length > 64) {
    return 'placements must be a list of at most 64 pieces';
  }
  const seen = new Set<string>();
  for (const placement of placements) {
    if (!placement || !SQUARE_RE.test(placement.square ?? '')) {
      return 'every placement needs a square from a1 to h8';
    }
    if (placement.color !== 'w' && placement.color !== 'b') {
      return 'every placement needs a colour of w or b';
    }
    if (!PIECE_TYPES.includes(placement.type)) {
      return 'every placement needs a piece type of p, n, b, r, q or k';
    }
    if (seen.has(placement.square)) {
      return `square ${placement.square} is used twice`;
    }
    seen.add(placement.square);
  }
  return null;
}

/** Piece map of a FEN, read through chess.js. */
export function piecesOf(fen: string): BlindfoldPlacement[] {
  const chess = new Chess(fen);
  const pieces: BlindfoldPlacement[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) {
        pieces.push({ square: cell.square, color: cell.color, type: cell.type });
      }
    }
  }
  return pieces;
}

/** Non-king pieces standing in a FEN, read through chess.js. */
export function nonKingCount(fen: string): number {
  return piecesOf(fen).filter((piece) => piece.type !== 'k').length;
}

/**
 * Score a blindfold rebuild square by square. A square with the wrong piece
 * counts as both extra (the piece placed) and missing (the piece that
 * belongs there), so the diff names both facts.
 */
export function scoreBlindfold(
  fen: string,
  placements: readonly BlindfoldPlacement[],
): BlindfoldDiff {
  const target = piecesOf(fen);
  const placedBySquare = new Map(placements.map((p) => [p.square, p]));
  const correct: BlindfoldPlacement[] = [];
  const missing: BlindfoldPlacement[] = [];
  const extra: BlindfoldPlacement[] = [];
  for (const piece of target) {
    const placed = placedBySquare.get(piece.square);
    if (placed && placed.color === piece.color && placed.type === piece.type) {
      correct.push(piece);
    } else {
      missing.push(piece);
    }
  }
  const correctSquares = new Set(correct.map((p) => p.square));
  for (const placement of placements) {
    if (!correctSquares.has(placement.square)) extra.push(placement);
  }
  const bySquare = (a: BlindfoldPlacement, b: BlindfoldPlacement) =>
    a.square.localeCompare(b.square);
  correct.sort(bySquare);
  missing.sort(bySquare);
  extra.sort(bySquare);
  return { correct, missing, extra, total: target.length };
}

export interface BlindfoldCandidate {
  fen: string;
  /** Human line for the UI: names the game, or `book`. */
  source: string;
}

/**
 * Pick the candidate whose non-king piece count is closest to the level
 * target. Ties rotate by `offset` (the player's blindfold run count), so
 * repeat requests move through the archive instead of serving one position.
 */
export function pickBlindfoldCandidate(
  candidates: readonly BlindfoldCandidate[],
  targetNonKing: number,
  offset: number,
): BlindfoldCandidate | null {
  if (candidates.length === 0) return null;
  const scored = candidates.map((candidate) => ({
    candidate,
    distance: Math.abs(nonKingCount(candidate.fen) - targetNonKing),
  }));
  const best = Math.min(...scored.map((row) => row.distance));
  const group = scored
    .filter((row) => row.distance === best)
    .map((row) => row.candidate);
  const index = ((offset % group.length) + group.length) % group.length;
  return group[index];
}

/**
 * Trim a book position to the level piece count for the fallback when a
 * player has no analysed games. Kings stay, pawns on the back ranks (which
 * chess.js rejects in a rebuilt position) are skipped, and the result is
 * loaded back through chess.js before it is offered. Returns null when no
 * rotation validates.
 */
export function trimBookPosition(
  fen: string,
  targetNonKing: number,
  offset: number,
): string | null {
  let pieces: BlindfoldPlacement[];
  try {
    pieces = piecesOf(fen);
  } catch {
    return null;
  }
  const kings = pieces.filter((p) => p.type === 'k');
  if (kings.length !== 2) return null;
  const others = pieces.filter(
    (p) =>
      p.type !== 'k' &&
      !(p.type === 'p' && (p.square.endsWith('1') || p.square.endsWith('8'))),
  );
  if (others.length === 0) return null;
  for (let attempt = 0; attempt < others.length; attempt++) {
    const start = (offset + attempt) % others.length;
    const rotated = [...others.slice(start), ...others.slice(0, start)];
    const chosen = rotated.slice(0, Math.min(targetNonKing, rotated.length));
    const bySquare = new Map<string, BlindfoldPlacement>();
    for (const piece of [...kings, ...chosen]) bySquare.set(piece.square, piece);
    const rows: string[] = [];
    for (let rank = 8; rank >= 1; rank--) {
      let row = '';
      let empty = 0;
      for (let file = 0; file < 8; file++) {
        const square = `${'abcdefgh'[file]}${rank}`;
        const piece = bySquare.get(square);
        if (!piece) {
          empty++;
          continue;
        }
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
      }
      if (empty > 0) row += String(empty);
      rows.push(row);
    }
    const candidate = `${rows.join('/')} w - - 0 1`;
    try {
      new Chess(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  return null;
}

export interface BlindfoldTokenPayload {
  fen: string;
  level: number;
  userId: string;
  exp: number;
}

const TOKEN_PREFIX = 'gmlvision';

function signToken(secret: string, payloadB64: string): string {
  return createHmac('sha256', secret).update(`${TOKEN_PREFIX}.${payloadB64}`).digest('hex');
}

/**
 * Issue a blindfold token: HMAC over the FEN, level, user and expiry, using
 * the existing app secret. The payload rides in the token so the attempt can
 * be scored without a server side session row.
 */
export function issueBlindfoldToken(
  secret: string,
  input: { fen: string; level: number; userId: string },
  now = Date.now(),
): string {
  const payload: BlindfoldTokenPayload = {
    fen: input.fen,
    level: input.level,
    userId: input.userId,
    exp: now + BLINDFOLD_TOKEN_TTL_MS,
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${TOKEN_PREFIX}.${b64}.${signToken(secret, b64)}`;
}

/** Verify a blindfold token. Returns the payload, or null on any problem. */
export function verifyBlindfoldToken(
  secret: string,
  token: string,
  now = Date.now(),
): BlindfoldTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return null;
  const [, b64, sig] = parts;
  if (!/^[0-9a-f]{64}$/.test(sig)) return null;
  const expected = Buffer.from(signToken(secret, b64), 'hex');
  let actual: Buffer;
  try {
    actual = Buffer.from(sig, 'hex');
  } catch {
    return null;
  }
  if (actual.length !== expected.length) return null;
  try {
    if (!timingSafeEqual(actual, expected)) return null;
  } catch {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const payload = parsed as Record<string, unknown>;
  if (typeof payload.fen !== 'string' || typeof payload.userId !== 'string') return null;
  if (!Number.isInteger(payload.level) || !Number.isInteger(payload.exp)) return null;
  if ((payload.exp as number) <= now) return null;
  try {
    new Chess(payload.fen);
  } catch {
    return null;
  }
  return {
    fen: payload.fen,
    level: payload.level as number,
    userId: payload.userId,
    exp: payload.exp as number,
  };
}
