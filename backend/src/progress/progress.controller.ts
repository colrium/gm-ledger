import { Controller, Get, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiProperty } from '@nestjs/swagger';
import { ProgressService } from './progress.service';
import { CoachingService } from './coaching.service';
import { DashboardService } from './dashboard.service';
import { SummaryQueryDto, TimelineQueryDto } from './dto/progress.dto';
import { InsightsService } from './insights.service';
import {
  ActivityQueryDto,
  ForecastQueryDto,
  HeatmapQueryDto,
} from './insights.dto';
import { IsString } from 'class-validator';
import { assertSelf, type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

class UserQueryDto {
  @ApiProperty({ description: 'Must equal the token owner id' })
  @IsString()
  userId!: string;
}

const AUTH_ERRORS = [
  { status: 401 as const, description: 'Missing/invalid token' },
  { status: 403 as const, description: 'Cross-user access is not allowed' },
];

@ApiTags('progress')
@ApiBearerAuth('bearer')
@Controller('progress')
export class ProgressController {
  constructor(
    private readonly progressService: ProgressService,
    private readonly coaching: CoachingService,
    private readonly dashboardService: DashboardService,
    private readonly insights: InsightsService,
  ) {}

  @Get('timeline')
  @ApiOperation({ summary: 'Progress snapshots for charts' })
  @ApiResponse({ status: 200, description: 'Daily snapshots, oldest first' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  timeline(@Query() query: TimelineQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.progressService.timeline(query.userId, query.take ?? 20);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Aggregate stats over a trailing window' })
  @ApiResponse({ status: 200, description: 'Games played, average accuracy, win rate' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  summary(@Query() query: SummaryQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    const since = new Date(Date.now() - (query.days ?? 30) * 86_400_000);
    return this.progressService.summary(query.userId, since);
  }

  @Get('dashboard')
  @ApiOperation({
    summary: 'One payload for the eight progress dashboard panels',
    description:
      'Rating by time class, today\'s plan, accuracy by phase, clock usage, ' +
      'best hours, opening win rates, puzzle rating trend and recent swings. ' +
      'Derived read-only from the stored archive; cached for 60 seconds.',
  })
  @ApiResponse({ status: 200, description: 'DashboardReport' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  dashboard(@Query() query: UserQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.dashboardService.report(query.userId);
  }

  @Get('coaching')
  @ApiOperation({
    summary: 'Pattern report + prioritized suggestions (cached, read-only)',
  })
  @ApiResponse({ status: 200, description: '{ patterns, suggestions }' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  getCoaching(@Query() query: UserQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.coaching.report(query.userId);
  }

  @Get('heatmap')
  @ApiOperation({
    summary: 'Your own blunder, mistake and inaccuracy squares',
    description:
      'Counted from the destination squares of your stored analysed moves. ' +
      'The board tints with this payload; the client never builds it.',
  })
  @ApiResponse({ status: 200, description: 'HeatmapReport' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  heatmap(@Query() query: HeatmapQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.insights.heatmap(query.userId, query.take ?? 60);
  }

  @Get('forecast')
  @ApiOperation({
    summary: 'Rating trend and the projected date for a target rating',
    description:
      'Least-squares fit over stored rating snapshots. No date is offered ' +
      'when the trend is flat, negative or too short.',
  })
  @ApiResponse({ status: 200, description: 'RatingForecast' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  forecast(@Query() query: ForecastQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.insights.forecast(query.userId, query.target ?? 1400);
  }

  @Get('activity')
  @ApiOperation({
    summary: 'Daily training activity and the current streak',
    description:
      'Games, analyses, solved puzzles, reviews, book lines and endgame ' +
      'attempts per local day. This feeds the streak heatmap.',
  })
  @ApiResponse({ status: 200, description: 'ActivityReport' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  activity(@Query() query: ActivityQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.insights.activity(query.userId);
  }

  @Get('weekly')
  @ApiOperation({
    summary: 'Measured facts for the last seven days',
    description:
      'Games, results, accuracy, training counts, rating movement and the ' +
      'streak. The weekly share card renders only these fields.',
  })
  @ApiResponse({ status: 200, description: 'WeeklyReport' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  weekly(@Query() query: UserQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.insights.weekly(query.userId);
  }

  @Post('backfill')
  @ApiOperation({
    summary: 'Rebuild daily snapshots from each game\'s playedAt (idempotent)',
  })
  @ApiResponse({ status: 201, description: '{ days } — one row per UTC day with games' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  backfill(@Query() query: UserQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.progressService.backfillSnapshots(query.userId);
  }

  @Post('snapshot')
  @ApiOperation({
    summary: "Record today's snapshot now (no-op if nothing was played today)",
  })
  @ApiResponse({
    status: 201,
    description: 'Upserted ProgressSnapshot, or empty when the day has no games',
  })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  snapshot(@Query() query: UserQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.progressService.recordSnapshotForUser(query.userId);
  }
}
