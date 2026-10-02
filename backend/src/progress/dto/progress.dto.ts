import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class TimelineQueryDto {
  @ApiProperty()
  @IsString()
  userId!: string;

  @ApiProperty({ required: false, minimum: 1, maximum: 365, default: 90 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  take?: number;
}

export class SummaryQueryDto {
  @ApiProperty()
  @IsString()
  userId!: string;

  @ApiProperty({ required: false, minimum: 1, maximum: 365, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}
