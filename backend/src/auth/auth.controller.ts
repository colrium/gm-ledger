import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';

class LoginDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  name?: string;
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
