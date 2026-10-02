import { Module } from '@nestjs/common';
import { OpeningsService } from './openings.service';
import { OpeningsController } from './openings.controller';

@Module({
  providers: [OpeningsService],
  controllers: [OpeningsController],
  exports: [OpeningsService],
})
export class OpeningsModule {}
