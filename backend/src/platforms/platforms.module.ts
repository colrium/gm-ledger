import { Module } from '@nestjs/common';
import { PlatformsService } from './platforms.service';
import { PlatformsController } from './platforms.controller';
import { OpeningsModule } from '../openings/openings.module';
import { ProgressModule } from '../progress/progress.module';

@Module({
  imports: [OpeningsModule, ProgressModule],
  providers: [PlatformsService],
  controllers: [PlatformsController],
  exports: [PlatformsService],
})
export class PlatformsModule {}
