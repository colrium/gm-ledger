import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DueReviewQueryDto {
  @ApiPropertyOptional({
    description: 'Cards per page (1-50)',
    default: 20,
    minimum: 1,
    maximum: 50,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  take?: number;
}

export class ReviewAttemptDto {
  @ApiProperty({
    description: 'Position the move is played in (the card FEN)',
    example: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  })
  @IsString()
  @MaxLength(120)
  fen!: string;

  @ApiProperty({ description: 'The player move in UCI', example: 'f1b5' })
  @IsString()
  @Matches(/^[a-h][1-8][a-h][1-8][qrbn]?$/, {
    message: 'move must be a UCI move such as e2e4 or e7e8q',
  })
  move!: string;
}
