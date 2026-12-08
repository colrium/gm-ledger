/**
 * Import a bounded slice of the Lichess puzzle set.
 *
 *   npm run puzzles:import                        # downloads, 20k rows, 1000–1800
 *   npm run puzzles:import -- --seed              # committed offline sample
 *   npm run puzzles:import -- --file /tmp/p.csv   # use a local CSV
 *   npm run puzzles:import -- --limit 5000 --min-rating 1200 --max-rating 2000
 *
 * Source: https://database.lichess.org/lichess_db_puzzle.csv.zst (CC0). The
 * file is ~310 MB compressed and is never committed; the default run streams it
 * through `zstd` and stops after `--limit` rows so the DB stays small. The
 * import is idempotent by puzzle id (`skipDuplicates`).
 *
 * `--seed` reads `prisma/data/puzzles.csv`, a committed 303-row slice of the
 * same CC0 export, so a fresh install has playable puzzles with no network and
 * no `zstd` binary. It is what the Docker seed step runs.
 */
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInterface } from 'node:readline';
import { PrismaClient } from '@prisma/client';
import { parsePuzzleRow, type PuzzleCsvRow } from '../src/puzzles/csv';

const PUZZLE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const SAMPLE_FILE = join(__dirname, '..', 'prisma', 'data', 'puzzles.csv');
const BATCH_SIZE = 500;

interface Options {
  file?: string;
  limit: number;
  minRating: number;
  maxRating: number;
  seed: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    limit: 20_000,
    minRating: 1000,
    maxRating: 1800,
    seed: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === '--file' && value) {
      options.file = value;
      i++;
    } else if (arg === '--limit' && value) {
      options.limit = Number(value);
      i++;
    } else if (arg === '--min-rating' && value) {
      options.minRating = Number(value);
      i++;
    } else if (arg === '--max-rating' && value) {
      options.maxRating = Number(value);
      i++;
    } else if (arg === '--seed') {
      options.seed = true;
    }
  }
  return options;
}

/** Download the puzzle archive to `dest` (streamed, not buffered). */
async function download(dest: string): Promise<void> {
  const res = await fetch(PUZZLE_URL);
  if (!res.ok || !res.body) {
    throw new Error(`Download failed: HTTP ${res.status}`);
  }
  await pipeline(
    Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]),
    createWriteStream(dest),
  );
}

/** One parsed row in the shape Prisma stores. */
function puzzleData(row: PuzzleCsvRow) {
  return {
    id: row.id,
    fen: row.fen,
    moves: row.moves,
    rating: row.rating,
    themes: row.themes,
    gameUrl: row.gameUrl,
    openingTags: row.openingTags,
  };
}

/**
 * Seed the committed sample: a 303-row slice of the same CC0 export, so a
 * fresh install has puzzles without a download or a `zstd` binary. Idempotent
 * by puzzle id, like the full import.
 */
async function seedSample(prisma: PrismaClient): Promise<void> {
  if (!existsSync(SAMPLE_FILE)) {
    throw new Error(
      `Missing ${SAMPLE_FILE}: the offline puzzle sample is not committed`,
    );
  }
  const lines = readFileSync(SAMPLE_FILE, 'utf8')
    .replace(/\r\n/g, '\n')
    .split('\n');
  let batch: PuzzleCsvRow[] = [];
  let inserted = 0;
  let skipped = 0;

  const flush = async () => {
    if (batch.length === 0) return;
    const rows = batch;
    batch = [];
    const result = await prisma.puzzle.createMany({
      data: rows.map(puzzleData),
      skipDuplicates: true,
    });
    inserted += result.count;
  };

  for (const line of lines) {
    if (line.startsWith('PuzzleId,') || line.trim() === '') continue;
    const row = parsePuzzleRow(line);
    if (!row) {
      skipped++;
      continue;
    }
    batch.push(row);
    if (batch.length >= BATCH_SIZE) await flush();
  }
  await flush();

  console.log(
    `Seeded ${inserted} sample puzzles from ${SAMPLE_FILE} (skipped ${skipped} malformed).`,
  );
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient();

  if (options.seed) {
    try {
      await seedSample(prisma);
    } finally {
      await prisma.$disconnect();
    }
    return;
  }

  let tempDir: string | null = null;
  let file = options.file;

  try {
    if (!file) {
      tempDir = await mkdtemp(join(tmpdir(), 'gml-puzzles-'));
      file = join(tempDir, 'puzzles.csv.zst');
      console.log(`Downloading ${PUZZLE_URL} → ${file}`);
      await download(file);
    }

    console.log(
      `Importing rating ${options.minRating}–${options.maxRating}, limit ${options.limit}`,
    );

    // zstd writes CSV to stdout; read it line by line so memory stays flat.
    const zstd = spawn('zstd', ['-dc', file], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const lines = createInterface({ input: zstd.stdout! });

    let batch: ReturnType<typeof parsePuzzleRow>[] = [];
    let inserted = 0;
    let skipped = 0;
    let read = 0;

    const flush = async () => {
      const rows = batch.filter((row): row is NonNullable<typeof row> => row !== null);
      batch = [];
      if (rows.length === 0) return;
      const result = await prisma.puzzle.createMany({
        data: rows.map(puzzleData),
        skipDuplicates: true,
      });
      inserted += result.count;
    };

    for await (const line of lines) {
      if (inserted >= options.limit) break;
      read++;
      if (line.startsWith('PuzzleId,') || line.trim() === '') continue;
      const row = parsePuzzleRow(line);
      if (!row) {
        skipped++;
        continue;
      }
      if (row.rating < options.minRating || row.rating > options.maxRating) {
        continue;
      }
      batch.push(row);
      if (batch.length >= BATCH_SIZE) await flush();
    }
    await flush();
    zstd.kill();

    console.log(
      `Read ${read} rows, imported ${inserted} puzzles (limit ${options.limit}), skipped ${skipped} malformed.`,
    );
    if (inserted === 0) {
      console.log('Nothing imported — check the rating band or the file.');
    }
  } finally {
    await prisma.$disconnect();
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
