import { AuthService } from './auth.service';

function makeService(secret = 'test-secret', ttlHours = 1): AuthService {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new AuthService({ authSecret: secret, authTokenTtlHours: ttlHours } as any);
}

describe('AuthService tokens', () => {
  it('issues verifiable tokens that carry the token version', () => {
    const svc = makeService();
    const { token, expiresAt } = svc.issue('user-1', 0);
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(token.split('.')).toHaveLength(5);
    expect(svc.verify(token)).toEqual({ userId: 'user-1', version: 0 });
    expect(svc.verify(svc.issue('user-1', 7).token)).toEqual({
      userId: 'user-1',
      version: 7,
    });
  });

  it('rejects tampered tokens', () => {
    const svc = makeService();
    const { token } = svc.issue('user-1', 0);
    expect(svc.verify(token.replace('user-1', 'user-2'))).toBeNull();
    expect(svc.verify(token.replace('.0.', '.1.'))).toBeNull();
    expect(svc.verify(token + 'x')).toBeNull();
    expect(svc.verify('garbage')).toBeNull();
  });

  it('rejects the old four-part token shape', () => {
    const svc = makeService();
    const { token } = svc.issue('user-1', 0);
    const [, userId, version, exp, sig] = token.split('.');
    expect(version).toBe('0');
    // A token without the version segment is not accepted silently.
    expect(svc.verify(['gml', userId, exp, sig].join('.'))).toBeNull();
  });

  it('rejects tokens signed with another secret', () => {
    const a = makeService('secret-a');
    const b = makeService('secret-b');
    expect(b.verify(a.issue('user-1', 0).token)).toBeNull();
  });

  it('rejects expired tokens', () => {
    const svc = makeService('test-secret', -1); // already expired
    expect(svc.verify(svc.issue('user-1', 0).token)).toBeNull();
  });
});
