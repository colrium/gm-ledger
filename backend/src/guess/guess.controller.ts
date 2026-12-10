import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsInt, IsString, MaxLength, Min } from 'class-validator';
import { type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import {
  GuessService,
  type GuessGameRow,
  type GuessPosition,
  type GuessResult,
} from './guess.service';

class GuessAttemptDto {
  @ApiProperty({ description: 'The guessed move in SAN or UCI' })
  @IsString()
  @MaxLength(12)
  move!: string;
}

class GuessPlyQueryDto {
  @ApiProperty({ description: 'Ply of the position, 0-based' })
  @IsInt()
  @Min(0)
  ply!: number;
}

@ApiTags('guess')
@ApiBearerAuth('bearer')
@Controller('guess')
export class GuessController {
  constructor(private readonly guess: GuessService) {}

  @Get('games')
  @ApiOperation({ summary: 'Analysed games you can replay in Guess your move' })
  @ApiResponse({ status: 200, description: 'GuessGameRow[]' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  games(@Req() req: AuthenticatedRequest): Promise<GuessGameRow[]> {
    return this.guess.games(req.user!.id);
  }

  @Get(':gameId/position')
  @ApiOperation({
    summary: 'The first error position of a game, without the answer',
    description:
      'Returns the position, your colour and the move you played. The engine ' +
      'line and the alternative are withheld until you guess.',
  })
  @ApiResponse({ status: 200, description: 'GuessPosition' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Game or mistake not found', type: ErrorEnvelopeDto })
  position(
    @Param('gameId') gameId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<GuessPosition> {
    return this.guess.position(req.user!.id, gameId);
  }

  @Post(':gameId/attempt')
  @ApiOperation({
    summary: 'Judge a guessed move against the move played and the engine line',
    description:
      'The server scores all three candidates with Stockfish. A guess counts ' +
      'as better only when it beats the game move by more than 20 centipawns.',
  })
  @ApiResponse({ status: 201, description: 'GuessResult' })
  @ApiResponse({ status: 400, description: 'Illegal move' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Game or ply not found', type: ErrorEnvelopeDto })
  attempt(
    @Param('gameId') gameId: string,
    @Query() query: GuessPlyQueryDto,
    @Body() dto: GuessAttemptDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<GuessResult> {
    return this.guess.attempt(req.user!.id, {
      gameId,
      ply: query.ply,
      move: dto.move,
    });
  }
}
