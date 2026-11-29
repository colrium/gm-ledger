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
import { PuzzlesService, type AttemptResult, type PuzzleStats, type PublicPuzzle } from './puzzles.service';
import { NextPuzzleQueryDto, PuzzleAttemptDto } from './dto/puzzle.dto';
import { type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('puzzles')
@ApiBearerAuth('bearer')
@Controller('puzzles')
export class PuzzlesController {
  constructor(private readonly puzzles: PuzzlesService) {}

  @Get('next')
  @ApiOperation({
    summary: 'Next unsolved puzzle, optionally filtered by theme and rating',
    description:
      'Skips puzzles the player has already solved and rotates among ' +
      'candidates, so repeated calls do not serve the same position.',
  })
  @ApiResponse({ status: 200, description: 'Puzzle to solve (no solution included)' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No puzzles match the filters', type: ErrorEnvelopeDto })
  next(@Query() query: NextPuzzleQueryDto, @Req() req: AuthenticatedRequest): Promise<PublicPuzzle> {
    return this.puzzles.next(req.user!.id, query);
  }

  @Post(':id/attempt')
  @ApiOperation({
    summary: 'Judge a move against the stored solution',
    description:
      'The server replays the solution with chess.js; a wrong move is never ' +
      'accepted. Wrong moves and the final solve are persisted.',
  })
  @ApiResponse({ status: 201, description: '{ correct, reply?, solved, retries, solution? }' })
  @ApiResponse({ status: 400, description: 'Position not in this puzzle / bad move', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown puzzle', type: ErrorEnvelopeDto })
  attempt(
    @Param('id') id: string,
    @Body() dto: PuzzleAttemptDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<AttemptResult> {
    return this.puzzles.attempt(req.user!.id, id, dto);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Solved count, streak, rating and per-theme accuracy' })
  @ApiResponse({ status: 200, description: 'Puzzle stats for the signed-in user' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  stats(@Req() req: AuthenticatedRequest): Promise<PuzzleStats> {
    return this.puzzles.stats(req.user!.id);
  }
}
