import { Module } from '@nestjs/common';
import { PlatformsModule } from '../platforms/platforms.module';
import { ScoutingController } from './scouting.controller';
import { ScoutingService } from './scouting.service';

@Module({
  imports: [PlatformsModule],
  controllers: [ScoutingController],
  providers: [ScoutingService],
  exports: [ScoutingService],
})
export class ScoutingModule {}
