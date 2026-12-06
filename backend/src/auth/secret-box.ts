import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from 'crypto';

const PREFIX = 'v1';

/**
 * The AES-256-GCM key for stored TOTP secrets, from `TOTP_SECRET_KEY`
 * (env only). A 64-char hex or 44-char base64 value is used as is; any
 * other value is stretched with scrypt, so a passphrase also works.
 */
function key(): Buffer {
  const raw = process.env.TOTP_SECRET_KEY;
  if (!raw) {
    throw new Error('TOTP_SECRET_KEY is not set: cannot encrypt 2FA secrets.');
  }
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, 'hex');
  const decoded = Buffer.from(raw, 'base64');
  if (decoded.length === 32) return decoded;
  return scryptSync(raw, 'gml-totp', 32);
}

/** `v1.<iv>.<tag>.<ciphertext>`, each part base64url. */
export function encryptSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [
    PREFIX,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    body.toString('base64url'),
  ].join('.');
}

export function decryptSecret(payload: string): string {
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('stored TOTP secret is not in the expected format');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key(),
    Buffer.from(parts[1], 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(parts[3], 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
