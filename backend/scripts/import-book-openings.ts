/**
 * Import the Lichess chess-openings book.
 *
 *   npm run openings:import -- --source /tmp/gml-chess-openings
 *   npm run openings:import -- --seed
 *
 * `--source` reads `a.tsv`..`e.tsv` from a clone of
 * https://github.com/lichess-org/chess-openings (CC0), validates every PGN
 * with chess.js, and writes the committed `prisma/data/book-openings.tsv`.
 * `--seed` validates the committed rows and upserts them into `Opening`.
 * No network is needed at seed time; the clone is only read when asked.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  bookKey,
  parseBookRow,
  replayBookLine,
  type BookOpening,
} from '../src/openings/book-openings';

const VOLUMES = ['a', 'b', 'c', 'd', 'e'] as const;
const DATA_FILE = join(__dirname, '..', 'prisma', 'data', 'book-openings.tsv');
const HEADER = 'eco\tname\tmoves';
const SEED_BATCH = 200;

interface Options {
  source?: string;
  seed: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { seed: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === '--source' && value) {
      options.source = value;
      i++;
    } else if (arg === '--seed') {
      options.seed = true;
    }
  }
  return options;
}

/** Read the five source volumes into unique, validated book rows. */
export function readSource(directory: string): BookOpening[] {
  const rows: BookOpening[] = [];
  const seen = new Set<string>();
  for (const volume of VOLUMES) {
    const file = join(directory, `${volume}.tsv`);
    if (!existsSync(file)) {
      throw new Error(`Missing ${file}: clone lichess-org/chess-openings first`);
    }
    const lines = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
    if (lines[0] !== 'eco\tname\tpgn') {
      throw new Error(`${file}: expected the eco\tname\tpgn header`);
    }
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const row = parseBookRow(lines[i].split('\t'), `${volume}.tsv:${i + 1}`);
      const key = bookKey(row);
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(row);
    }
  }
  return rows;
}

function writeData(rows: BookOpening[]): void {
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  const body = rows.map((row) => `${row.eco}\t${row.name}\t${row.moves}`);
  writeFileSync(DATA_FILE, [HEADER, ...body].join('\n') + '\n');
}

function readData(): BookOpening[] {
  if (!existsSync(DATA_FILE)) {
    throw new Error(
      `Missing ${DATA_FILE}: run with --source <clone of lichess-org/chess-openings> first`,
    );
  }
  const lines = readFileSync(DATA_FILE, 'utf8').replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== HEADER) {
    throw new Error(`${DATA_FILE}: expected the ${HEADER} header`);
  }
  const rows: BookOpening[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const columns = lines[i].split('\t');
    if (columns.length !== 3) {
      throw new Error(`${DATA_FILE}:${i + 1}: expected 3 TSV columns`);
    }
    const [eco, name, moves] = columns;
    rows.push({ eco, name, moves });
  }
  return rows;
}

async function seed(rows: BookOpening[]): Promise<void> {
  const prisma = new PrismaClient();
  const fens = rows.map((row) => replayBookLine(row));
  try {
    for (let start = 0; start < rows.length; start += SEED_BATCH) {
      const batch = rows.slice(start, start + SEED_BATCH);
      await prisma.$transaction(
        batch.map((row, i) => {
          const fenAfter = fens[start + i];
          return prisma.opening.upsert({
            where: {
              eco_name_moves: {
                eco: row.eco,
                name: row.name,
                moves: row.moves,
              },
            },
            create: {
              eco: row.eco,
              name: row.name,
              moves: row.moves,
              fenAfter,
              source: 'lichess',
            },
            // An overlapping seed line keeps its `seed` source.
            update: { fenAfter },
          });
        }),
      );
      console.log(`Seeded ${Math.min(start + SEED_BATCH, rows.length)} / ${rows.length}`);
    }
    const total = await prisma.opening.count();
    console.log(`Opening table now holds ${total} rows.`);
  } finally {
    await prisma.$disconnect();
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.source) {
    const rows = readSource(options.source);
    writeData(rows);
    console.log(`Wrote ${rows.length} validated rows to ${DATA_FILE}`);
  }

  const rows = readData();
  for (const [i, row] of rows.entries()) {
    try {
      replayBookLine(row);
    } catch (err) {
      throw new Error(`Row ${i + 2}: ${(err as Error).message}`);
    }
  }
  console.log(`Validated ${rows.length} book openings with chess.js.`);

  if (options.seed) {
    await seed(rows);
  } else {
    console.log('Pass --seed to upsert these rows into the Opening table.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
