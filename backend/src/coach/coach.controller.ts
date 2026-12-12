import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CoachService } from './coach.service';
import { CoachCommentDto, CoachSuggestDto } from './dto/coach.dto';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('coach')
@ApiBearerAuth('bearer')
@Controller('coach')
export class CoachController {
  constructor(private readonly coach: CoachService) {}

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('comment')
  @ApiOperation({
    summary: 'Judge one played move (60 req/min)',
    description:
      'Applies the SAN move with chess.js, evaluates the position before and ' +
      'after at full strength (depth clamped to 8 to 16, EvalCache reused), ' +
      'and returns the classification, the centipawn cost, mover-relative ' +
      'evaluations in centipawns, the engine move, and the same grounded ' +
      'explanation a stored analysis writes. Stateless: the client owns the game.',
  })
  @ApiResponse({
    status: 201,
    description:
      'Move judgement (san, classification, centipawnLoss, evalBeforeCp, evalAfterCp, bestMoveSan, explanation)',
  })
  @ApiResponse({ status: 400, description: 'Illegal move or the position is already over', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 503, description: 'Engine unavailable', type: ErrorEnvelopeDto })
  comment(@Body() dto: CoachCommentDto) {
    return this.coach.comment({
      fenBefore: dto.fenBefore,
      san: dto.san,
      depth: dto.depth,
    });
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('suggest')
  @ApiOperation({
    summary: 'Suggest the engine move for the side to move (60 req/min)',
    description:
      'Returns the full-strength best move for a position as SAN and UCI with ' +
      'the side-to-move evaluation in centipawns. Advisory only: the caller ' +
      'decides whether and how to play it.',
  })
  @ApiResponse({
    status: 201,
    description: 'Suggestion (bestMoveSan, bestMoveUci, evalCp, mate?)',
  })
  @ApiResponse({ status: 400, description: 'Invalid FEN or the position is already over', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 503, description: 'Engine unavailable or returned no legal move', type: ErrorEnvelopeDto })
  suggest(@Body() dto: CoachSuggestDto) {
    return this.coach.suggest({ fen: dto.fen, depth: dto.depth });
  }
}
