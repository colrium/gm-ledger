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
});
