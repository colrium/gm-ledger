import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { IsFEN } from '../is-fen.decorator';

export class EvaluateDto {
  @ApiProperty({
    description: 'Position to evaluate in FEN notation',
    example: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  })
  @IsFEN()
  fen!: string;

  @ApiProperty({ required: false, minimum: 1, maximum: 30, default: 18 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  depth?: number;
}
