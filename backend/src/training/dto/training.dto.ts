import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class BookOpeningNextQueryDto {
  @ApiPropertyOptional({
    description: 'The colour you train in this drill',
    enum: ['w', 'b'],
    default: 'w',
  })
  @IsOptional()
  @IsIn(['w', 'b'])
  color?: 'w' | 'b';
}

export class BookOpeningAttemptDto {
  @ApiProperty({ description: 'The colour you are training', enum: ['w', 'b'] })
  @IsIn(['w', 'b'])
  color!: 'w' | 'b';

  @ApiProperty({
    description: 'The SAN prefix already on the board, including the replies',
    example: ['e4', 'e5'],
    type: [String],
  })
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(10, { each: true })
  line!: string[];

  @ApiProperty({ description: 'Your move in SAN', example: 'Nf3' })
  @IsString()
  @MaxLength(10)
  move!: string;
}
