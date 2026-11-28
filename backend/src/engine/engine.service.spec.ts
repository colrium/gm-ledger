import { EngineService } from './engine.service';
import { StockfishService } from './stockfish.service';
import { PrismaService } from '../prisma/prisma.service';

describe('EngineService (helpers, no engine required)', () => {
  let service: EngineService;

  beforeEach(() => {
    service = new EngineService(
      {} as StockfishService,
      {} as PrismaService,
    );
  });

  it('classifies centipawn losses into buckets', () => {
    expect(service.classifyMove(0, 0.5, 0.5)).toBe('BEST');
    expect(service.classifyMove(15, 0.5, 0.35)).toBe('EXCELLENT');
    expect(service.classifyMove(40, 0.5, 0.1)).toBe('GOOD');
    expect(service.classifyMove(80, 0.5, -0.3)).toBe('INACCURACY');
    expect(service.classifyMove(200, 0.5, -1.5)).toBe('MISTAKE');
    expect(service.classifyMove(500, 2, -3)).toBe('BLUNDER');
  });

  it('converts side-to-move cp to white-centric pawns', () => {
    expect(
      service.toWhiteCentiPawns({ depth: 10, cp: 50 }, 'rnbqkbnr w KQkq - 0 1'),
    ).toBeCloseTo(0.5);
    expect(
      service.toWhiteCentiPawns({ depth: 10, cp: 50 }, 'rnbqkbnr b KQkq - 0 1'),
    ).toBeCloseTo(-0.5);
  });

  it('clamps mate scores to ±20 pawns', () => {
    expect(
      service.toWhiteCentiPawns({ depth: 10, mate: 3 }, 'x w - 0 1'),
    ).toBe(20);
    expect(
      service.toWhiteCentiPawns({ depth: 10, mate: -2 }, 'x b - 0 1'),
    ).toBe(20);
  });

  it('maps a white-centric eval to a symmetric win percentage', () => {
    expect(service.winPercent(0)).toBe(50);
    expect(service.winPercent(1) + service.winPercent(-1)).toBeCloseTo(100);
    // ±20 pawns is the mate clamp; the logistic is clamped at ±2000cp, so it
    // is within a tenth of a point of a certain win rather than exactly 100.
    expect(service.winPercent(20)).toBeGreaterThan(99.9);
    expect(service.winPercent(-20)).toBeLessThan(0.1);
  });

  it('scores accuracy from win-probability loss, not raw centipawns', () => {
    const move = (evalBefore: number, evalAfter: number, cpl: number) => ({
      ply: 0,
      san: 'e4',
      uci: 'e2e4',
      fenBefore: '',
      evalBefore,
      evalAfter,
      centipawnLoss: cpl,
      classification: 'BEST' as const,
    });

    // A 5cp slip in a quiet position is near-perfect play.
    expect(
      service.computeAccuracy([move(0.3, 0.25, 5)], 'w'),
    ).toBeGreaterThan(97);
    // Losing four pawns from a winning position is a real blunder, but it is
    // no longer enough to collapse a whole game to single digits.
    const blunder = service.computeAccuracy([move(1, -3, 400)], 'w');
    expect(blunder).toBeLessThan(35);
    expect(blunder).toBeGreaterThan(20);
  });
});
