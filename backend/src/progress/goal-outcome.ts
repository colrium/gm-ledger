import { phaseOfPly, type GamePhase } from './phases';
import { destinationSquare, isLossOnTime } from './patterns.service';
import { userColor } from './user-color';

/**
 * A goal's weakness measured before and after it was adopted. Every number is
 * a summary of stored analysis rows, so the read costs no engine work and can
 * be reproduced from the same database later.
 */

export interface OutcomeMove {
	ply: number;
	centipawnLoss: number;
	classification: string;
	fenBefore: string;
	san: string;
	clockMs?: number | null;
}

export interface OutcomeGame {
	id: string;
	playedAt: Date | null;
	result: string | null;
	endReason: string | null;
	openingName: string | null;
	whiteUsername?: string | null;
	blackUsername?: string | null;
	analysis: {
		accuracyWhite: number | null;
		accuracyBlack: number | null;
		moves: OutcomeMove[];
	} | null;
}

export type GoalMetricKind =
	| 'accuracy'
	| 'blunder-square'
	| 'phase'
	| 'opening'
	| 'time-trouble';

export interface GoalMetric {
	kind: GoalMetricKind;
	/** Square, phase, opening name, or null for whole-profile metrics. */
	key?: string;
}

export interface GoalOutcomeWindow {
	/** Analyzed games that contributed to the window. */
	games: number;
	value: number | null;
}

export interface GoalOutcome {
	goalId: string;
	target: string | null;
	metric: GoalMetricKind | null;
	label: string;
	unit: 'percent' | 'centipawns' | 'per-game' | null;
	/** A clock reading is stronger evidence than the termination reason. */
	basis: 'clock' | 'result' | null;
	before: GoalOutcomeWindow;
	after: GoalOutcomeWindow;
	delta: number | null;
	/** True only when both windows have a value and it moved the right way. */
	improved: boolean | null;
}

const LOW_CLOCK_MS = 30_000;

/** Map a suggestion id (`square:f7`, `time-trouble`) to the metric it names. */
export function goalMetric(target: string | null | undefined): GoalMetric | null {
	if (!target) return null;
	if (target === 'time-trouble') return { kind: 'time-trouble' };
	const colon = target.indexOf(':');
	if (colon < 0) return null;
	const kind = target.slice(0, colon);
	const key = target.slice(colon + 1);
	if (!key) return null;
	if (kind === 'square') return { kind: 'blunder-square', key };
	if (kind === 'phase') return { kind: 'phase', key };
	if (kind === 'opening') return { kind: 'opening', key };
	if (kind === 'accuracy') return { kind: 'accuracy', key };
	return null;
}

function round(value: number, digits = 1): number {
	const factor = 10 ** digits;
	return Math.round(value * factor) / factor;
}

function mean(values: number[]): number | null {
	if (values.length === 0) return null;
	return round(values.reduce((a, b) => a + b, 0) / values.length);
}

/** The player's own moves, or all moves when the account cannot be matched. */
function playerMoves(game: OutcomeGame, usernames: Set<string>): OutcomeMove[] {
	const moves = game.analysis?.moves ?? [];
	const color = userColor(game, usernames);
	if (!color) return moves;
	return moves.filter((move) => (move.ply % 2 === 0) === (color === 'w'));
}

function accuracyOf(game: OutcomeGame, usernames: Set<string>): number | null {
	if (!game.analysis) return null;
	const color = userColor(game, usernames);
	return color === 'b'
		? game.analysis.accuracyBlack
		: game.analysis.accuracyWhite;
}

function clockAvailable(games: OutcomeGame[], usernames: Set<string>): boolean {
	return games.some((game) =>
		playerMoves(game, usernames).some(
			(move) => move.clockMs !== null && move.clockMs !== undefined,
		),
	);
}

function windowValue(
	metric: GoalMetric,
	games: OutcomeGame[],
	usernames: Set<string>,
	useClock: boolean,
): GoalOutcomeWindow {
	const analyzed = games.filter((game) => game.analysis);
	const window: GoalOutcomeWindow = { games: analyzed.length, value: null };

	switch (metric.kind) {
		case 'accuracy': {
			const accuracies = analyzed
				.map((game) => accuracyOf(game, usernames))
				.filter((value): value is number => typeof value === 'number');
			window.value = mean(accuracies);
			return window;
		}
		case 'blunder-square': {
			if (analyzed.length === 0) return window;
			let count = 0;
			for (const game of analyzed) {
				for (const move of playerMoves(game, usernames)) {
					if (
						move.classification === 'BLUNDER' &&
						destinationSquare(move.fenBefore, move.san) === metric.key
					) {
						count++;
					}
				}
			}
			window.value = round(count / analyzed.length, 2);
			return window;
		}
		case 'phase': {
			let loss = 0;
			let moves = 0;
			for (const game of analyzed) {
				for (const move of playerMoves(game, usernames)) {
					if (phaseOfPly(move.ply) !== (metric.key as GamePhase)) continue;
					loss += move.centipawnLoss;
					moves++;
				}
			}
			window.value = moves > 0 ? round(loss / moves) : null;
			return window;
		}
		case 'opening': {
			const relevant = analyzed.filter(
				(game) => (game.openingName ?? 'Unknown opening') === metric.key,
			);
			window.games = relevant.length;
			const wins = relevant.filter((game) => game.result === 'WIN').length;
			const losses = relevant.filter((game) => game.result === 'LOSS').length;
			const decisive = wins + losses;
			window.value =
				decisive > 0 ? round((wins / decisive) * 100) : null;
			return window;
		}
		case 'time-trouble': {
			if (useClock) {
				let clocked = 0;
				let low = 0;
				for (const game of analyzed) {
					for (const move of playerMoves(game, usernames)) {
						if (move.clockMs === null || move.clockMs === undefined) {
							continue;
						}
						clocked++;
						if (move.clockMs <= LOW_CLOCK_MS) low++;
					}
				}
				window.value = clocked > 0 ? round((low / clocked) * 100) : null;
				return window;
			}
			const decisiveLosses = games.filter(
				(game) => game.result === 'LOSS',
			).length;
			const lossesOnTime = games.filter(isLossOnTime).length;
			window.value =
				games.length > 0
					? round(
							(lossesOnTime / Math.max(1, decisiveLosses)) * 100,
						)
					: null;
			return window;
		}
	}
}

function labelFor(metric: GoalMetric, useClock: boolean): string {
	switch (metric.kind) {
		case 'accuracy':
			return 'Average accuracy';
		case 'blunder-square':
			return `Blunders on ${metric.key} per game`;
		case 'phase':
			return `${metric.key} centipawn loss`;
		case 'opening':
			return `Win rate in ${metric.key}`;
		case 'time-trouble':
			return useClock ? 'Moves under 30 seconds' : 'Losses on time';
	}
}

function unitFor(metric: GoalMetric): GoalOutcome['unit'] {
	if (metric.kind === 'blunder-square') return 'per-game';
	if (metric.kind === 'phase') return 'centipawns';
	if (metric.kind === 'accuracy' || metric.kind === 'opening') return 'percent';
	if (metric.kind === 'time-trouble') return 'percent';
	return null;
}

/**
 * Compare the same weakness in the games before adoption and the games after
 * it. A window without enough evidence stays null instead of becoming a zero
 * that looks like improvement.
 */
export function buildGoalOutcome(
	goal: { id: string; target: string | null },
	beforeGames: OutcomeGame[],
	afterGames: OutcomeGame[],
	usernames: Set<string>,
): GoalOutcome {
	const metric = goalMetric(goal.target);
	const useClock =
		metric?.kind === 'time-trouble' &&
		(clockAvailable(beforeGames, usernames) ||
			clockAvailable(afterGames, usernames));

	if (!metric) {
		return {
			goalId: goal.id,
			target: goal.target,
			metric: null,
			label: 'No tracked metric',
			unit: null,
			basis: null,
			before: { games: 0, value: null },
			after: { games: 0, value: null },
			delta: null,
			improved: null,
		};
	}

	const before = windowValue(metric, beforeGames, usernames, useClock);
	const after = windowValue(metric, afterGames, usernames, useClock);
	const delta =
		before.value !== null && after.value !== null
			? round(after.value - before.value, 2)
			: null;
	const lowerIsBetter =
		metric.kind === 'blunder-square' ||
		metric.kind === 'phase' ||
		metric.kind === 'time-trouble';
	const improved =
		delta === null ? null : lowerIsBetter ? delta < 0 : delta > 0;

	return {
		goalId: goal.id,
		target: goal.target,
		metric: metric.kind,
		label: labelFor(metric, useClock),
		unit: unitFor(metric),
		basis:
			metric.kind === 'time-trouble'
				? useClock
					? 'clock'
					: 'result'
				: null,
		before,
		after,
		delta,
		improved,
	};
}
