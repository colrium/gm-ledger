import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class RunAnalysisQueryDto {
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
