import { Module } from '@nestjs/common';
import { OpeningsService } from './openings.service';

@Module({
  providers: [OpeningsService]
})
export class OpeningsModule {}
