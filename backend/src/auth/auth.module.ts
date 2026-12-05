import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AdminGuard, AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { LockoutService } from './lockout.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, LockoutService, AuthGuard, AdminGuard],
  exports: [AuthService, AuthGuard, AdminGuard],
})
export class AuthModule {}
