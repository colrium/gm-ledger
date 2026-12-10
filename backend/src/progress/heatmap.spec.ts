import { buildHeatmap, destinationSquare } from './heatmap';

describe('heatmap', () => {
  it('reads the destination square of a UCI move', () => {
    expect(destinationSquare('e2e4')).toBe('e4');
    expect(destinationSquare('e7e8q')).toBe('e8');
    expect(destinationSquare('nonsense')).toBeNull();
    expect(destinationSquare(null)).toBeNull();
  });

  it('weights blunders over mistakes over inaccuracies', () => {
    const report = buildHeatmap([
      { square: 'f7', classification: 'BLUNDER', gameId: 'a', ply: 3, san: 'Qxf7#' },
      { square: 'f7', classification: 'INACCURACY', gameId: 'b', ply: 5, san: 'Qf7' },
      { square: 'd5', classification: 'MISTAKE', gameId: 'c', ply: 7, san: 'cxd5' },
      { square: 'e4', classification: 'BEST', gameId: 'd', ply: 1, san: 'e4' },
    ]);
    expect(report.squares.map((row) => row.square)).toEqual(['f7', 'd5']);
    expect(report.squares[0]).toMatchObject({ blunders: 1, inaccuracies: 1, weight: 4 });
    expect(report.worst?.square).toBe('f7');
    expect(report.worst?.sample).toEqual({ gameId: 'a', ply: 3, san: 'Qxf7#' });
  });

  it('keeps the most severe sample on a square', () => {
    const report = buildHeatmap([
      { square: 'c6', classification: 'INACCURACY', gameId: 'a', ply: 2, san: 'Nc6' },
      { square: 'c6', classification: 'BLUNDER', gameId: 'b', ply: 9, san: 'Nd4' },
    ]);
    expect(report.worst?.sample?.gameId).toBe('b');
  });

  it('reports no worst square for a clean window', () => {
    expect(buildHeatmap([]).worst).toBeNull();
  });
});
