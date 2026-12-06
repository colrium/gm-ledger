import { parsePuzzleRow } from './csv';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('parsePuzzleRow', () => {
  it('parses a real-shaped row', () => {
    const row = parsePuzzleRow(
      `00008,${START},e2e4 e7e5 g1f3 g8f6,1200,80,90,1000,mate mateIn2,https://lichess.org/abc123,Italian_Game`,
    );

    expect(row).toEqual({
      id: '00008',
      fen: START,
      moves: 'e2e4 e7e5 g1f3 g8f6',
      rating: 1200,
      themes: ['mate', 'mateIn2'],
      gameUrl: 'https://lichess.org/abc123',
      openingTags: ['Italian_Game'],
    });
  });

  it('drops rows whose moves chess.js cannot replay', () => {
    expect(
      parsePuzzleRow(`x,${START},e2e4 e2e4,1200,80,90,1000,mate,,`),
    ).toBeNull();
    expect(parsePuzzleRow(`x,not-a-fen,e2e4 e7e5,1200,80,90,1000,mate,,`)).toBeNull();
  });

  it('drops rows with one move, no rating, or too few columns', () => {
    expect(parsePuzzleRow(`x,${START},e2e4,1200`)).toBeNull();
    expect(parsePuzzleRow(`x,${START},e2e4 e7e5,not-a-number`)).toBeNull();
    expect(parsePuzzleRow('x,y')).toBeNull();
  });
});
