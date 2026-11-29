import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class RunAnalysisQueryDto {
  @ApiProperty({ required: false, minimum: 1, maximum: 30, default: 16 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  depth?: number;
}

export class RunBatchDto {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: 20,
    description: 'Games to queue; each is owned by the caller.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  gameIds!: string[];

  @ApiProperty({ required: false, minimum: 1, maximum: 30, default: 16 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  depth?: number;
}

export class GameIdParamDto {
  @ApiProperty()
  @IsString()
  gameId!: string;
}
