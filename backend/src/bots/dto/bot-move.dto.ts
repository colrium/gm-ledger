import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { IsFEN } from '../../engine/is-fen.decorator';

export class BotMoveDto {
  @ApiProperty({
    description: 'Position the bot must move in (FEN). The side to move moves.',
    example: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  })
  @IsFEN()
  fen!: string;

  @ApiProperty({
    description: 'Bot id from `GET /api/bots`',
    example: 'club-competitor',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  botId!: string;
}
