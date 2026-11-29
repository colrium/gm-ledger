import {
  Body,
  ConflictException,
  Controller,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiProperty,
} from '@nestjs/swagger';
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
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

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

class AuthUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ nullable: true })
  username!: string | null;

  @ApiProperty({ nullable: true })
  email!: string | null;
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
  ) {}

  /** Create an account with a username + password and return a bearer token. */
  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register with a username and password' })
  @ApiResponse({ status: 201, description: 'Account created, token issued', type: AuthResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid username or password', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 409, description: 'Username already taken', type: ErrorEnvelopeDto })
  async register(@Body() dto: RegisterDto) {
    const username = normalizeUsername(dto.username);
    try {
      const user = await this.prisma.user.create({
        data: {
          username,
          passwordHash: hashPassword(dto.password),
          email: dto.email?.toLowerCase() ?? null,
          name: dto.name,
        },
      });
      return {
        user: { id: user.id, username: user.username, email: user.email },
        ...this.auth.issue(user.id),
      };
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
  @Post('login')
  @ApiOperation({ summary: 'Log in with username and password, receive a bearer token' })
  @ApiResponse({ status: 201, description: 'Token issued', type: AuthResponseDto })
  @ApiResponse({ status: 400, description: 'Missing username or password', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Wrong username or password', type: ErrorEnvelopeDto })
  async login(@Body() dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { username: normalizeUsername(dto.username) },
    });
    if (!user || !verifyPassword(dto.password, user.passwordHash)) {
      throw new UnauthorizedException('Wrong username or password.');
    }
    return {
      user: { id: user.id, username: user.username, email: user.email },
      ...this.auth.issue(user.id),
    };
  }
}
