import { buildGoalOutcome, goalMetric, type OutcomeGame } from './goal-outcome';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function move(ply: number, overrides: Record<string, unknown> = {}) {
	return {
		ply,
		centipawnLoss: 10,
		classification: 'GOOD',
		fenBefore: START,
		san: 'e4',
		clockMs: null,
		...overrides,
	};
}

function game(
	overrides: Partial<OutcomeGame> & {
		moves?: ReturnType<typeof move>[];
	} = {},
): OutcomeGame {
	const { moves = [], ...rest } = overrides;
	return {
		id: 'g1',
		playedAt: new Date('2026-01-01T00:00:00Z'),
		result: 'WIN',
		endReason: null,
		openingName: 'Italian Game',
		whiteUsername: 'dev',
		blackUsername: 'rival',
		analysis: {
			accuracyWhite: 80,
			accuracyBlack: 70,
			moves,
		},
		...rest,
	};
}

const USERNAMES = new Set(['dev']);

describe('goalMetric', () => {
	it('maps a stable suggestion id to its metric', () => {
		expect(goalMetric('square:f7')).toEqual({
			kind: 'blunder-square',
			key: 'f7',
		});
		expect(goalMetric('phase:endgame')).toEqual({
			kind: 'phase',
			key: 'endgame',
		});
		expect(goalMetric('opening:Italian Game')).toEqual({
			kind: 'opening',
			key: 'Italian Game',
		});
		expect(goalMetric('time-trouble')).toEqual({ kind: 'time-trouble' });
	});

	it('returns null for an unknown or empty target', () => {
		expect(goalMetric(null)).toBeNull();
		expect(goalMetric('free text')).toBeNull();
		expect(goalMetric('square:')).toBeNull();
	});
});

describe('buildGoalOutcome', () => {
	it('reports no metric for a goal without a tracked target', () => {
		const outcome = buildGoalOutcome(
			{ id: 'goal-1', target: null },
			[game()],
			[game()],
			USERNAMES,
		);

		expect(outcome.metric).toBeNull();
		expect(outcome.delta).toBeNull();
		expect(outcome.improved).toBeNull();
	});

	it('compares average accuracy, higher is better', () => {
		const outcome = buildGoalOutcome(
			{ id: 'goal-1', target: 'accuracy:average' },
			[game({ analysis: { accuracyWhite: 70, accuracyBlack: 60, moves: [] } })],
			[
				game({
					id: 'g2',
					analysis: { accuracyWhite: 85, accuracyBlack: 70, moves: [] },
				}),
			],
			USERNAMES,
		);

		expect(outcome.before.value).toBe(70);
		expect(outcome.after.value).toBe(85);
		expect(outcome.delta).toBe(15);
		expect(outcome.improved).toBe(true);
	});

	it('counts blunders on the named square only for the player and per game', () => {
		const outcome = buildGoalOutcome(
			{ id: 'goal-1', target: 'square:e4' },
			[
				game({
					moves: [
						move(0, { classification: 'BLUNDER' }),
						move(1, { classification: 'BLUNDER', san: 'e5' }),
					],
				}),
				game({ id: 'g2', moves: [move(0)] }),
			],
			[game({ id: 'g3', moves: [move(0), move(2)] })],
			USERNAMES,
		);

		// One white blunder on e4 across two games before, none after.
		expect(outcome.before.value).toBe(0.5);
		expect(outcome.after.value).toBe(0);
		expect(outcome.unit).toBe('per-game');
		expect(outcome.improved).toBe(true);
	});

	it('measures centipawn loss per phase', () => {
		const outcome = buildGoalOutcome(
			{ id: 'goal-1', target: 'phase:endgame' },
			[
				game({
					moves: [
						move(60, { centipawnLoss: 100 }),
						move(62, { centipawnLoss: 200 }),
						move(10, { centipawnLoss: 900 }),
					],
				}),
			],
			[
				game({
					id: 'g2',
					moves: [move(64, { centipawnLoss: 20 }), move(66, { centipawnLoss: 40 })],
				}),
			],
			USERNAMES,
		);

		expect(outcome.before.value).toBe(150);
		expect(outcome.after.value).toBe(30);
		expect(outcome.unit).toBe('centipawns');
		expect(outcome.improved).toBe(true);
	});

	it('reads the win rate of the named opening', () => {
		const outcome = buildGoalOutcome(
			{ id: 'goal-1', target: 'opening:Italian Game' },
			[game({ result: 'LOSS' }), game({ id: 'g2', result: 'WIN' })],
			[game({ id: 'g3', result: 'WIN' }), game({ id: 'g4', result: 'DRAW' })],
			USERNAMES,
		);

		expect(outcome.before.games).toBe(2);
		expect(outcome.before.value).toBe(50);
		expect(outcome.after.value).toBe(100);
		expect(outcome.unit).toBe('percent');
		expect(outcome.improved).toBe(true);
	});

	it('uses clock readings when the PGN carried them', () => {
		const outcome = buildGoalOutcome(
			{ id: 'goal-1', target: 'time-trouble' },
			[
				game({
					moves: [
						move(0, { clockMs: 20_000 }),
						move(2, { clockMs: 120_000 }),
					],
				}),
			],
			[
				game({
					id: 'g2',
					moves: [
						move(0, { clockMs: 90_000 }),
						move(2, { clockMs: 60_000 }),
					],
				}),
			],
			USERNAMES,
		);

		expect(outcome.basis).toBe('clock');
		expect(outcome.before.value).toBe(50);
		expect(outcome.after.value).toBe(0);
		expect(outcome.label).toBe('Moves under 30 seconds');
		expect(outcome.improved).toBe(true);
	});

	it('falls back to the termination reason when no clock was stored', () => {
		const outcome = buildGoalOutcome(
			{ id: 'goal-1', target: 'time-trouble' },
			[
				game({ result: 'LOSS', endReason: 'Time forfeit' }),
				game({ id: 'g2', result: 'LOSS', endReason: 'Resigned' }),
			],
			[game({ id: 'g3', result: 'LOSS', endReason: 'Resigned' })],
			USERNAMES,
		);

		expect(outcome.basis).toBe('result');
		expect(outcome.before.value).toBe(50);
		expect(outcome.after.value).toBe(0);
		expect(outcome.label).toBe('Losses on time');
	});

	it('leaves a window null when it has no evidence', () => {
		const outcome = buildGoalOutcome(
			{ id: 'goal-1', target: 'accuracy:average' },
			[game()],
			[],
			USERNAMES,
		);

		expect(outcome.after.value).toBeNull();
		expect(outcome.delta).toBeNull();
		expect(outcome.improved).toBeNull();
	});
});
