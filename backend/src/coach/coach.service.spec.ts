import { BadRequestException } from '@nestjs/common';
import { Chess } from 'chess.js';
import { CoachService, clampCoachDepth } from './coach.service';
import { EngineService } from '../engine/engine.service';
import type { EngineEvaluation } from '../engine/stockfish.service';
import type { PrismaService } from '../prisma/prisma.service';

function fenAfter(...sans: string[]): string {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.fen();
}

interface EvalStub {
  cp?: number;
  mate?: number;
  bestMove?: string;
}

/**
 * A real EngineService (its classify and conversion math is the point) with
 * only the engine read stubbed: `evals` maps a FEN to the side-to-move
 * evaluation Stockfish would report there.
 */
function makeService(evals: Map<string, EvalStub>) {
  const engine = new EngineService(
    {} as never,
    {} as unknown as PrismaService,
  );
  const evaluateFen = jest.fn(
    async (fen: string, depth: number): Promise<EngineEvaluation> => {
      const stub = evals.get(fen);
      if (!stub) throw new Error(`no stub evaluation for ${fen}`);
      return {
        depth,
        cp: stub.cp,
        mate: stub.mate,
        bestMove: stub.bestMove,
        pv: stub.bestMove ? [stub.bestMove] : undefined,
        lines: [],
      } as EngineEvaluation;
    },
  );
  jest.spyOn(engine, 'evaluateFen').mockImplementation(evaluateFen);
  return { service: new CoachService(engine), evaluateFen };
}

describe('clampCoachDepth', () => {
  it('defaults and clamps into the coach band', () => {
    expect(clampCoachDepth()).toBe(12);
    expect(clampCoachDepth(2)).toBe(8);
    expect(clampCoachDepth(99)).toBe(16);
    expect(clampCoachDepth(14)).toBe(14);
  });
});

describe('CoachService.comment', () => {
  it('judges the engine move as BEST with no centipawn loss', async () => {
    const before = fenAfter();
    const after = fenAfter('e4');
    const { service } = makeService(
      new Map([
        [before, { cp: 20, bestMove: 'e2e4' }],
        // Side to move after 1.e4 is Black, scoring White +25 as -25.
        [after, { cp: -25, bestMove: 'e7e5' }],
      ]),
    );

    const comment = await service.comment({ fenBefore: before, san: 'e4' });

    expect(comment.san).toBe('e4');
    expect(comment.uci).toBe('e2e4');
    expect(comment.classification).toBe('BEST');
    expect(comment.centipawnLoss).toBe(0);
    expect(comment.evalBeforeCp).toBe(20);
    expect(comment.evalAfterCp).toBe(25);
    expect(comment.bestMoveSan).toBe('e4');
    expect(comment.explanation).toContain('Best move');
    expect(comment.explanation).toContain('centipawns');
  });

  it('calls a move that allows mate a blunder and names the punishment', async () => {
    const before = fenAfter('f3', 'e5');
    const after = fenAfter('f3', 'e5', 'g4');
    const { service } = makeService(
      new Map([
        [before, { cp: 20, bestMove: 'd2d4' }],
        // Black to move mates in one.
        [after, { mate: 1, bestMove: 'd8h4' }],
      ]),
    );

    const comment = await service.comment({ fenBefore: before, san: 'g4' });

    expect(comment.classification).toBe('BLUNDER');
    expect(comment.centipawnLoss).toBe(2020);
    expect(comment.explanation).toContain('loses 2,020 centipawns');
    expect(comment.explanation).toContain('engine preferred d4');
    expect(comment.explanation).toContain('Qh4#');
    expect(comment.explanation).toContain('checkmate');
  });

  it('rejects an illegal move with a 400', async () => {
    const { service } = makeService(new Map());
    await expect(
      service.comment({ fenBefore: fenAfter(), san: 'e5' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects judging a finished game', async () => {
    const mateFen = fenAfter('f3', 'e5', 'g4', 'Qh4#');
    const { service } = makeService(new Map());
    await expect(
      service.comment({ fenBefore: mateFen, san: 'g4' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('clamps the requested depth before evaluating', async () => {
    const before = fenAfter();
    const after = fenAfter('e4');
    const { service, evaluateFen } = makeService(
      new Map([
        [before, { cp: 20, bestMove: 'e2e4' }],
        [after, { cp: -25, bestMove: 'e7e5' }],
      ]),
    );

    await service.comment({ fenBefore: before, san: 'e4', depth: 99 });

    expect(evaluateFen.mock.calls.map((call) => call[1])).toEqual([16, 16]);
  });
});

describe('CoachService.suggest', () => {
  it('returns the engine move as SAN with the side-to-move score', async () => {
    const before = fenAfter();
    const { service } = makeService(
      new Map([[before, { cp: 35, bestMove: 'e2e4' }]]),
    );

    const suggestion = await service.suggest({ fen: before });

    expect(suggestion.bestMoveSan).toBe('e4');
    expect(suggestion.bestMoveUci).toBe('e2e4');
    expect(suggestion.evalCp).toBe(35);
  });

  it('rejects a finished position', async () => {
    const mateFen = fenAfter('f3', 'e5', 'g4', 'Qh4#');
    const { service } = makeService(new Map());
    await expect(service.suggest({ fen: mateFen })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
