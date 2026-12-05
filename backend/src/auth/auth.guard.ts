import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService, type TokenUser } from './auth.service';
import { IS_PUBLIC_KEY } from './public.decorator';
import { disabledMessage } from './disabled';

export interface AuthenticatedRequest {
  user?: TokenUser;
}

/** Global bearer guard (skipped on `@Public()` routes). Attaches `req.user`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<
      AuthenticatedRequest & { headers: Record<string, string | undefined> }
    >();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }
    const verified = this.auth.verify(header.slice('Bearer '.length).trim());
    if (!verified) throw new UnauthorizedException('Invalid or expired token');

    const user = await this.prisma.user.findUnique({
      where: { id: verified.userId },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        disabled: true,
        disabledReason: true,
        deletedAt: true,
        totpEnabledAt: true,
        tokenVersion: true,
      },
    });
    if (!user) throw new UnauthorizedException('Unknown user');
    // A password change or recovery bumps the version: old tokens stop here.
    if (user.tokenVersion !== verified.version) {
      throw new UnauthorizedException(
        'This session has ended: sign in again.',
      );
    }
    // An archived account is a delete in progress: restore it first.
    if (user.deletedAt) {
      throw new ForbiddenException('This account has been deleted.');
    }
    // A disabled account keeps its data, but no request gets past the guard.
    if (user.disabled) {
      throw new ForbiddenException(disabledMessage(user.disabledReason));
    }
    req.user = {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      totpEnabledAt: user.totpEnabledAt,
    };
    return true;
  }
}

/**
 * Admin-only routes. Runs after the global `AuthGuard`, which attaches
 * `req.user`, so this is one role check, not a second identity check.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) throw new UnauthorizedException('Not authenticated');
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException('Admins only.');
    }
    // One stolen password must not reach every admin route: with the flag
    // on, an admin without an enrolled authenticator is refused here, not
    // at login, so admins can still sign in to enroll.
    if (
      process.env.ADMIN_MFA_REQUIRED === 'true' &&
      !req.user.totpEnabledAt
    ) {
      throw new ForbiddenException(
        'Set up two-factor authentication first.',
      );
    }
    return true;
  }
}

/** Scope a requested userId to the token owner (multi-tenant guard rail). */
export function assertSelf(requestedUserId: string | undefined, req: AuthenticatedRequest) {
  if (!req.user) throw new UnauthorizedException('Not authenticated');
  if (!requestedUserId || requestedUserId !== req.user.id) {
    throw new ForbiddenException('Cross-user access is not allowed');
  }
}
