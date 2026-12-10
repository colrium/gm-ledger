import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class InsightsUserQueryDto {
  @ApiProperty({ description: 'Must equal the token owner id' })
  @IsString()
  userId!: string;
}

export class HeatmapQueryDto extends InsightsUserQueryDto {
  @ApiProperty({ required: false, default: 60, description: 'Games to scan' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  take?: number;
}

export class ForecastQueryDto extends InsightsUserQueryDto {
  @ApiProperty({ required: false, default: 1400, description: 'Target rating' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(3500)
  target?: number;
}

export class ActivityQueryDto extends InsightsUserQueryDto {
  @ApiProperty({ required: false, default: 140, description: 'Days in the calendar' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(7)
  @Max(365)
  days?: number;
}
