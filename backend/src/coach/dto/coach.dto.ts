import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { IsFEN } from '../../engine/is-fen.decorator';

export class CoachCommentDto {
  @ApiProperty({
    description: 'Position before the played move (FEN)',
    example: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  })
  @IsFEN()
  fenBefore!: string;

  @ApiProperty({
    description: 'The move that was played, in SAN, as the client played it',
    example: 'e4',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(16)
  san!: string;

  @ApiProperty({
    description: 'Search depth; clamped server-side to 8 to 16 (default 12)',
    required: false,
    example: 12,
  })
  @IsOptional()
  @IsInt()
  depth?: number;
}

export class CoachSuggestDto {
  @ApiProperty({
    description: 'Position to suggest a move for (FEN). The side to move is asked.',
    example: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
  })
  @IsFEN()
  fen!: string;

  @ApiProperty({
    description: 'Search depth; clamped server-side to 8 to 16 (default 12)',
    required: false,
    example: 12,
  })
  @IsOptional()
  @IsInt()
  depth?: number;
}
