import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RenameBotDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 40,
    example: 'Rival (club)',
    description: 'New display name for a bot the caller built.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  label!: string;
}
