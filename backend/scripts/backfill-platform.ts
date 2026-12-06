import { PrismaClient } from '@prisma/client';
import { OpeningsService } from '../src/openings/openings.service';
import { PlatformsService } from '../src/platforms/platforms.service';
import { ProgressService } from '../src/progress/progress.service';
import { CoachingService } from '../src/progress/coaching.service';
import { DashboardService } from '../src/progress/dashboard.service';
import { PatternsService } from '../src/progress/patterns.service';
import { SuggestionsService } from '../src/progress/suggestions.service';
import type { PrismaService } from '../src/prisma/prisma.service';

/**
 * Import a user's full archive (paginated, throttled).
 * Usage: `npm run platforms:backfill -- --userId=... --platform=CHESS_COM --username=... [--batch=200]`
 *
 * Loops `syncGames` until a pass imports nothing new: each pass advances the
 * account's `lastSyncAt` cursor, chess.com walks monthly archives with a
 * 1.2s politeness gap, and a 2s pause separates passes.
 */
function arg(name: string, fallback?: string): string {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
  if (found) return found;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required --${name}=... argument`);
}

async function main() {
  const userId = arg('userId');
  const platform = arg('platform');
  const username = arg('username');
  const batch = Number(arg('batch', '200'));
  if (platform !== 'CHESS_COM' && platform !== 'LICHESS') {
    throw new Error('--platform must be CHESS_COM or LICHESS');
  }

  const prisma = new PrismaClient();
  // Standalone script: bypass Nest DI with equivalent wiring.
  const db = prisma as unknown as PrismaService;
  const coaching = new CoachingService(
    db,
    new PatternsService(db),
    new SuggestionsService(db),
  );
  const service = new PlatformsService(
    db,
    new OpeningsService(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { allowVariants: process.env.ALLOW_VARIANTS === 'true' } as any,
    new ProgressService(db, coaching, new DashboardService(db, coaching)),
  );
  try {
    let totalImported = 0;
    let totalSkipped = 0;
    for (let pass = 1; ; pass++) {
      const { imported, skipped } = await service.syncGames(
        platform,
        username,
        userId,
        batch,
      );
      totalImported += imported;
      totalSkipped += skipped;
      console.log(`pass ${pass}: imported=${imported} skipped=${skipped}`);
      if (imported === 0) break;
      if (pass >= 50) {
        console.log('stopping after 50 passes (safety cap)');
        break;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    console.log(`done: imported=${totalImported} skipped=${totalSkipped}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
