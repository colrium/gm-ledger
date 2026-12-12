/**
 * SYNTHETIC SAMPLE DATA: not a real record.
 *
 * These figures exist so the progress surface can be judged at full fidelity
 * before a player has connected an account. They are invented, they describe
 * nobody, and every surface that renders them must show the SampleNotice.
 * Replace with real snapshots as soon as the backend returns any.
 */

export interface SamplePoint {
	x: string;
	y: number;
}

export interface SamplePattern {
	id: string;
	title: string;
	detail: string;
	severity: "high" | "medium" | "low";
}

/** 12 weekly snapshots, a plausible learning curve for a 1400-rated player. */
export const SAMPLE_RATING: SamplePoint[] = [
	{ x: "2026-07-07", y: 1372 },
	{ x: "2026-07-14", y: 1388 },
	{ x: "2026-07-21", y: 1379 },
	{ x: "2026-07-28", y: 1405 },
	{ x: "2026-08-04", y: 1417 },
	{ x: "2026-08-11", y: 1409 },
	{ x: "2026-08-18", y: 1442 },
	{ x: "2026-08-25", y: 1451 },
	{ x: "2026-09-01", y: 1438 },
	{ x: "2026-09-08", y: 1470 },
	{ x: "2026-09-15", y: 1483 },
	{ x: "2026-09-22", y: 1496 },
];

export const SAMPLE_ACCURACY: SamplePoint[] = [
	{ x: "2026-07-07", y: 71.2 },
	{ x: "2026-07-14", y: 72.8 },
	{ x: "2026-07-21", y: 71.9 },
	{ x: "2026-07-28", y: 74.6 },
	{ x: "2026-08-04", y: 75.1 },
	{ x: "2026-08-11", y: 74.4 },
	{ x: "2026-08-18", y: 77.2 },
	{ x: "2026-08-25", y: 78.0 },
	{ x: "2026-09-01", y: 77.6 },
	{ x: "2026-09-08", y: 80.3 },
	{ x: "2026-09-15", y: 81.1 },
	{ x: "2026-09-22", y: 82.4 },
];

export const SAMPLE_SUMMARY = {
	gamesPlayed: 63,
	averageAccuracy: 82.4,
	// Percent (0–100), the same unit the progress API returns.
	winRate: 54,
};

export const SAMPLE_PATTERNS: SamplePattern[] = [
	{
		id: "sample-queenside-castle",
		title: "You castle long, then walk into the middlegame unprepared",
		detail: "Eight of the last twenty losses came after queenside castling. The engine's first three preferred moves all held the centre instead.",
		severity: "high",
	},
	{
		id: "sample-time-trouble",
		title: "Time trouble decides more games than tactics do",
		detail: "In four of the last twelve losses you were under a minute with pieces still on the board. Move bookkeeping, not calculation, ended those games.",
		severity: "medium",
	},
	{
		id: "sample-knight-endings",
		title: "Knight endings are your strongest phase",
		detail: "With only knights and pawns left you convert 71% of the positions the engine calls winning. This is working: keep reviewing them.",
		severity: "low",
	},
];

/** Goals the patterns above become. Same honesty rule as every other sample. */
export interface SampleGoal {
	id: string;
	title: string;
	detail: string;
}

export const SAMPLE_GOALS: SampleGoal[] = [
	{
		id: "sample-goal-castle-timely",
		title: "Castle inside the first ten moves, every game",
		detail: "Eleven of your last twenty games were still in the centre at move twelve.",
	},
	{
		id: "sample-goal-tactics",
		title: "Five minutes on captures before you move",
		detail: "The misses that cost you most were hanging pieces, not quiet squares.",
	},
	{
		id: "sample-goal-endgame",
		title: "Convert the knight endings you already win",
		detail: "This one is working. Keep it and stop spending study time on it.",
	},
];

/* ============================================================================
   THE STUDY GAME
   The workspace needs a game on the board to demonstrate anything: the eval
   rail, the graph, the severity marks and the engine's arrow all read from
   stored evaluations. This is a real game: Anderssen–Kieseritzky, London
   1851, the Immortal Game: stopped after 16.Nc3.

   It stops there deliberately. The rest of that game is 17.Nd5, the sacrifice
   every chess book calls brilliant, and any shallow evaluation will score it
   as the worst move on the board. Showing that here would put a false verdict
   on a famous move, which is the one thing this product must never do. What
   comes before it contains a real error: 11...cxb5, grabbing a pawn with the
   c-pawn instead of taking on e4: and that is what the sample demonstrates.

   The evaluations below are ILLUSTRATIVE, not engine output. They exist so the
   instrument can be judged with a plausible curve; every surface that shows
   them must say so.
   ============================================================================ */

export const SAMPLE_GAME_PGN =
	"1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 " +
	"8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 " +
	"Ng8 15. Bxf4 Qf6 16. Nc3";

/**
 * Illustrative evaluations, white-centric pawns, indexed by ply
 * (0 = starting position, 1 = after 1.e4). Exactly one move in this stretch
 * loses meaningfully: 11...cxb5 at ply 22: so the graph has one marker, and
 * the marker is on a real error.
 */
export const SAMPLE_EVAL_PAWNS: number[] = [
	0.2, 0.28, 0.24, 0.42, 0.38, 0.46, 0.62, 0.58, 0.66, 0.85, 0.8, 0.92, 1.05,
	1.0, 1.12, 1.28, 1.4, 1.36, 1.62, 1.58, 1.7, 1.66, 2.81, 2.95, 2.88, 3.05,
	3.0, 3.12, 3.02, 3.18, 3.3, 3.42,
];

/**
 * The move the engine would have played at the position after `ply`, in SAN.
 * Keyed by the ply the arrow is drawn from: at ply 21 the suggestion appears
 * against 11...cxb5, at ply 22: the ply the workspace opens on: it is White's
 * continuation after the error, and at ply 30 against 16.Nc3. chess.js resolves
 * each of these to a real legal move; an entry that no longer resolves is
 * skipped rather than drawn.
 *
 * Every ply the workspace can open on needs an entry: an arrow only exists
 * where there is a suggestion, and the demo position had none, so the board
 * that greets a visitor showed no arrow at all.
 */
export const SAMPLE_BEST_MOVE_SAN: Record<number, string> = {
	21: "Nxe4",
	22: "Nc3",
	30: "Nd6+",
};

/**
 * Illustrative engine notes for the study game. Like the evaluations, these
 * are sample figures, not a stored engine run; they show the shape of the
 * review note and its key-moments list.
 */
export const SAMPLE_MOVE_NOTES: Record<
	number,
	{ classification: string; explanation: string }
> = {
	22: {
		classification: "BLUNDER",
					explanation:
				"Blunder. cxb5 loses 115 centipawns. It turns a worse position for Black (−166 centipawns) into a losing one (−281 centipawns). The engine preferred Nxe4.",
	},
};

/** The ply the sample opens on: the move an engine would call an error. */
export const SAMPLE_DEMO_PLY = 22;

export const SAMPLE_GAME_META = {
	title: "Anderssen–Kieseritzky",
	detail: "London 1851 · The Immortal Game",
	white: "Adolf Anderssen",
	black: "Lionel Kieseritzky",
	opening: "King's Gambit Accepted · Bishop's Gambit",
	note: "Real game, stopped after 16.Nc3. The evaluations are illustrative sample figures, not engine output.",
};

/**
 * The archive the library and dashboard show when no account is linked. Same
 * honesty rule: synthetic, labelled, and never presented as someone's record.
 */
export interface SampleGame {
	id: string;
	white: string;
	black: string;
	opening: string;
	timeClass: string;
	result: string;
	endReason: string;
	playedAt: string;
	accuracy: number;
	hasAnalysis: boolean;
	isStudy: boolean;
}

export const SAMPLE_LIBRARY: SampleGame[] = [
	{
		id: "sample-immortal",
		white: "sample_player",
		black: "sample_opponent",
		opening: "King's Gambit Accepted · Bishop's Gambit",
		timeClass: "CLASSICAL",
		result: "1–0",
		endReason: "checkmate",
		playedAt: "2026-09-22T19:40:00.000Z",
		accuracy: 74.2,
		hasAnalysis: true,
		isStudy: true,
	},
	{
		id: "sample-sicilian",
		white: "sample_opponent",
		black: "sample_player",
		opening: "Sicilian Defence · Najdorf",
		timeClass: "BLITZ",
		result: "0–1",
		endReason: "resignation",
		playedAt: "2026-09-21T21:05:00.000Z",
		accuracy: 68.9,
		hasAnalysis: true,
		isStudy: false,
	},
	{
		id: "sample-qgd",
		white: "sample_player",
		black: "sample_opponent",
		opening: "Queen's Gambit Declined · Exchange",
		timeClass: "RAPID",
		result: "½–½",
		endReason: "agreed",
		playedAt: "2026-09-20T18:12:00.000Z",
		accuracy: 81.5,
		hasAnalysis: true,
		isStudy: false,
	},
	{
		id: "sample-caro",
		white: "sample_opponent",
		black: "sample_player",
		opening: "Caro-Kann · Classical",
		timeClass: "RAPID",
		result: "1–0",
		endReason: "timeout",
		playedAt: "2026-09-19T20:30:00.000Z",
		accuracy: 77.8,
		hasAnalysis: true,
		isStudy: false,
	},
	{
		id: "sample-english",
		white: "sample_player",
		black: "sample_opponent",
		opening: "English Opening · Four Knights",
		timeClass: "BULLET",
		result: "1–0",
		endReason: "checkmate",
		playedAt: "2026-09-18T22:48:00.000Z",
		accuracy: 70.1,
		hasAnalysis: false,
		isStudy: false,
	},
	{
		id: "sample-french",
		white: "sample_opponent",
		black: "sample_player",
		opening: "French Defence · Winawer",
		timeClass: "BLITZ",
		result: "1–0",
		endReason: "resignation",
		playedAt: "2026-09-17T19:02:00.000Z",
		accuracy: 65.4,
		hasAnalysis: false,
		isStudy: false,
	},
];
