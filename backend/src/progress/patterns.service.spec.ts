import {
  PatternsService,
  destinationSquare,
  phaseOfPly,
} from './patterns.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('PatternsService helpers (no DB)', () => {
  it('buckets plies into phases', () => {
    expect(phaseOfPly(0)).toBe('opening');
    expect(phaseOfPly(19)).toBe('opening');
    expect(phaseOfPly(20)).toBe('middlegame');
    expect(phaseOfPly(59)).toBe('middlegame');
    expect(phaseOfPly(60)).toBe('endgame');
  });

  it('resolves destination squares via chess.js', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(destinationSquare(start, 'e4')).toBe('e4');
    expect(destinationSquare(start, 'Nf3')).toBe('f3');
    expect(destinationSquare(start, 'not a move')).toBeNull();
  });

  it('matches the user to a color (case-insensitive)', () => {
    const svc = new PatternsService({} as PrismaService);
    const game = { whiteUsername: 'Anna', blackUsername: 'Bob' };
    expect(svc.userColor(game, new Set(['anna']))).toBe('w');
    expect(svc.userColor(game, new Set(['BOB']))).toBe('b');
    expect(svc.userColor(game, new Set(['carol']))).toBeNull();
  });
});
