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
  BookOpeningNextQueryDto,
} from './dto/training.dto';
import type { AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('training')
@ApiBearerAuth('bearer')
@Controller('training')
export class TrainingController {
  constructor(private readonly training: TrainingService) {}

  @Get('book-openings/next')
  @ApiOperation({
    summary: 'The next book opening to train',
    description:
      'Stops before your first move, so the move you must find is not in ' +
      'the payload. The opponent replies are applied by the attempt.',
  })
  @ApiResponse({ status: 200, description: 'Line, your colour, FEN' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No book line for that colour', type: ErrorEnvelopeDto })
  next(@Query() query: BookOpeningNextQueryDto, @Req() req: AuthenticatedRequest) {
    return this.training.next(req.user!.id, query.color ?? 'w');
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

  @Get('book-openings/overview')
  @ApiOperation({ summary: 'Your stored book opening practice' })
  @ApiResponse({ status: 200, description: 'Totals and recent lines' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  overview(@Req() req: AuthenticatedRequest) {
    return this.training.overview(req.user!.id);
  }
}
