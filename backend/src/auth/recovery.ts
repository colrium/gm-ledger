import { createHash, randomBytes } from 'crypto';

/**
 * Account recovery codes.
 *
 * A code is shown once to a signed-in user and redeemed by a signed-out one to
 * set a new password. It is short enough to write down, single-use, and only
 * its SHA-256 hash is stored, so a database read cannot recover a live code.
 * The alphabet drops characters that read alike (I, O, 0, 1).
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const RECOVERY_CODE_LENGTH = 10;

/** How long an issued code stays usable. */
export const RECOVERY_CODE_TTL_MS = 30 * 60_000;

/** Validate the shape before hashing; a code is uppercase letters and digits. */
export const RECOVERY_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{10}$/;

export function createRecoveryCode(): string {
  const bytes = randomBytes(RECOVERY_CODE_LENGTH);
  let code = '';
  // 32 characters divides 256 evenly, so the modulo introduces no bias.
  for (const byte of bytes) code += ALPHABET[byte % ALPHABET.length];
  return code;
}

/** The stored form: lowercase, trimmed, then SHA-256 hex. */
export function hashRecoveryCode(code: string): string {
  return createHash('sha256')
    .update(code.trim().toUpperCase())
    .digest('hex');
}
