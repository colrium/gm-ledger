import {
  BadRequestException,
  Get,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Patch,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiProperty,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { hashPassword, verifyPassword } from './password';
import { Public } from './public.decorator';
import type { AuthenticatedRequest } from './auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import { disabledMessage } from './disabled';
import { LockoutService } from './lockout.service';
import { TwoFactorService } from './two-factor.service';
import {
  createRecoveryCode,
  hashRecoveryCode,
  RECOVERY_CODE_PATTERN,
  RECOVERY_CODE_TTL_MS,
} from './recovery';

// Case-insensitive input; stored lowercased (see normalizeUsername).
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{2,31}$/i;

/** Usernames are case-insensitive: they are stored and looked up lowercased. */
function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

class RegisterDto {
  @ApiProperty({ example: 'club-player', minLength: 3, maxLength: 32 })
  @IsString()
  @Matches(USERNAME_PATTERN, {
    message:
      'Username must be 3–32 characters: letters, digits, dot, dash or underscore.',
  })
  username!: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters.' })
  @MaxLength(128)
  password!: string;

  @ApiProperty({ required: false, example: 'player@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiProperty({
    required: false,
    description: 'Required when REGISTRATION_MODE=invite',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  invite?: string;
}

class LoginDto {
  @ApiProperty({ example: 'club-player' })
  @IsString()
  @MinLength(1)
  username!: string;

  @ApiProperty({ minLength: 1 })
  @IsString()
  @MinLength(1)
  password!: string;
}

class CurrentUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ nullable: true })
  username!: string | null;

  @ApiProperty({ nullable: true })
  email!: string | null;

  @ApiProperty({ enum: ['USER', 'ADMIN'] })
  role!: 'USER' | 'ADMIN';

  @ApiProperty({ description: 'True once a TOTP secret is confirmed' })
  totpEnabled!: boolean;
}

class AuthConfigDto {
  @ApiProperty({ enum: ['open', 'invite'] })
  registrationMode!: 'open' | 'invite';

  @ApiProperty({
    description: 'Admins must enroll a second factor before /api/admin/*',
  })
  adminMfaRequired!: boolean;
}

class AuthUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ nullable: true })
  username!: string | null;

  @ApiProperty({ nullable: true })
  email!: string | null;

  @ApiProperty({ nullable: true })
  name!: string | null;

  @ApiProperty({ description: 'IANA timezone used for local-day bucketing' })
  timezone!: string;

  @ApiProperty({ enum: ['USER', 'ADMIN'], description: 'ADMIN manages users' })
  role!: 'USER' | 'ADMIN';
}

/** The columns a session response needs; every write selects these. */
type SessionUser = {
  id: string;
  username: string | null;
  email: string | null;
  name: string | null;
  timezone: string;
  role: 'USER' | 'ADMIN';
  tokenVersion: number;
};

const SESSION_SELECT = {
  id: true,
  username: true,
  email: true,
  name: true,
  timezone: true,
  role: true,
  tokenVersion: true,
} as const;

class ProfileDto {
  @ApiProperty({ required: false, maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiProperty({ required: false, example: 'player@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;
}

class PasswordDto {
  @ApiProperty({ minLength: 1 })
  @IsString()
  @MinLength(1)
  currentPassword!: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters.' })
  @MaxLength(128)
  newPassword!: string;
}

class RecoverDto {
  @ApiProperty({ example: 'club-player' })
  @IsString()
  @MinLength(1)
  username!: string;

  @ApiProperty({ example: 'K7M2QP4XZR' })
  @IsString()
  @Matches(RECOVERY_CODE_PATTERN, {
    message: 'Recovery codes are 10 letters and digits.',
  })
  code!: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters.' })
  @MaxLength(128)
  newPassword!: string;
}

class CodeDto {
  @ApiProperty({ example: '123456', minLength: 6, maxLength: 10 })
  @IsString()
  @MinLength(6)
  @MaxLength(10)
  code!: string;
}

class DisableTwoFactorDto extends CodeDto {
  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

class LoginTotpDto extends CodeDto {
  @ApiProperty({ description: 'The `challengeToken` from the password step' })
  @IsString()
  @MinLength(20)
  @MaxLength(512)
  challengeToken!: string;
}

class TwoFactorStartDto {
  @ApiProperty({ description: 'Shown once: the base32 secret' })
  secret!: string;

  @ApiProperty({ description: 'Authenticator app URL (otpauth://totp/…)' })
  otpauthUrl!: string;
}

class TwoFactorConfirmDto {
  @ApiProperty({ type: [String], description: 'Shown once; single use each' })
  recoveryCodes!: string[];
}

class LoginChallengeDto {
  @ApiProperty({ example: true })
  mfaRequired!: true;

  @ApiProperty({ description: 'Valid for 5 minutes and one use' })
  challengeToken!: string;
}

class TimezoneDto {
  @ApiProperty({ example: 'Africa/Nairobi', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  timezone!: string;
}

/** True when `zone` is an IANA name this runtime understands. */
function isValidTimezone(zone: string): boolean {
  if (!zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

class AuthResponseDto {
  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;

  @ApiProperty({ description: 'Use as `Authorization: Bearer <token>`' })
  token!: string;

  @ApiProperty()
  expiresAt!: string;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly lockout: LockoutService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  /** Create an account with a username + password and return a bearer token. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register with a username and password' })
  @ApiResponse({ status: 201, description: 'Account created, token issued', type: AuthResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid username/password, or a used or missing invite', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 409, description: 'Username already taken', type: ErrorEnvelopeDto })
  async register(@Body() dto: RegisterDto) {
    const username = normalizeUsername(dto.username);
    const inviteOnly =
      (process.env.REGISTRATION_MODE ?? 'open') === 'invite';
    if (inviteOnly && !dto.invite?.trim()) {
      throw new BadRequestException('This server is invite only.');
    }
    const data = {
      username,
      passwordHash: hashPassword(dto.password),
      email: dto.email?.toLowerCase() ?? null,
      name: dto.name,
    };
    try {
      // The claim and the create share a transaction: a duplicate username
      // rolls the claim back, and a used code never creates an account.
      const user = inviteOnly
        ? await this.prisma.$transaction(async (tx) => {
            const code = dto.invite!.trim().toUpperCase();
            const claimed = await tx.invite.updateMany({
              where: { code, usedAt: null },
              data: { usedAt: new Date() },
            });
            if (claimed.count !== 1) {
              throw new BadRequestException(
                'That invite code is invalid or already used.',
              );
            }
            const created = await tx.user.create({ data });
            await tx.invite.update({
              where: { code },
              data: { usedById: created.id },
            });
            return created;
          })
        : await this.prisma.user.create({ data });
      return this.session(user);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        // Report the unique field that collided (email or username).
        const target = String(err.meta?.target ?? '');
        throw new ConflictException(
          target.includes('email')
            ? 'That email is already in use.'
            : 'That username is already taken.',
        );
      }
      throw err;
    }
  }

  /**
   * Username + password login. One error message for unknown user and wrong
   * password, so the endpoint does not reveal which usernames exist.
   */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @ApiOperation({ summary: 'Log in with username and password, receive a bearer token' })
  @ApiResponse({ status: 201, description: 'Token issued', type: AuthResponseDto })
  @ApiResponse({ status: 400, description: 'Missing username or password', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Wrong username or password', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 201, description: '2FA enrolled: MFA challenge instead of a session', type: LoginChallengeDto })
  @ApiResponse({ status: 403, description: 'Disabled account (the reason is included)', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Too many failed attempts for this username', type: ErrorEnvelopeDto })
  async login(@Body() dto: LoginDto) {
    const username = normalizeUsername(dto.username);
    // Before the password check: a locked username learns nothing from a
    // wrong password, an unknown username or a real one.
    await this.lockout.assertUnlocked(username);
    const user = await this.prisma.user.findUnique({
      where: { username },
    });
    if (!user || !verifyPassword(dto.password, user.passwordHash)) {
      await this.lockout.fail(username);
      throw new UnauthorizedException('Wrong username or password.');
    }
    // A correct password clears the failures even when the account is
    // disabled, so a re-enabled account starts from zero.
    await this.lockout.clear(username);
    // Checked after the password: a wrong password never confirms the state.
    if (user.deletedAt) {
      throw new ForbiddenException('This account has been deleted.');
    }
    if (user.disabled) {
      throw new ForbiddenException(disabledMessage(user.disabledReason));
    }
    // An enrolled user is asked for a code before any session is issued;
    // the challenge is five minutes and single use.
    if (user.totpEnabledAt) {
      return this.twoFactor.beginLogin(user.id);
    }
    // A support-relevant fact for the admin detail; written only on a
    // successful sign-in.
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return this.session(user);
  }

  /** The second login step: a TOTP code or a one-time recovery code. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login/totp')
  @ApiOperation({ summary: 'Finish an MFA login with a TOTP or recovery code' })
  @ApiResponse({ status: 201, description: 'Token issued', type: AuthResponseDto })
  @ApiResponse({ status: 400, description: 'Missing code', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Wrong code, used code or expired challenge', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Disabled or archived account', type: ErrorEnvelopeDto })
  async loginTotp(@Body() dto: LoginTotpDto) {
    const user = await this.twoFactor.completeLogin(
      dto.challengeToken,
      dto.code,
    );
    return this.session(user);
  }

  /** Start TOTP enrollment; the secret and otpauth URL are shown once. */
  @Post('2fa/start')
  @ApiOperation({ summary: 'Start TOTP enrollment (secret shown once)' })
  @ApiResponse({ status: 201, description: '{ secret, otpauthUrl }', type: TwoFactorStartDto })
  @ApiResponse({ status: 400, description: 'Already enrolled', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  startTwoFactor(@Req() req: AuthenticatedRequest) {
    return this.twoFactor.start(req.user!.id);
  }

  /** Confirm enrollment with the first code; recovery codes shown once. */
  @Post('2fa/confirm')
  @ApiOperation({ summary: 'Confirm TOTP and issue ten recovery codes once' })
  @ApiResponse({ status: 201, description: '{ recoveryCodes }', type: TwoFactorConfirmDto })
  @ApiResponse({ status: 400, description: 'No enrollment in progress', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Wrong code', type: ErrorEnvelopeDto })
  confirmTwoFactor(
    @Body() dto: CodeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.twoFactor.confirm(req.user!.id, dto.code);
  }

  /** Turn 2FA off with the password plus a TOTP or recovery code. */
  @Post('2fa/disable')
  @ApiOperation({ summary: 'Disable TOTP two-factor with the password' })
  @ApiResponse({ status: 201, description: '{ enabled: false }' })
  @ApiResponse({ status: 400, description: '2FA is off', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Wrong password or code', type: ErrorEnvelopeDto })
  disableTwoFactor(
    @Body() dto: DisableTwoFactorDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.twoFactor.disable(req.user!.id, dto.password, dto.code);
  }

  /**
   * The signed-in account as the server sees it. A disabled or archived
   * account gets the same 403 the guard gives every request, with the
   * reason, which is how the account panel shows that state.
   */
  @Get('me')
  @ApiOperation({ summary: 'The signed-in user as the server sees it' })
  @ApiResponse({ status: 200, description: 'The current user', type: CurrentUserDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Disabled or archived account', type: ErrorEnvelopeDto })
  me(@Req() req: AuthenticatedRequest): CurrentUserDto {
    return {
      id: req.user!.id,
      username: req.user!.username,
      email: req.user!.email,
      role: req.user!.role,
      totpEnabled: Boolean(req.user!.totpEnabledAt),
    };
  }

  /**
   * Public settings the forms need before sign-in: whether registration
   * requires an invite, and whether admins must enroll a second factor.
   * They are environment policy, not per-user data, so no token is read.
   */
  @Public()
  @Get('config')
  @ApiOperation({ summary: 'Public registration and MFA policy' })
  @ApiResponse({ status: 200, description: 'The policy flags', type: AuthConfigDto })
  config(): AuthConfigDto {
    return {
      registrationMode:
        process.env.REGISTRATION_MODE === 'invite' ? 'invite' : 'open',
      adminMfaRequired: process.env.ADMIN_MFA_REQUIRED === 'true',
    };
  }

  /** The response shape every sign-in path shares: user plus a fresh token. */
  private session(user: SessionUser) {
    return {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        name: user.name,
        timezone: user.timezone,
        role: user.role,
      },
      ...this.auth.issue(user.id, user.tokenVersion),
    };
  }

  /**
   * Store the caller's IANA timezone. Snapshots bucket by the player's local
   * day and the tilt detector uses local hours, so the browser sends this once
   * per signed-in session; an unknown zone is refused rather than guessed.
   */
  @Patch('timezone')
  @ApiOperation({ summary: "Store the caller's IANA timezone" })
  @ApiResponse({ status: 200, description: '{ timezone }' })
  @ApiResponse({ status: 400, description: 'Not an IANA timezone', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  async updateTimezone(
    @Body() dto: TimezoneDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ timezone: string }> {
    const zone = dto.timezone.trim();
    if (!isValidTimezone(zone)) {
      throw new BadRequestException(
        'timezone must be an IANA name such as Africa/Nairobi',
      );
    }
    return this.prisma.user.update({
      where: { id: req.user!.id },
      data: { timezone: zone },
      select: { timezone: true },
    });
  }

  /**
   * Correct the caller's own profile. The username is the login handle and the
   * recovery key, so it is deliberately not editable here; the display name
   * and the contact email are.
   */
  @Patch('profile')
  @ApiOperation({ summary: "Update the caller's display name or email" })
  @ApiResponse({ status: 200, description: 'The updated user', type: AuthUserDto })
  @ApiResponse({ status: 400, description: 'Nothing to update', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 409, description: 'Email already in use', type: ErrorEnvelopeDto })
  async updateProfile(
    @Body() dto: ProfileDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<AuthUserDto> {
    const data: { name?: string | null; email?: string } = {};
    if (dto.name !== undefined) data.name = dto.name.trim() || null;
    if (dto.email !== undefined) data.email = dto.email.trim().toLowerCase();
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Send a name or an email to update.');
    }
    try {
      return await this.prisma.user.update({
        where: { id: req.user!.id },
        data,
        select: { id: true, username: true, email: true, name: true, timezone: true, role: true },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException('That email is already in use.');
      }
      throw err;
    }
  }

  /**
   * Change the password of the signed-in user. The current password is checked
   * first, then the token version is bumped: every other session ends, and the
   * caller receives a token for the new version so they stay signed in.
   */
  @Patch('password')
  @ApiOperation({ summary: "Change the caller's password" })
  @ApiResponse({ status: 200, description: 'Password stored, fresh session issued', type: AuthResponseDto })
  @ApiResponse({ status: 400, description: 'Current password is wrong', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  async changePassword(
    @Body() dto: PasswordDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { ...SESSION_SELECT, passwordHash: true },
    });
    if (!user) throw new UnauthorizedException('Unknown user');
    if (!verifyPassword(dto.currentPassword, user.passwordHash)) {
      throw new BadRequestException('Current password is incorrect.');
    }
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(dto.newPassword),
        tokenVersion: { increment: 1 },
      },
      select: SESSION_SELECT,
    });
    return this.session(updated);
  }

  /**
   * Issue a single-use recovery code for the signed-in user. It is returned
   * once, only its hash is stored, and issuing a new one burns the previous
   * unused code so an old slip of paper cannot be redeemed later.
   */
  @Post('recovery-code')
  @ApiOperation({ summary: 'Issue a single-use account recovery code' })
  @ApiResponse({ status: 201, description: '{ code, expiresAt }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  async issueRecoveryCode(@Req() req: AuthenticatedRequest) {
    const userId = req.user!.id;
    const now = new Date();
    await this.prisma.passwordRecovery.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    });
    const code = createRecoveryCode();
    const expiresAt = new Date(now.getTime() + RECOVERY_CODE_TTL_MS);
    await this.prisma.passwordRecovery.create({
      data: { userId, codeHash: hashRecoveryCode(code), expiresAt },
    });
    return { code, expiresAt: expiresAt.toISOString() };
  }

  /**
   * Redeem a recovery code for a new password. Public by design: the browser
   * that forgot the password has no session. The code is claimed atomically,
   * so two requests cannot reset the same account twice, and the response is
   * one generic error for an unknown user, a wrong code and a used code.
   */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('recover')
  @ApiOperation({ summary: 'Set a new password with a recovery code' })
  @ApiResponse({ status: 201, description: 'Password reset, session issued', type: AuthResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid code or weak password', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Code invalid, expired or already used', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Too many failed attempts for this username', type: ErrorEnvelopeDto })
  async recover(@Body() dto: RecoverDto) {
    const username = normalizeUsername(dto.username);
    // A wrong or used code counts toward the same lock as a password.
    await this.lockout.assertUnlocked(username);
    const invalid = new UnauthorizedException(
      'That recovery code is invalid or has expired.',
    );
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });
    if (!user) {
      await this.lockout.fail(username);
      throw invalid;
    }

    const now = new Date();
    const recovery = await this.prisma.passwordRecovery.findFirst({
      where: {
        userId: user.id,
        codeHash: hashRecoveryCode(dto.code),
        usedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (!recovery) {
      await this.lockout.fail(username);
      throw invalid;
    }

    // Claiming first means only one request can reset with this code, even if
    // two arrive together; a failed write after this burns the code safely.
    const claimed = await this.prisma.passwordRecovery.updateMany({
      where: { id: recovery.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) {
      await this.lockout.fail(username);
      throw invalid;
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(dto.newPassword),
        tokenVersion: { increment: 1 },
      },
      select: SESSION_SELECT,
    });
    await this.lockout.clear(username);
    return this.session(updated);
  }
}
