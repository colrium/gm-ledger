import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { disabledMessage } from './disabled';
import { verifyPassword } from './password';
import { createRecoveryCode, hashRecoveryCode } from './recovery';
import { decryptSecret, encryptSecret } from './secret-box';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './totp';

/** The user fields a signed-in session needs. */
export interface SignedInUser {
  id: string;
  username: string | null;
  email: string | null;
  name: string | null;
  timezone: string;
  role: 'USER' | 'ADMIN';
  tokenVersion: number;
}

const SESSION_USER_SELECT = {
  id: true,
  username: true,
  email: true,
  name: true,
  timezone: true,
  role: true,
  tokenVersion: true,
  disabled: true,
  disabledReason: true,
  deletedAt: true,
  totpEnabledAt: true,
  totpSecret: true,
  totpLastStep: true,
} as const;

/** How many one-time recovery codes a confirmation issues. */
export const RECOVERY_CODE_COUNT = 10;

/**
 * TOTP two-factor for admins. The secret is encrypted with AES-256-GCM
 * under `TOTP_SECRET_KEY` (env only), never logged or echoed after the
 * enrollment response. A login challenge is five minutes and single use;
 * a code cannot be replayed in the same step, and a recovery code is
 * claimed once.
 */
@Injectable()
export class TwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  /** Start enrollment: one secret returned once, stored encrypted. */
  async start(
    userId: string,
  ): Promise<{ secret: string; otpauthUrl: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, totpEnabledAt: true },
    });
    if (!user) throw new NotFoundException(`User ${userId} not found`);
    if (user.totpEnabledAt) {
      throw new BadRequestException('Two-factor authentication is already on.');
    }
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecret: encryptSecret(secret), totpLastStep: null },
    });
    return {
      secret,
      otpauthUrl: otpauthUrl(secret, user.username ?? userId),
    };
  }

  /** Confirm enrollment and return ten one-time recovery codes once. */
  async confirm(
    userId: string,
    code: string,
  ): Promise<{ recoveryCodes: string[] }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpEnabledAt: true, totpSecret: true },
    });
    if (!user) throw new NotFoundException(`User ${userId} not found`);
    if (user.totpEnabledAt) {
      throw new BadRequestException('Two-factor authentication is already on.');
    }
    if (!user.totpSecret) {
      throw new BadRequestException('Start two-factor authentication first.');
    }
    if (verifyTotp(decryptSecret(user.totpSecret), code) === null) {
      throw new UnauthorizedException('That code is invalid.');
    }

    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
      createRecoveryCode(),
    );
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { totpEnabledAt: new Date(), totpLastStep: null },
      }),
      this.prisma.totpRecoveryCode.deleteMany({ where: { userId } }),
      this.prisma.totpRecoveryCode.createMany({
        data: codes.map((value) => ({
          userId,
          codeHash: hashRecoveryCode(value),
        })),
      }),
    ]);
    return { recoveryCodes: codes };
  }

  /** Turn 2FA off with the password plus a TOTP or recovery code. */
  async disable(
    userId: string,
    password: string,
    code: string,
  ): Promise<{ enabled: false }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        passwordHash: true,
        totpEnabledAt: true,
        totpSecret: true,
        totpLastStep: true,
      },
    });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Wrong password.');
    }
    if (!user.totpEnabledAt || !user.totpSecret) {
      throw new BadRequestException('Two-factor authentication is off.');
    }
    const consumed = await this.consumeCode(
      userId,
      user.totpSecret,
      code,
      user.totpLastStep,
    );
    if (!consumed) throw new UnauthorizedException('That code is invalid.');

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          totpSecret: null,
          totpEnabledAt: null,
          totpLastStep: null,
        },
      }),
      this.prisma.totpRecoveryCode.deleteMany({ where: { userId } }),
    ]);
    return { enabled: false };
  }

  /** The second login step: a single-use challenge for an enrolled user. */
  async beginLogin(
    userId: string,
  ): Promise<{ mfaRequired: true; challengeToken: string }> {
    await this.prisma.totpChallenge.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    const challenge = this.auth.issueChallenge(userId);
    await this.prisma.totpChallenge.create({
      data: {
        id: challenge.jti,
        userId,
        expiresAt: new Date(challenge.expiresAt),
      },
    });
    return { mfaRequired: true, challengeToken: challenge.token };
  }

  /** Complete the login with a TOTP code or a one-time recovery code. */
  async completeLogin(
    challengeToken: string,
    code: string,
  ): Promise<SignedInUser> {
    const verified = this.auth.verifyChallenge(challengeToken);
    if (!verified) {
      throw new UnauthorizedException(
        'That challenge has expired: sign in again.',
      );
    }
    const claimed = await this.prisma.totpChallenge.updateMany({
      where: {
        id: verified.jti,
        userId: verified.userId,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new UnauthorizedException(
        'That challenge has expired: sign in again.',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: verified.userId },
      select: SESSION_USER_SELECT,
    });
    if (!user) {
      throw new UnauthorizedException(
        'That challenge has expired: sign in again.',
      );
    }
    if (user.deletedAt) {
      throw new ForbiddenException('This account has been deleted.');
    }
    if (user.disabled) {
      throw new ForbiddenException(disabledMessage(user.disabledReason));
    }
    if (!user.totpSecret || !user.totpEnabledAt) {
      throw new UnauthorizedException('That code is invalid.');
    }
    const consumed = await this.consumeCode(
      user.id,
      user.totpSecret,
      code,
      user.totpLastStep,
    );
    if (!consumed) throw new UnauthorizedException('That code is invalid.');

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
      timezone: user.timezone,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
  }

  /** A TOTP code (advancing the replay step) or a one-time recovery code. */
  private async consumeCode(
    userId: string,
    encrypted: string,
    code: string,
    lastStep: number | null,
  ): Promise<boolean> {
    const step = verifyTotp(decryptSecret(encrypted), code, Date.now(), lastStep);
    if (step !== null) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { totpLastStep: step },
      });
      return true;
    }
    const claimed = await this.prisma.totpRecoveryCode.updateMany({
      where: { userId, codeHash: hashRecoveryCode(code), usedAt: null },
      data: { usedAt: new Date() },
    });
    return claimed.count === 1;
  }
}
