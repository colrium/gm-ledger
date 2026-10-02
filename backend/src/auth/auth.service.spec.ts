import { AuthService } from './auth.service';

function makeService(secret = 'test-secret', ttlHours = 1): AuthService {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new AuthService({ authSecret: secret, authTokenTtlHours: ttlHours } as any);
}

describe('AuthService tokens', () => {
  it('issues verifiable tokens', () => {
    const svc = makeService();
    const { token, expiresAt } = svc.issue('user-1');
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(svc.verify(token)).toEqual({ userId: 'user-1' });
  });

  it('rejects tampered tokens', () => {
    const svc = makeService();
    const { token } = svc.issue('user-1');
    const tampered = token.replace('user-1', 'user-2');
    expect(svc.verify(tampered)).toBeNull();
    expect(svc.verify(token + 'x')).toBeNull();
    expect(svc.verify('garbage')).toBeNull();
  });

  it('rejects tokens signed with another secret', () => {
    const a = makeService('secret-a');
    const b = makeService('secret-b');
    expect(b.verify(a.issue('user-1').token)).toBeNull();
  });

  it('rejects expired tokens', () => {
    const svc = makeService('test-secret', -1); // already expired
    expect(svc.verify(svc.issue('user-1').token)).toBeNull();
  });
});
