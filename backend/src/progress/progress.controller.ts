import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ProgressService } from './progress.service';
import { SummaryQueryDto, TimelineQueryDto } from './dto/progress.dto';

@ApiTags('progress')
@Controller('progress')
export class ProgressController {
  constructor(private readonly progressService: ProgressService) {}

  @Get('timeline')
  timeline(@Query() query: TimelineQueryDto) {
    return this.progressService.timeline(query.userId, query.take ?? 90);
  }

  @Get('summary')
  summary(@Query() query: SummaryQueryDto) {
    const since = new Date(Date.now() - (query.days ?? 30) * 86_400_000);
    return this.progressService.summary(query.userId, since);
  }
}
