import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TrainingService } from './training.service';
import {
  BookOpeningAttemptDto,
  BookOpeningFamilyQueryDto,
  BookOpeningListQueryDto,
  BookOpeningNextQueryDto,
  BookOpeningReviewDto,
  BookOpeningWalkthroughQueryDto,
} from './dto/training.dto';
import type { AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('training')
@ApiBearerAuth('bearer')
@Controller('training')
export class TrainingController {
  constructor(private readonly training: TrainingService) {}

  @Get('session')
  @ApiOperation({
    summary: 'Today\'s mixed session: review, book, puzzle and endgame',
    description:
      'Counts only what the tables say is waiting. The client runs the timer; ' +
      'the server supplies the plan, never progress.',
  })
  @ApiResponse({ status: 200, description: 'DailySession' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  session(@Req() req: AuthenticatedRequest) {
    return this.training.dailySession(req.user!.id);
  }

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get('book-openings')
  @ApiOperation({
    summary: 'Book openings you can choose from',
    description:
      'Lines with a move for the colour, filtered by a name or ECO search. ' +
      'Defaults to the first 20; a thin result is topped up with close names ' +
      'when the query looks misspelled (`approximate` says so).',
  })
  @ApiResponse({ status: 200, description: '{ items, truncated, approximate }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  openings(@Query() query: BookOpeningListQueryDto) {
    return this.training.openings(query.color ?? 'w', query.q, query.limit);
  }

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get('book-openings/families')
  @ApiOperation({
    summary: 'Opening families with line counts',
    description:
      'Groups the book by the name before the colon, or by ECO code. ' +
      'Counts only include lines that have a move for the colour.',
  })
  @ApiResponse({ status: 200, description: 'Family name/code with a count' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  families(@Query() query: BookOpeningFamilyQueryDto) {
    return this.training.families(query.color ?? 'w', query.by);
  }

  @Get('book-openings/next')
  @ApiOperation({
    summary: 'The next book opening to train',
    description:
      'Stops before your first move, so the move you must find is not in ' +
      'the payload. Pass openingId to drill a chosen line, or omit it for a ' +
      'random one. The opponent replies are applied by the attempt.',
  })
  @ApiResponse({ status: 200, description: 'Line, your colour, FEN' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No book line for that colour', type: ErrorEnvelopeDto })
  next(@Query() query: BookOpeningNextQueryDto, @Req() req: AuthenticatedRequest) {
    return this.training.next(req.user!.id, query.color ?? 'w', query.openingId);
  }

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get('book-openings/queue')
  @ApiOperation({
    summary: 'Practised lines that are due for review',
    description:
      'Never-reviewed lines first, then the most overdue, each in the colour ' +
      'it was practised as. `due` is the true count when the list is capped ' +
      'at 20; `nextDueAt` is the earliest future due date, null when no line ' +
      'is waiting.',
  })
  @ApiResponse({ status: 200, description: '{ items, due, nextDueAt }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  queue(@Req() req: AuthenticatedRequest) {
    return this.training.queue(req.user!.id);
  }

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get('book-openings/walkthrough')
  @ApiOperation({
    summary: 'The variations to walk through before drilling',
    description:
      'The selected line first, then up to four lines from the same family, ' +
      'one per distinct divergence and ordered by how early they diverge.',
  })
  @ApiResponse({ status: 200, description: 'Selected line and variations' })
  @ApiResponse({ status: 400, description: 'No move for that colour', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Opening not found', type: ErrorEnvelopeDto })
  walkthrough(@Query() query: BookOpeningWalkthroughQueryDto) {
    return this.training.walkthrough(query.openingId, query.color ?? 'w');
  }

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('book-openings/:id/attempt')
  @ApiOperation({
    summary: 'Judge your book move and apply the reply',
    description:
      'A wrong move changes nothing and reveals the book move. A correct ' +
      'move advances through the opponent replies to your next turn.',
  })
  @ApiResponse({ status: 201, description: '{ correct, expected, line, fen, completed }' })
  @ApiResponse({ status: 400, description: 'Not your turn, wrong prefix or illegal move', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Opening not found', type: ErrorEnvelopeDto })
  attempt(
    @Param('id') id: string,
    @Body() dto: BookOpeningAttemptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.training.attempt(req.user!.id, id, {
      color: dto.color,
      line: dto.line,
      move: dto.move,
    });
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('book-openings/:id/review')
  @ApiOperation({
    summary: 'Store the schedule for one review pass',
    description:
      'Grades the whole pass, not one move: finished cleanly, finished with a ' +
      'miss, or not finished. Returns the line card with its new due date and ' +
      'interval so the client can say when the line returns.',
  })
  @ApiResponse({ status: 201, description: 'The line card with its new due date' })
  @ApiResponse({ status: 400, description: 'No move for that colour', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Opening not found', type: ErrorEnvelopeDto })
  review(
    @Param('id') id: string,
    @Body() dto: BookOpeningReviewDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.training.review(req.user!.id, id, {
      color: dto.color,
      wrong: dto.wrong,
      completed: dto.completed,
    });
  }

  @Get('book-openings/overview')
  @ApiOperation({ summary: 'Your stored book opening practice' })
  @ApiResponse({ status: 200, description: 'Totals and recent lines' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  overview(@Req() req: AuthenticatedRequest) {
    return this.training.overview(req.user!.id);
  }
}
