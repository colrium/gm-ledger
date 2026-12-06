import {
  playerColorFor,
  selectReviewCandidates,
  type AnalysedMove,
} from './review-cards';
import { positionKey } from '../common/position-key';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function move(overrides: Partial<AnalysedMove> = {}): AnalysedMove {
  return {
    id: 'ma_1',
    ply: 0,
    san: 'Nf3',
    bestMove: 'g1f3',
    pv: 'g1f3 g8f6',
    fenBefore: START,
    evalBefore: 0.3,
    centipawnLoss: 120,
    classification: 'MISTAKE',
    ...overrides,
  };
}

describe('playerColorFor', () => {
  it('matches the linked account name case-insensitively', () => {
    expect(
      playerColorFor(
        { whiteUsername: 'Anna', blackUsername: 'bob' },
        'anna',
      ),
    ).toBe('w');
  });

  it('returns null when the account is not a player in the game', () => {
    expect(
      playerColorFor({ whiteUsername: 'bob', blackUsername: 'carl' }, 'anna'),
    ).toBeNull();
  });
});

describe('selectReviewCandidates', () => {
  it('keeps the player’s own costly mistake in a roughly equal position', () => {
    const cards = selectReviewCandidates([move()], 'w');
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      moveAnalysisId: 'ma_1',
      bestMove: 'g1f3',
      fenBefore: START,
    });
  });

  it('ignores moves played by the opponent', () => {
    expect(selectReviewCandidates([move({ ply: 1 })], 'w')).toHaveLength(0);
  });

  it('ignores a position that was already decided for the mover', () => {
    const cards = selectReviewCandidates(
      [move({ evalBefore: 6.2, centipawnLoss: 300 })],
      'w',
    );
    expect(cards).toHaveLength(0);
  });

  it('measures "decided" from the mover’s side, not White’s', () => {
    // -6 for White is a decided loss: both moves lose, so it is not a lesson.
    expect(
      selectReviewCandidates([move({ evalBefore: -6 })], 'w'),
    ).toHaveLength(0);
    // The same -6 is a won position for Black, so Black's mistake is skipped.
    expect(
      selectReviewCandidates([move({ ply: 1, evalBefore: -6 })], 'b'),
    ).toHaveLength(0);
    // Behind but still playable: this is exactly the position to review.
    expect(
      selectReviewCandidates([move({ evalBefore: -3.5 })], 'w'),
    ).toHaveLength(1);
  });

  it('needs at least a 100 centipawn gap', () => {
    expect(
      selectReviewCandidates([move({ centipawnLoss: 80 })], 'w'),
    ).toHaveLength(0);
  });

  it('needs a stored best move', () => {
    expect(selectReviewCandidates([move({ bestMove: null })], 'w')).toHaveLength(
      0,
    );
  });

  it('ignores inaccuracies', () => {
    expect(
      selectReviewCandidates([move({ classification: 'INACCURACY' })], 'w'),
    ).toHaveLength(0);
  });

  it('dedupes a repeated position, including move-counter differences', () => {
    const samePosition = START.replace(' 0 1', ' 4 3');
    const cards = selectReviewCandidates(
      [
        move(),
        move({ id: 'ma_2', ply: 2, fenBefore: samePosition }),
      ],
      'w',
      // A card already stored for this position is skipped too.
      [],
    );
    expect(cards).toHaveLength(1);
    expect(cards[0].moveAnalysisId).toBe('ma_1');
  });

  it('skips positions already queued in the database', () => {
    const cards = selectReviewCandidates(
      [move()],
      'w',
      [positionKey(START)],
    );
    expect(cards).toHaveLength(0);
  });
});
