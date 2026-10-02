import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { IsFEN } from '../is-fen.decorator';

export class EvaluateDto {
  @IsFEN()
  fen!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  depth?: number;
}
