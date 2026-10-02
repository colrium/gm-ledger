import { Controller, Get, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiProperty } from '@nestjs/swagger';
import { ProgressService } from './progress.service';
import { PatternsService } from './patterns.service';
import { SuggestionsService } from './suggestions.service';
import { SummaryQueryDto, TimelineQueryDto } from './dto/progress.dto';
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
    private readonly patterns: PatternsService,
    private readonly suggestions: SuggestionsService,
  ) {}

  @Get('timeline')
  @ApiOperation({ summary: 'Progress snapshots for charts' })
  @ApiResponse({ status: 200, description: 'Daily snapshots, oldest first' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  timeline(@Query() query: TimelineQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.progressService.timeline(query.userId, query.take ?? 90);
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

  @Get('patterns')
  @ApiOperation({ summary: 'Blunder squares, phase profile, opening table' })
  @ApiResponse({ status: 200, description: 'Pattern report for the dashboard' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  getPatterns(@Query() query: UserQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.patterns.report(query.userId);
  }

  @Get('suggestions')
  @ApiOperation({ summary: 'Prioritized coaching suggestions (top ones seeded as goals)' })
  @ApiResponse({ status: 200, description: '{ suggestions, seeded }' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  getSuggestions(@Query() query: UserQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.suggestions.suggest(query.userId);
  }

  @Post('snapshot')
  @ApiOperation({ summary: "Record today's snapshot now (e.g. after a sync)" })
  @ApiResponse({ status: 201, description: 'Upserted ProgressSnapshot' })
  @ApiResponse({ status: 401, description: AUTH_ERRORS[0].description, type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: AUTH_ERRORS[1].description, type: ErrorEnvelopeDto })
  snapshot(@Query() query: UserQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.progressService.recordSnapshotForUser(query.userId);
  }
}
