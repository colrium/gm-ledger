import { PrismaClient } from '@prisma/client';

/**
 * Hard-delete archived users past `DELETED_USER_TTL_DAYS` (30 by default).
 * The same cutoff runs nightly at 5am; this is the on-demand version.
 */
async function main() {
  const parsed = Number.parseInt(process.env.DELETED_USER_TTL_DAYS ?? '30', 10);
  const days = Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const prisma = new PrismaClient();
  try {
    const result = await prisma.user.deleteMany({
      where: { deletedAt: { lt: cutoff } },
    });
    console.log(
      `Purged ${result.count} archived users older than ${days} days`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
