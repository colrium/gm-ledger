import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { appConfig } from '../config/app.config';

export interface TokenUser {
  id: string;
  email: string | null;
}

const PREFIX = 'gml';

/**
 * Minimal token auth: HMAC-signed `gml.<userId>.<exp>.<sig>` bearer tokens.
 * Issued by email login (`POST /api/auth/login`); no passwords, no OAuth
 * round-trips — sufficient for a single-user coaching API behind the
 * frontend. Rotate via APP_SECRET; tokens carry an expiry (`exp` seconds).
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

  issue(userId: string): { token: string; expiresAt: string } {
    const exp =
      Math.floor(Date.now() / 1000) + this.config.authTokenTtlHours * 3600;
    const payload = `${userId}.${exp}`;
    const sig = createHmac('sha256', this.config.authSecret)
      .update(payload)
      .digest('hex');
    return {
      token: `${PREFIX}.${payload}.${sig}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  verify(token: string): { userId: string } | null {
    const parts = token.split('.');
    if (parts.length !== 4 || parts[0] !== PREFIX) return null;
    const [, userId, expRaw, sig] = parts;
    const exp = Number(expRaw);
    if (!userId || !Number.isFinite(exp) || exp * 1000 < Date.now()) return null;
    // Strict hex shape: Buffer.from(hex) silently drops trailing garbage.
    if (!/^[0-9a-f]{64}$/.test(sig)) return null;
    const expected = createHmac('sha256', this.config.authSecret)
      .update(`${userId}.${expRaw}`)
      .digest();
    try {
      const actual = Buffer.from(sig, 'hex');
      if (actual.length !== expected.length) return null;
      if (!timingSafeEqual(actual, expected)) return null;
    } catch {
      return null;
    }
    return { userId };
  }
}
