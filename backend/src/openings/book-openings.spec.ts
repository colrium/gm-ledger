import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  bookKey,
  parseBookRow,
  replayBookLine,
  sanFromPgn,
} from './book-openings';

const DATA_FILE = join(
  __dirname,
  '..',
  '..',
  'prisma',
  'data',
  'book-openings.tsv',
);

describe('book openings', () => {
  it('parses a PGN into the SAN chess.js produced', () => {
    expect(sanFromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5')).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bb5',
    ]);
  });

  it('rejects an illegal line instead of storing it', () => {
    expect(() => sanFromPgn('1. e4 e5 2. Qxf7')).toThrow(/unreadable PGN/);
    expect(() =>
      replayBookLine({ eco: 'X00', name: 'Broken', moves: 'e4 e5 Qxf7' }),
    ).toThrow(/not legal/);
  });

  it('rejects a malformed TSV row', () => {
    expect(() => parseBookRow(['A00', 'Amar Opening'])).toThrow(
      /expected 3 TSV columns/,
    );
    expect(() => parseBookRow(['A00', '', '1. Nh3'])).toThrow(/all required/);
  });

  it('keys a transposition by its move order', () => {
    const first = { eco: 'A00', name: 'Amar Opening', moves: 'Nh3' };
    const second = { eco: 'A00', name: 'Amar Opening', moves: 'Nh3 d5' };
    expect(bookKey(first)).not.toBe(bookKey(second));
  });

  it('holds 3865 unique rows and every row replays legally', () => {
    const lines = readFileSync(DATA_FILE, 'utf8')
      .replace(/\r\n/g, '\n')
      .split('\n');
    expect(lines[0]).toBe('eco\tname\tmoves');
    const rows = lines
      .slice(1)
      .filter(Boolean)
      .map((line) => {
        const [eco, name, moves] = line.split('\t');
        return { eco, name, moves };
      });
    expect(rows).toHaveLength(3865);
    expect(new Set(rows.map(bookKey)).size).toBe(3865);
    const fens = rows.map((row) => replayBookLine(row));
    expect(fens.every((fen) => fen.split(' ').length === 6)).toBe(true);
  });
});
