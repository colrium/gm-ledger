import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import {
  EndgamesService,
  type EndgameAttemptResult,
  type EndgameDrill,
  type EndgameStats,
} from './endgames.service';

class NextEndgameDto {
  @ApiProperty({ enum: ['win', 'draw'], required: false, default: 'win' })
  @IsOptional()
  @IsIn(['win', 'draw'])
  kind?: 'win' | 'draw';
}

class EndgameAttemptDto {
  @ApiProperty({ description: 'Stored game id' })
  @IsString()
  @MaxLength(64)
  gameId!: string;

  @ApiProperty({ description: 'Ply of the position, 0-based' })
  @IsInt()
  @Min(0)
  ply!: number;

  @ApiProperty({ enum: ['win', 'draw'] })
  @IsIn(['win', 'draw'])
  kind!: 'win' | 'draw';

  @ApiProperty({ description: 'The guessed move in SAN or UCI' })
  @IsString()
  @MaxLength(12)
  move!: string;
}

@ApiTags('endgames')
@ApiBearerAuth('bearer')
@Controller('endgames')
export class EndgamesController {
  constructor(private readonly endgames: EndgamesService) {}

  @Get('next')
  @ApiOperation({
    summary: 'Next endgame to convert or hold, from your own games',
    description:
      'The position, your colour and the goal. The solution and the engine ' +
      'best move are never part of this read.',
  })
  @ApiResponse({ status: 200, description: 'EndgameDrill' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No analysed endgame stored', type: ErrorEnvelopeDto })
  next(
    @Query() query: NextEndgameDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<EndgameDrill> {
    return this.endgames.next(req.user!.id, query.kind ?? 'win');
  }

  @Post('attempt')
  @ApiOperation({
    summary: 'Judge a guessed move in an endgame drill',
    description:
      'The server scores the resulting position with Stockfish and compares ' +
      'it with the goal. A winning endgame needs +0.8, a drawn one stays ' +
      'inside 0.8. The final position, not one exact move, is the test.',
  })
  @ApiResponse({ status: 201, description: 'EndgameAttemptResult' })
  @ApiResponse({ status: 400, description: 'Illegal move or bad input', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Position not in your archive', type: ErrorEnvelopeDto })
  attempt(
    @Body() dto: EndgameAttemptDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<EndgameAttemptResult> {
    return this.endgames.attempt(req.user!.id, dto);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Win and draw conversion rates from your attempts' })
  @ApiResponse({ status: 200, description: 'EndgameStats' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  stats(@Req() req: AuthenticatedRequest): Promise<EndgameStats> {
    return this.endgames.stats(req.user!.id);
  }
}
