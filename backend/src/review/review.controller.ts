import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  ReviewService,
  type DueReviewQueue,
  type ReviewAttemptOutcome,
} from './review.service';
import { DueReviewQueryDto, ReviewAttemptDto } from './dto/review.dto';
import type { ReviewHint } from './review-hint';
import type { AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('review')
@ApiBearerAuth('bearer')
@Controller('review')
export class ReviewController {
  constructor(private readonly review: ReviewService) {}

  @Get('due')
  @ApiOperation({
    summary: 'Cards due now, plus the number waiting (answer withheld)',
    description:
      'Positions from the player\'s own analysed mistakes. `bestMove` and ' +
      '`pv` are never part of this payload; they are revealed by an attempt.',
  })
  @ApiResponse({ status: 200, description: '{ data, total }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  due(@Query() query: DueReviewQueryDto, @Req() req: AuthenticatedRequest): Promise<DueReviewQueue> {
    return this.review.due(req.user!.id, query.take ?? 20);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post(':id/attempt')
  @ApiOperation({
    summary: 'Judge a move for a card and reschedule it',
    description:
      'The stored engine move passes. Another legal move passes when its ' +
      'cached evaluation is within 30cp of the stored move\'s. A pass ' +
      'multiplies the interval; a fail resets it to one day.',
  })
  @ApiResponse({ status: 201, description: '{ correct, expected, pv, interval, ease, lapses, reps, dueAt }' })
  @ApiResponse({ status: 400, description: 'Wrong position or illegal move', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Card belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Card not found', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 503, description: 'Engine unavailable', type: ErrorEnvelopeDto })
  attempt(
    @Param('id') id: string,
    @Body() dto: ReviewAttemptDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<ReviewAttemptOutcome> {
    return this.review.attempt(req.user!.id, id, {
      fen: dto.fen,
      move: dto.move,
    });
  }

  @Post(':id/hint')
  @ApiOperation({
    summary: 'Reveal the next hint level for a card',
    description:
      'Level 1 names the piece and its source square, level 2 the ' +
      'destination. No full move is returned, and the level resets on every ' +
      'attempt.',
  })
  @ApiResponse({ status: 201, description: '{ level, text, square }' })
  @ApiResponse({ status: 400, description: 'No further hints', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Card belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Card not found', type: ErrorEnvelopeDto })
  hint(@Param('id') id: string, @Req() req: AuthenticatedRequest): Promise<ReviewHint> {
    return this.review.hint(req.user!.id, id);
  }
}
