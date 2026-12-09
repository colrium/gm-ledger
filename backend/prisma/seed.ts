import { PrismaClient } from '@prisma/client';
import { Chess } from 'chess.js';
import { OPENINGS_SEED } from '../src/openings/data/openings';
import { hashPassword, verifyPassword } from '../src/auth/password';

const prisma = new PrismaClient();

/**
 * Seed accounts. Development uses the documented logins. Production takes the
 * passwords from SEED_DEV_PASSWORD / SEED_ADMIN_PASSWORD, skips an account
 * whose password is not set, and disables the seeded dev account. An install
 * seeded before this rule still holds a default hash, so the seed replaces a
 * default password when the env password is given.
 */
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const DEV_DEFAULT_PASSWORD = 'dev-password';
const ADMIN_DEFAULT_PASSWORD = 'admin-password';
const PASSWORD_MIN_LENGTH = 8;
const DEV_EMAIL = 'dev@gml.local';
const RETIRED_REASON = 'Seeded dev account retired in production';

type SeedPassword = { password: string; fromEnv: boolean };

/**
 * Seed password for one account: the env value when set, the documented local
 * default in development, and `null` (skip the account) in production.
 */
function seedPassword(
  envName: 'SEED_DEV_PASSWORD' | 'SEED_ADMIN_PASSWORD',
  devDefault: string,
): SeedPassword | null {
  const fromEnv = process.env[envName]?.trim();
  if (fromEnv) {
    if (fromEnv.length < PASSWORD_MIN_LENGTH) {
      throw new Error(
        `${envName} must be at least ${PASSWORD_MIN_LENGTH} characters.`,
      );
    }
    return { password: fromEnv, fromEnv: true };
  }
  return IS_PRODUCTION ? null : { password: devDefault, fromEnv: false };
}

/** True when a stored hash is still the given documented default password. */
function isDefaultPassword(
  passwordHash: string | null | undefined,
  defaultPassword: string,
): boolean {
  return verifyPassword(defaultPassword, passwordHash);
}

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
 * Create the dev account, or repair one that still has a default password.
 * The account and its sample games are development conveniences, so a
 * production install only gets it when SEED_DEV_PASSWORD is set.
 */
async function seedDevUser(seed: SeedPassword) {
  const existing = await prisma.user.findUnique({ where: { email: DEV_EMAIL } });
  // A hash that is still the dev default gets the env password; one the
  // operator set is kept.
  const replacement =
    seed.fromEnv && isDefaultPassword(existing?.passwordHash, DEV_DEFAULT_PASSWORD)
      ? seed.password
      : null;

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          ...(replacement
            ? { passwordHash: hashPassword(replacement), tokenVersion: { increment: 1 } }
            : {}),
          // Setting SEED_DEV_PASSWORD re-enables an account the production
          // seed disabled, so clear the retirement marker with it.
          disabled: false,
          disabledReason: null,
          disabledAt: null,
        },
      })
    : await prisma.user.create({
        data: {
          email: DEV_EMAIL,
          username: 'dev',
          passwordHash: hashPassword(seed.password),
          name: 'GML Dev',
        },
      });

  if (replacement) {
    console.log('Replaced the default password on dev and ended its old sessions.');
  }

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

  console.log(
    `Seeded dev user ${user.username} (${user.email}) with ${SAMPLE_GAMES.length} games.`,
  );
}

/**
 * Production without SEED_DEV_PASSWORD: turn off the seeded dev account that
 * an older install still has. The row and its games stay, login is refused,
 * and setting SEED_DEV_PASSWORD re-enables it.
 */
async function retireDevUser() {
  const existing = await prisma.user.findUnique({ where: { email: DEV_EMAIL } });
  if (!existing) {
    console.warn('Skipped the dev user and its sample games: SEED_DEV_PASSWORD is not set.');
    return;
  }
  if (existing.disabled) {
    console.warn('The seeded dev user is already disabled.');
    return;
  }
  await prisma.user.update({
    where: { id: existing.id },
    data: {
      disabled: true,
      disabledReason: RETIRED_REASON,
      disabledAt: new Date(),
      tokenVersion: { increment: 1 },
    },
  });
  console.warn(
    'Disabled the seeded dev user. Set SEED_DEV_PASSWORD to keep it, or delete it in the admin panel.',
  );
}

/**
 * Admin login, how a deployment reaches /api/admin/*. Production creates it
 * only when SEED_ADMIN_PASSWORD is set; an existing admin always keeps its
 * role, and its default password is replaced when an env password is given.
 */
async function seedAdminUser(seed: SeedPassword | null) {
  const existing = await prisma.user.findUnique({ where: { username: 'admin' } });
  const password = seed?.fromEnv ? seed.password : null;

  if (!existing) {
    if (!seed) {
      console.warn(
        'Skipped the admin user: set SEED_ADMIN_PASSWORD before the first start to create it.',
      );
      return;
    }
    await prisma.user.create({
      data: {
        username: 'admin',
        email: 'admin@gml.local',
        passwordHash: hashPassword(seed.password),
        name: 'GML Admin',
        role: 'ADMIN',
      },
    });
    console.log('Seeded admin user admin (role ADMIN).');
    return;
  }

  const replacement =
    password && isDefaultPassword(existing.passwordHash, ADMIN_DEFAULT_PASSWORD)
      ? password
      : null;
  await prisma.user.update({
    where: { id: existing.id },
    data: {
      role: 'ADMIN',
      ...(replacement
        ? { passwordHash: hashPassword(replacement), tokenVersion: { increment: 1 } }
        : {}),
    },
  });

  if (replacement) {
    console.log('Replaced the default password on admin and ended its old sessions.');
  } else if (isDefaultPassword(existing.passwordHash, ADMIN_DEFAULT_PASSWORD)) {
    console.warn(
      'The admin user still has a default password. Set SEED_ADMIN_PASSWORD and run the seed again to replace it.',
    );
  } else {
    console.log('Kept the existing admin password.');
  }
}

async function main() {
  const devPassword = seedPassword('SEED_DEV_PASSWORD', DEV_DEFAULT_PASSWORD);
  const adminPassword = seedPassword('SEED_ADMIN_PASSWORD', ADMIN_DEFAULT_PASSWORD);

  if (devPassword) {
    await seedDevUser(devPassword);
  } else {
    await retireDevUser();
  }

  await seedAdminUser(adminPassword);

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
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
