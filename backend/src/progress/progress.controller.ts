import { Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ProgressService } from './progress.service';
import { PatternsService } from './patterns.service';
import { SuggestionsService } from './suggestions.service';
import { SummaryQueryDto, TimelineQueryDto } from './dto/progress.dto';
import { IsString } from 'class-validator';

class UserQueryDto {
  @IsString()
  userId!: string;
}

@ApiTags('progress')
@Controller('progress')
export class ProgressController {
  constructor(
    private readonly progressService: ProgressService,
    private readonly patterns: PatternsService,
    private readonly suggestions: SuggestionsService,
  ) {}

  @Get('timeline')
  timeline(@Query() query: TimelineQueryDto) {
    return this.progressService.timeline(query.userId, query.take ?? 90);
  }

  @Get('summary')
  summary(@Query() query: SummaryQueryDto) {
    const since = new Date(Date.now() - (query.days ?? 30) * 86_400_000);
    return this.progressService.summary(query.userId, since);
  }

  /** Pattern report: blunder squares, phase profile, opening table. */
  @Get('patterns')
  getPatterns(@Query() query: UserQueryDto) {
    return this.patterns.report(query.userId);
  }

  /** Prioritized suggestions (top actionable ones seeded as goals). */
  @Get('suggestions')
  getSuggestions(@Query() query: UserQueryDto) {
    return this.suggestions.suggest(query.userId);
  }

  /** Record today's snapshot now (e.g. right after a platform sync). */
  @Post('snapshot')
  snapshot(@Query() query: UserQueryDto) {
    return this.progressService.recordSnapshotForUser(query.userId);
  }
}
