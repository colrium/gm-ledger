import { PrismaClient } from '@prisma/client';
import { Chess } from 'chess.js';
import { OPENINGS_SEED } from '../src/openings/data/openings';
import { hashPassword } from '../src/auth/password';

const prisma = new PrismaClient();

const SAMPLE_GAMES: { pgn: string; opening?: string }[] = [
  {
    pgn: `[Event "Seed game 1"]\n[Site "local"]\n[White "dev-white"]\n[Black "dev-black"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Nxc3 9. bxc3 Bxc3 10. Ba3 1-0`,
    opening: 'Italian Game',
  },
  {
    pgn: `[Event "Seed game 2"]\n[Site "local"]\n[White "dev-black"]\n[Black "dev-white"]\n[Result "0-1"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 0-1`,
    opening: 'Sicilian, Najdorf',
  },
];

/**
 * Dev seed: user + platform account + sample games + opening lines.
 * The dev login is `dev` / `dev-password` (username/password auth).
 */
async function main() {
  const email = 'dev@gml.local';
  const existing = await prisma.user.findUnique({ where: { email } });
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          username: existing.username ?? 'dev',
          passwordHash: existing.passwordHash ?? hashPassword('dev-password'),
        },
      })
    : await prisma.user.create({
        data: {
          email,
          username: 'dev',
          passwordHash: hashPassword('dev-password'),
          name: 'GML Dev',
        },
      });

  // The admin login is how a local checkout reaches /api/admin/*.
  await prisma.user.upsert({
    where: { username: 'admin' },
    create: {
      username: 'admin',
      email: 'admin@gml.local',
      passwordHash: hashPassword('admin-password'),
      name: 'GML Admin',
      role: 'ADMIN',
    },
    update: { role: 'ADMIN' },
  });

  const account = await prisma.platformAccount.upsert({
    where: {
      scopeKey_platform_username: {
        scopeKey: user.id,
        platform: 'CHESS_COM',
        username: 'gml-dev',
      },
    },
    create: {
      userId: user.id,
      scopeKey: user.id,
      platform: 'CHESS_COM',
      username: 'gml-dev',
    },
    update: {},
  });

  for (const [i, sample] of SAMPLE_GAMES.entries()) {
    const chess = new Chess();
    chess.loadPgn(sample.pgn);
    await prisma.game.upsert({
      where: {
        accountId_externalId: { accountId: account.id, externalId: `seed-${i + 1}` },
      },
      create: {
        accountId: account.id,
        platform: 'CHESS_COM',
        externalId: `seed-${i + 1}`,
        source: 'MANUAL',
        pgn: sample.pgn,
        finalFen: chess.fen(),
        whiteUsername: 'dev-white',
        blackUsername: 'dev-black',
        openingName: sample.opening,
        playedAt: new Date(),
      },
      update: {},
    });
  }

  for (const line of OPENINGS_SEED) {
    const eco = line.eco ?? '';
    await prisma.opening.upsert({
      where: {
        eco_name_moves: { eco, name: line.name, moves: line.moves },
      },
      create: { eco, name: line.name, moves: line.moves },
      update: {},
    });
  }

  console.log(
    `Seeded dev user ${user.username} (${user.email}) with ${SAMPLE_GAMES.length} games.`,
  );
  console.log('Seeded admin user admin / admin-password (role ADMIN).');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
