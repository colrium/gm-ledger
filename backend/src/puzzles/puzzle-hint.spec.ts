import { hintFor, MAX_HINT_LEVEL } from './puzzle-hint';
import { replaySolution } from './puzzle-solution';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LINE = 'e2e4 e7e5 g1f3 g8f6';

describe('hintFor', () => {
  it('names the tactical theme for a quiet first move', () => {
    const solution = replaySolution(START, LINE);

    const hint = hintFor(solution, 1, 1, ['pin', 'endgame']);

    expect(hint.level).toBe(1);
    expect(hint.text).toBe('The tactical idea is a pin.');
    expect(hint.square).toBeNull();
  });

  it('falls back to a quiet-improvement idea when no theme applies', () => {
    const solution = replaySolution(START, LINE);

    expect(hintFor(solution, 1, 1, []).text).toBe(
      'The idea is a quiet move that improves your position.',
    );
  });

  it('calls out a capture from chess.js move facts', () => {
    // 1. e4 d5 2. exd5: the player (White) captures on step 2.
    const solution = replaySolution(START, 'e2e4 d7d5 e4d5');

    expect(hintFor(solution, 2, 1, []).text).toContain('capture');
  });

  it('calls out checkmate from the resulting position', () => {
    // Scholar-style finish: 1. f3 e5 2. g4 Qh4#.
    const solution = replaySolution(START, 'f2f3 e7e5 g2g4 d8h4');

    expect(hintFor(solution, 3, 1, []).text).toContain('checkmate');
  });

  it('calls out castling from the move flags', () => {
    const solution = replaySolution(
      START,
      'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1',
    );

    expect(hintFor(solution, 6, 1, []).text).toContain('Castling');
  });

  it('calls out a promotion from the move flags', () => {
    const solution = replaySolution('8/P7/8/8/8/8/7k/K7 b - - 0 1', 'h2h1 a7a8q');

    expect(hintFor(solution, 1, 1, []).text).toContain('promotes');
  });

  it('reveals the source square at level 2 only', () => {
    const solution = replaySolution(START, LINE);
    const hint = hintFor(solution, 1, 2, []);

    expect(hint).toEqual({
      level: 2,
      text: 'The piece to move is on e7.',
      square: 'e7',
    });
  });

  it('reveals the destination square at level 3 only', () => {
    const solution = replaySolution(START, LINE);
    const hint = hintFor(solution, 1, 3, []);

    expect(hint).toEqual({
      level: 3,
      text: 'Play the move that lands on e5.',
      square: 'e5',
    });
  });

  it('has exactly three levels', () => {
    expect(MAX_HINT_LEVEL).toBe(3);
    const solution = replaySolution(START, LINE);
    expect(() => hintFor(solution, 1, 0, [])).toThrow();
    expect(() => hintFor(solution, 1, 4, [])).toThrow();
  });

  it('uses the current step, never a later one', () => {
    const solution = replaySolution(START, 'e2e4 d7d5 e4d5');

    expect(hintFor(solution, 1, 2, []).square).toBe('d7');
    expect(hintFor(solution, 2, 2, []).square).toBe('e4');
  });
});
