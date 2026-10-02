import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

class LoginDto {
  @ApiProperty({ example: 'player@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  name?: string;
}

class LoginResponseDto {
  @ApiProperty()
  user!: { id: string; email: string | null };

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

  /**
   * Email login (dev-grade, no password): upserts the user by email and
   * returns a bearer token for the remaining endpoints.
   */
  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Log in with email, receive a bearer token' })
  @ApiResponse({ status: 201, description: 'Token issued', type: LoginResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid email', type: ErrorEnvelopeDto })
  async login(@Body() dto: LoginDto) {
    const email = dto.email.toLowerCase();
    const user = await this.prisma.user.upsert({
      where: { email },
      create: { email, name: dto.name },
      update: { ...(dto.name ? { name: dto.name } : {}) },
    });
    return { user: { id: user.id, email: user.email }, ...this.auth.issue(user.id) };
  }
}
