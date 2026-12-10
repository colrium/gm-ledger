import { Module } from '@nestjs/common';
import { PuzzlesController } from './puzzles.controller';
import { PuzzlesService } from './puzzles.service';
import { ConfidenceService } from './confidence.service';

@Module({
  controllers: [PuzzlesController],
  providers: [PuzzlesService, ConfidenceService],
  exports: [PuzzlesService, ConfidenceService],
})
export class PuzzlesModule {}
