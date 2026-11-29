import { checkAttempt, replaySolution, solutionSan } from './puzzle-solution';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** 1.e4 is the opponent's setup; the player (Black) moves at odd indices. */
const LINE = 'e2e4 e7e5 g1f3 g8f6';

describe('puzzle solutions', () => {
  it('replays the line and starts the player after the setup move', () => {
    const solution = replaySolution(START, LINE);

    expect(solution.playerColor).toBe('b');
    expect(solution.startFen).toContain(' b ');
    expect(solution.steps.map((s) => s.san)).toEqual(['e4', 'e5', 'Nf3', 'Nf6']);
    expect(solutionSan(solution).map((s) => s.san)).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nf6',
    ]);
  });

  it('accepts a correct move and returns the opponent reply', () => {
    const solution = replaySolution(START, LINE);
    const check = checkAttempt(solution, solution.startFen, 'e7e5');

    expect(check.correct).toBe(true);
    expect(check.solved).toBe(false);
    expect(check.reply).toEqual({
      uci: 'g1f3',
      san: 'Nf3',
      fen: solution.steps[2]!.fen,
    });
  });

  it('marks the last player move as solved', () => {
    const solution = replaySolution(START, LINE);
    const afterReply = solution.steps[2]!.fen;
    const check = checkAttempt(solution, afterReply, 'g8f6');

    expect(check.correct).toBe(true);
    expect(check.solved).toBe(true);
    expect(check.reply).toBeNull();
  });

  it('rejects a legal-but-wrong move without advancing', () => {
    const solution = replaySolution(START, LINE);
    const check = checkAttempt(solution, solution.startFen, 'e7e6');

    expect(check.correct).toBe(false);
    expect(check.solved).toBe(false);
    expect(check.reply).toBeNull();
  });

  it('solves a one-move puzzle', () => {
    const solution = replaySolution(START, 'e2e4 e7e5');
    const check = checkAttempt(solution, solution.startFen, 'e7e5');

    expect(check.solved).toBe(true);
  });

  it('refuses a position that is not a player move in the line', () => {
    const solution = replaySolution(START, LINE);
    expect(() => checkAttempt(solution, START, 'e2e4')).toThrow(
      /not a puzzle move/,
    );
  });

  it('refuses a line with no solution move', () => {
    expect(() => replaySolution(START, 'e2e4')).toThrow(/setup move/);
  });
});
