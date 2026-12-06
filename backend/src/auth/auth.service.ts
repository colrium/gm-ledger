import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type { UserRole } from '@prisma/client';
import { appConfig } from '../config/app.config';

export interface TokenUser {
  id: string;
  username: string | null;
  email: string | null;
  role: UserRole;
  totpEnabledAt: Date | null;
}

/** What a valid token proves: who it is for, and which generation it signed. */
export interface VerifiedToken {
  userId: string;
  version: number;
}

const PREFIX = 'gml';
const CHALLENGE_PREFIX = 'gmlmfa';
const CHALLENGE_TTL_SECONDS = 5 * 60;

/**
 * Minimal token auth: HMAC-signed
 * `gml.<userId>.<tokenVersion>.<exp>.<sig>` bearer tokens.
 *
 * The version is the user's `tokenVersion` at issue time. A password change or
 * a recovery bumps that column, so every token signed with an older value is
 * rejected by the guard even though its signature is still valid: there is no
 * session table to sweep.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {
    if (this.config.authSecret === 'dev-secret-change-me') {
      this.logger.warn(
        'APP_SECRET is unset — using an insecure dev default. Set APP_SECRET in production.',
      );
    }
  }

  issue(
    userId: string,
    tokenVersion: number,
  ): { token: string; expiresAt: string } {
    const exp =
      Math.floor(Date.now() / 1000) + this.config.authTokenTtlHours * 3600;
    const payload = `${userId}.${tokenVersion}.${exp}`;
    const sig = createHmac('sha256', this.config.authSecret)
      .update(payload)
      .digest('hex');
    return {
      token: `${PREFIX}.${payload}.${sig}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  /**
   * A five-minute, single-use challenge for the second login step. The
   * `gmlmfa.<userId>.<jti>.<exp>.<sig>` token names a `TotpChallenge`
   * row, which the caller claims before checking the code.
   */
  issueChallenge(userId: string, now = Date.now()): {
    token: string;
    jti: string;
    expiresAt: string;
  } {
    const jti = randomBytes(16).toString('hex');
    const exp = Math.floor(now / 1000) + CHALLENGE_TTL_SECONDS;
    const payload = `${userId}.${jti}.${exp}`;
    const sig = createHmac('sha256', this.config.authSecret)
      .update(`${CHALLENGE_PREFIX}.${payload}`)
      .digest('hex');
    return {
      token: `${CHALLENGE_PREFIX}.${payload}.${sig}`,
      jti,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  verifyChallenge(
    token: string,
  ): { userId: string; jti: string } | null {
    const parts = token.split('.');
    if (parts.length !== 5 || parts[0] !== CHALLENGE_PREFIX) return null;
    const [, userId, jti, expRaw, sig] = parts;
    const exp = Number(expRaw);
    if (!userId || !/^[0-9a-f]{32}$/.test(jti)) return null;
    if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return null;
    if (!/^[0-9a-f]{64}$/.test(sig)) return null;
    const expected = createHmac('sha256', this.config.authSecret)
      .update(`${CHALLENGE_PREFIX}.${userId}.${jti}.${expRaw}`)
      .digest();
    try {
      const actual = Buffer.from(sig, 'hex');
      if (actual.length !== expected.length) return null;
      if (!timingSafeEqual(actual, expected)) return null;
    } catch {
      return null;
    }
    return { userId, jti };
  }

  verify(token: string): VerifiedToken | null {
    const parts = token.split('.');
    if (parts.length !== 5 || parts[0] !== PREFIX) return null;
    const [, userId, versionRaw, expRaw, sig] = parts;
    const version = Number(versionRaw);
    const exp = Number(expRaw);
    if (!userId || !Number.isInteger(version) || version < 0) return null;
    if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return null;
    // Strict hex shape: Buffer.from(hex) silently drops trailing garbage.
    if (!/^[0-9a-f]{64}$/.test(sig)) return null;
    const expected = createHmac('sha256', this.config.authSecret)
      .update(`${userId}.${versionRaw}.${expRaw}`)
      .digest();
    try {
      const actual = Buffer.from(sig, 'hex');
      if (actual.length !== expected.length) return null;
      if (!timingSafeEqual(actual, expected)) return null;
    } catch {
      return null;
    }
    return { userId, version };
  }
}
