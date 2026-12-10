import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  MinLength,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsFEN } from '../../engine/is-fen.decorator';

export class NextPuzzleQueryDto {
  @ApiProperty({ required: false, example: 'fork' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  theme?: string;

  @ApiProperty({ required: false, minimum: 600, maximum: 3000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(600)
  @Max(3000)
  minRating?: number;

  @ApiProperty({ required: false, minimum: 600, maximum: 3000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(600)
  @Max(3000)
  maxRating?: number;
}

export class PuzzleAttemptDto {
  @ApiProperty({ description: 'Session id returned by GET /api/puzzles/next' })
  @IsString()
  @MinLength(1)
  sessionId!: string;

  @ApiProperty({
    description: 'Position the move was played in (the FEN the client shows).',
    example: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  })
  @IsFEN()
  fen!: string;

  @ApiProperty({ description: 'Played move in UCI', example: 'e7e5' })
  @IsString()
  @Matches(/^[a-h][1-8][a-h][1-8][qrbn]?$/, {
    message: 'move must be UCI (e.g. g1f3 or e7e8q)',
  })
  move!: string;
}

export class PuzzleConfidenceDto {
  @ApiProperty({ description: 'Session id returned by GET /api/puzzles/next' })
  @IsString()
  @MinLength(1)
  sessionId!: string;

  @ApiProperty({ minimum: 0, maximum: 100, example: 70 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  confidence!: number;
}

export class PuzzleHintDto {
  @ApiProperty({ description: 'Session id returned by GET /api/puzzles/next' })
  @IsString()
  @MinLength(1)
  sessionId!: string;
}
