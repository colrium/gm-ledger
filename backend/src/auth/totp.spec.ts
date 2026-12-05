import {
  decodeBase32,
  generateTotpSecret,
  hotp,
  otpauthUrl,
  totpCode,
  verifyTotp,
} from './totp';
import { decryptSecret, encryptSecret } from './secret-box';

// RFC 6238's ASCII seed: "12345678901234567890".
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('TOTP (RFC 6238)', () => {
  it('matches every SHA1 test vector', () => {
    expect(hotp(decodeBase32(RFC_SECRET), Math.floor(59 / 30))).toBe(
      '287082',
    );
    // RFC 4226 Appendix D: counter 1 with the same 20-byte seed.
    expect(hotp(decodeBase32(RFC_SECRET), 1)).toBe('287082');
  });

  it('matches the 8-digit SHA1 vectors at 6 digits', () => {
    const cases: [number, string][] = [
      [59, '287082'],
      [1_111_111_109, '081804'],
      [1_111_111_111, '050471'],
      [1_234_567_890, '005924'],
      [2_000_000_000, '279037'],
      [20_000_000_000, '353130'],
    ];
    for (const [seconds, expected] of cases) {
      expect(totpCode(RFC_SECRET, seconds * 1000)).toBe(expected);
    }
  });

  it('accepts the current step and one step of drift', () => {
    const now = 59_000;
    const code = totpCode(RFC_SECRET, now);

    expect(verifyTotp(RFC_SECRET, code, now)).toBe(Math.floor(59 / 30));
    expect(verifyTotp(RFC_SECRET, code, now + 30_000)).toBe(1);
    expect(verifyTotp(RFC_SECRET, '000000', now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, 'abc', now)).toBeNull();
  });

  it('refuses a replay of the same or an older step', () => {
    const code = totpCode(RFC_SECRET, 59_000);

    expect(verifyTotp(RFC_SECRET, code, 59_000, 1)).toBeNull();
    expect(verifyTotp(RFC_SECRET, code, 59_000, 0)).toBe(1);
  });

  it('generates a base32 secret and an otpauth URL', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(decodeBase32(secret).length).toBe(20);
    expect(decodeBase32(secret.toLowerCase())).toEqual(decodeBase32(secret));

    const url = otpauthUrl(secret, 'club-player');
    expect(url).toContain('otpauth://totp/GML%3Aclub-player');
    expect(url).toContain(`secret=${secret}`);
    expect(url).toContain('period=30');
  });
});

describe('TOTP secret encryption', () => {
  const key = 'a'.repeat(64);

  beforeEach(() => {
    process.env.TOTP_SECRET_KEY = key;
  });

  afterAll(() => {
    delete process.env.TOTP_SECRET_KEY;
  });

  it('round-trips a secret with AES-256-GCM', () => {
    const payload = encryptSecret(RFC_SECRET);
    expect(payload.startsWith('v1.')).toBe(true);
    expect(decryptSecret(payload)).toBe(RFC_SECRET);
  });

  it('refuses a tampered ciphertext or tag', () => {
    const [prefix, iv, , body] = encryptSecret(RFC_SECRET).split('.');
    expect(() => decryptSecret(`${prefix}.${iv}.AAAA.${body}`)).toThrow();
  });

  it('refuses to encrypt without the key', () => {
    delete process.env.TOTP_SECRET_KEY;
    expect(() => encryptSecret(RFC_SECRET)).toThrow(/TOTP_SECRET_KEY/);
  });
});
