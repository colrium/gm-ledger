import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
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

  @ApiPropertyOptional({
    description:
      'The opening to drill. Omit for a random line that has a move for the colour.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  openingId?: string;
}

export class BookOpeningListQueryDto {
  @ApiPropertyOptional({
    description: 'Only list lines with a move for this colour',
    enum: ['w', 'b'],
    default: 'w',
  })
  @IsOptional()
  @IsIn(['w', 'b'])
  color?: 'w' | 'b';

  @ApiPropertyOptional({ description: 'Name or ECO prefix to search for' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ description: 'Rows to return, 1 to 50', default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class BookOpeningFamilyQueryDto {
  @ApiPropertyOptional({
    description: 'Only count lines with a move for this colour',
    enum: ['w', 'b'],
    default: 'w',
  })
  @IsOptional()
  @IsIn(['w', 'b'])
  color?: 'w' | 'b';

  @ApiPropertyOptional({
    description: 'Group by name family or by ECO code',
    enum: ['family', 'eco'],
    default: 'family',
  })
  @IsOptional()
  @IsIn(['family', 'eco'])
  by?: 'family' | 'eco';
}

export class BookOpeningWalkthroughQueryDto {
  @ApiProperty({ description: 'The book line to walk through' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  openingId!: string;

  @ApiPropertyOptional({
    description: 'The colour you will practise',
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

export class BookOpeningReviewDto {
  @ApiProperty({ description: 'The colour you trained', enum: ['w', 'b'] })
  @IsIn(['w', 'b'])
  color!: 'w' | 'b';

  @ApiProperty({
    description:
      'How many of your moves in the pass were wrong. Clamped to the line length; it reports the pass, it does not judge it.',
    example: 1,
    minimum: 0,
  })
  @IsInt()
  @Min(0)
  wrong!: number;

  @ApiProperty({
    description: 'True when the pass reached the last book move',
    example: true,
  })
  @IsBoolean()
  completed!: boolean;
}
