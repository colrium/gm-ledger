import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AdminGuard, AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { LockoutService } from './lockout.service';
import { TwoFactorService } from './two-factor.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    LockoutService,
    TwoFactorService,
    AuthGuard,
    AdminGuard,
  ],
  exports: [AuthService, AuthGuard, AdminGuard],
})
export class AuthModule {}
