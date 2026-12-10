import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  PuzzlesService,
  type AttemptResult,
  type HintResult,
  type PuzzleStats,
  type PublicPuzzle,
} from './puzzles.service';
import { NextPuzzleQueryDto, PuzzleAttemptDto, PuzzleConfidenceDto, PuzzleHintDto } from './dto/puzzle.dto';
import { ConfidenceService, type CalibrationReport } from './confidence.service';
import { type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('puzzles')
@ApiBearerAuth('bearer')
@Controller('puzzles')
export class PuzzlesController {
  constructor(
    private readonly puzzles: PuzzlesService,
    private readonly confidence: ConfidenceService,
  ) {}

  @Get('next')
  @ApiOperation({
    summary: 'Next unsolved puzzle, optionally filtered by theme and rating',
    description:
      'Skips puzzles the player has already solved and rotates among ' +
      'candidates, so repeated calls do not serve the same position. Opens a ' +
      'server-owned solve session; any other active session is abandoned.',
  })
  @ApiResponse({ status: 200, description: 'Puzzle to solve (no solution included)' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No puzzles match the filters', type: ErrorEnvelopeDto })
  next(@Query() query: NextPuzzleQueryDto, @Req() req: AuthenticatedRequest): Promise<PublicPuzzle> {
    return this.puzzles.next(req.user!.id, query);
  }

  @Post(':id/attempt')
  @ApiOperation({
    summary: 'Judge a move in a solve session',
    description:
      'The server replays the solution with chess.js; a wrong move is never ' +
      'accepted. Duration is measured from the session, not supplied by the ' +
      'client. Wrong moves and the final solve are persisted.',
  })
  @ApiResponse({ status: 201, description: '{ correct, reply?, solved, retries, durationMs?, solution?, session }' })
  @ApiResponse({ status: 400, description: 'Position not in this puzzle / bad move', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown puzzle or session', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 409, description: 'Session already finished', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 410, description: 'Session expired', type: ErrorEnvelopeDto })
  attempt(
    @Param('id') id: string,
    @Body() dto: PuzzleAttemptDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<AttemptResult> {
    return this.puzzles.attempt(req.user!.id, id, {
      sessionId: dto.sessionId,
      fen: dto.fen,
      move: dto.move,
    });
  }

  @Post(':id/hint')
  @ApiOperation({
    summary: 'Reveal the next hint level for the current solve',
    description:
      'Progressive: level 1 names the idea, level 2 the source square, level 3 ' +
      'the destination. No future move or full solution line is returned. ' +
      'Session ownership, puzzle, turn and terminal state are checked first.',
  })
  @ApiResponse({ status: 201, description: '{ level, text, square, session }' })
  @ApiResponse({ status: 400, description: 'No further hints / bad session state', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown puzzle or session', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 409, description: 'Session already finished', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 410, description: 'Session expired', type: ErrorEnvelopeDto })
  hint(
    @Param('id') id: string,
    @Body() dto: PuzzleHintDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<HintResult> {
    return this.puzzles.hint(req.user!.id, id, { sessionId: dto.sessionId });
  }

  @Post(':id/confidence')
  @ApiOperation({
    summary: 'State how sure you are before the first move of a solve',
    description:
      'One value per session, accepted only while the session is active and ' +
      'before the first move. The calibration curve compares it with outcome.',
  })
  @ApiResponse({ status: 201, description: '{ confidence, sessionId }' })
  @ApiResponse({ status: 400, description: 'Bad value or solve already started', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown session', type: ErrorEnvelopeDto })
  setConfidence(
    @Param('id') id: string,
    @Body() dto: PuzzleConfidenceDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ confidence: number; sessionId: string }> {
    return this.confidence.set(req.user!.id, id, {
      sessionId: dto.sessionId,
      confidence: dto.confidence,
    });
  }

  @Get('calibration')
  @ApiOperation({
    summary: 'Stated confidence against the measured solve rate',
    description:
      'Five 20-point buckets plus a Brier score. Sessions without a stated ' +
      'confidence are not in the curve.',
  })
  @ApiResponse({ status: 200, description: 'CalibrationReport' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  calibration(@Req() req: AuthenticatedRequest): Promise<CalibrationReport> {
    return this.confidence.report(req.user!.id);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Solved count, streak, rating, session metrics and per-theme accuracy' })
  @ApiResponse({ status: 200, description: 'Rating, streak, attempts, session counts, timing and per-theme accuracy' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  stats(@Req() req: AuthenticatedRequest): Promise<PuzzleStats> {
    return this.puzzles.stats(req.user!.id);
  }
}
