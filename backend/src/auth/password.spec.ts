import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('stores a salted hash, never the password', () => {
    const hash = hashPassword('correct horse battery');
    expect(hash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hash).not.toContain('correct horse battery');
    // Same password hashes differently because the salt is random.
    expect(hashPassword('correct horse battery')).not.toEqual(hash);
  });

  it('verifies the right password and rejects the wrong one', () => {
    const hash = hashPassword('s3cret-passphrase');
    expect(verifyPassword('s3cret-passphrase', hash)).toBe(true);
    expect(verifyPassword('s3cret-passphras', hash)).toBe(false);
    expect(verifyPassword('', hash)).toBe(false);
  });

  it('rejects absent or malformed stored hashes', () => {
    expect(verifyPassword('anything', null)).toBe(false);
    expect(verifyPassword('anything', undefined)).toBe(false);
    expect(verifyPassword('anything', 'plain-text')).toBe(false);
    expect(verifyPassword('anything', 'scrypt$zz$zz')).toBe(false);
    expect(verifyPassword('anything', 'scrypt$00$00')).toBe(false);
  });
});
