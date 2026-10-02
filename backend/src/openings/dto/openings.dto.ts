import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class ListOpeningsQueryDto {
  @ApiProperty({ required: false, minimum: 1, maximum: 500, default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export class SearchOpeningsQueryDto {
  @ApiProperty({ required: false, example: 'Sicilian' })
  @IsOptional()
  @IsString()
  q?: string;
}

export class DetectOpeningQueryDto {
  @ApiProperty({
    required: false,
    description: 'Space-separated SAN moves from the start position',
    example: 'e4 e5 Nf3 Nc6 Bc4',
  })
  @IsOptional()
  @IsString()
  moves?: string;
}
