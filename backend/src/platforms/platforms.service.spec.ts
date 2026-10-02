import { PlatformsService } from './platforms.service';
import { OpeningsService } from '../openings/openings.service';
import type { PrismaService } from '../prisma/prisma.service';

function makeService(allowVariants = false): PlatformsService {
  return new PlatformsService(
    {} as PrismaService,
    new OpeningsService(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { allowVariants } as any,
  );
}

describe('PlatformsService (result perspective + variants, no DB)', () => {
  it('reports WIN from the user perspective as White', () => {
    const svc = makeService();
    expect(
      svc.toUserPerspective(
        { result: 'WIN', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'anna',
      ),
    ).toBe('WIN');
    expect(
      svc.toUserPerspective(
        { result: 'LOSS', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'anna',
      ),
    ).toBe('LOSS');
  });

  it('flips WIN/LOSS when the user played Black', () => {
    const svc = makeService();
    expect(
      svc.toUserPerspective(
        { result: 'WIN', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'BOB',
      ),
    ).toBe('LOSS');
    expect(
      svc.toUserPerspective(
        { result: 'LOSS', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'bob',
      ),
    ).toBe('WIN');
  });

  it('keeps draws and unknown results symmetric', () => {
    const svc = makeService();
    for (const user of ['anna', 'bob', 'stranger']) {
      expect(
        svc.toUserPerspective(
          { result: 'DRAW', whiteUsername: 'Anna', blackUsername: 'Bob' },
          user,
        ),
      ).toBe('DRAW');
      expect(
        svc.toUserPerspective(
          { result: 'UNKNOWN', whiteUsername: 'Anna', blackUsername: 'Bob' },
          user,
        ),
      ).toBe('UNKNOWN');
    }
  });

  it('returns UNKNOWN when the user did not play the game', () => {
    const svc = makeService();
    expect(
      svc.toUserPerspective(
        { result: 'WIN', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'carol',
      ),
    ).toBe('UNKNOWN');
  });

  it('rejects variants unless the flag is on', () => {
    expect(makeService(false).isAllowedVariant({ variant: 'Chess960' })).toBe(false);
    expect(makeService(false).isAllowedVariant({ variant: 'Standard' })).toBe(true);
    expect(makeService(false).isAllowedVariant({})).toBe(true);
    expect(makeService(true).isAllowedVariant({ variant: 'Chess960' })).toBe(true);
  });

  it('detects openings from PGN for backfill', () => {
    const svc = makeService();
    const match = svc.detectOpening(
      '[Event "x"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 *',
    );
    expect(match?.name).toBe('Italian Game');
  });
});
