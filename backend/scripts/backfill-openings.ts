import { PrismaClient } from '@prisma/client';
import { Chess } from 'chess.js';
import { OpeningsService } from '../src/openings/openings.service';

/**
 * Backfill `openingName` on games that lack one.
 * Usage: `npm run openings:backfill [-- --accountId=...]`
 */
async function main() {
  const accountId = process.argv
    .find((a) => a.startsWith('--accountId='))
    ?.split('=')[1];

  const prisma = new PrismaClient();
  const openings = new OpeningsService();
  try {
    const games = await prisma.game.findMany({
      where: { ...(accountId ? { accountId } : {}), openingName: null },
      select: { id: true, pgn: true },
    });
    let updated = 0;
    for (const game of games) {
      try {
        const chess = new Chess();
        chess.loadPgn(game.pgn);
        const match = openings.detect(chess.history());
        if (!match) continue;
        await prisma.game.update({
          where: { id: game.id },
          data: { openingName: match.name },
        });
        updated++;
      } catch {
        continue;
      }
    }
    console.log(`Backfilled openings for ${updated}/${games.length} games.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
