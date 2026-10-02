import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ProgressService } from './progress.service';

@ApiTags('progress')
@Controller('progress')
export class ProgressController {
  constructor(private readonly progressService: ProgressService) {}

  @Get('timeline')
  timeline(@Query('userId') userId: string, @Query('take') take?: string) {
    return this.progressService.timeline(userId, Number(take) || 90);
  }

  @Get('summary')
  summary(@Query('userId') userId: string, @Query('days') days?: string) {
    const since = new Date(Date.now() - (Number(days) || 30) * 86_400_000);
    return this.progressService.summary(userId, since);
  }
}
