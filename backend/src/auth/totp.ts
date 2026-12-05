import { createHmac, randomBytes } from 'crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PERIOD_SECONDS = 30;

/** A base32 secret (20 random bytes by default, RFC 4226 recommendation). */
export function generateTotpSecret(bytes = 20): string {
  const buffer = randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** Decode a base32 secret (RFC 4648, padding and spaces allowed). */
export function decodeBase32(secret: string): Buffer {
  const normalized = secret.toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of normalized) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error('secret is not valid base32');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 4226 HOTP over an 8-byte big-endian counter. */
export function hotp(key: Buffer, counter: number, digits = 6): string {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', key).update(buffer).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const code =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}

/** The RFC 6238 time step for a moment. */
export function totpStep(now = Date.now()): number {
  return Math.floor(now / 1000 / PERIOD_SECONDS);
}

/** The code at one step, for tests and enrollment examples. */
export function totpCode(secret: string, now = Date.now()): string {
  return hotp(decodeBase32(secret), totpStep(now));
}

/**
 * Match a code against the current step and its neighbours (plus or minus
 * one step, the RFC's clock-drift window). Returns the matched step, or
 * null. A step at or below `afterStep` is a replay and is refused, so the
 * same code cannot sign in twice in the same 30-second step.
 */
export function verifyTotp(
  secret: string,
  code: string,
  now = Date.now(),
  afterStep: number | null = null,
): number | null {
  const normalized = code.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(normalized)) return null;
  let key: Buffer;
  try {
    key = decodeBase32(secret);
  } catch {
    return null;
  }
  const step = totpStep(now);
  for (const drift of [0, -1, 1]) {
    const candidate = step + drift;
    if (afterStep !== null && candidate <= afterStep) continue;
    if (hotp(key, candidate) === normalized) return candidate;
  }
  return null;
}

/** The otpauth URL an authenticator app scans (SHA1, 6 digits, 30s). */
export function otpauthUrl(
  secret: string,
  account: string,
  issuer = 'GML',
): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return (
    `otpauth://totp/${label}?secret=${secret}` +
    `&issuer=${encodeURIComponent(issuer)}` +
    '&algorithm=SHA1&digits=6&period=30'
  );
}
