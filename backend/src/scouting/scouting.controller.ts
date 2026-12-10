import { Body, Controller, Post, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import { type ScoutingReport } from './scouting';
import { ScoutingService } from './scouting.service';

class ScoutDto {
  @ApiProperty({ description: 'Public username on chess.com or Lichess' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  username!: string;
}

@ApiTags('scouting')
@ApiBearerAuth('bearer')
@Controller('scouting')
export class ScoutingController {
  constructor(private readonly scouting: ScoutingService) {}

  @Post('scan')
  @ApiOperation({
    summary: 'Build an opponent report: repertoire, strengths, prep lines',
    description:
      'Imports a public sample of the username the first time, then reads ' +
      'their stored games. No engine run, no analysis: the report is openings, ' +
      'scores and the moves they actually repeat.',
  })
  @ApiResponse({ status: 201, description: 'ScoutingReport' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown player or too few games', type: ErrorEnvelopeDto })
  scan(
    @Body() dto: ScoutDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<ScoutingReport> {
    return this.scouting.scan(req.user!.id, dto.username);
  }
}
