import { Controller, Get, Post, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  RepertoireService,
  type RepertoireBuildResult,
  type RepertoirePayload,
} from './repertoire.service';
import type { AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('repertoire')
@ApiBearerAuth('bearer')
@Controller('repertoire')
export class RepertoireController {
  constructor(private readonly repertoire: RepertoireService) {}

  @Get()
  @ApiOperation({
    summary: 'Repertoire report from the player\'s own games',
    description:
      'Opening nodes with games, win rate and the average eval at ply 12, ' +
      'plus repeated costly deviations with a proposed replacement. Computed ' +
      'from the archive on read; `trained` lists the stored nodes.',
  })
  @ApiResponse({ status: 200, description: '{ games, analyzed, colors, nodes, deviations, trained, built }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  report(@Req() req: AuthenticatedRequest): Promise<RepertoirePayload> {
    return this.repertoire.report(req.user!.id);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('build')
  @ApiOperation({
    summary: 'Rebuild the repertoire and queue its training cards (5 req/min)',
    description:
      'Replays the archive, replaces the stored nodes, and creates one review ' +
      'card per repeated deviation. Existing cards for the same position are ' +
      'kept, so a rebuild never duplicates training work.',
  })
  @ApiResponse({ status: 201, description: '{ games, analyzed, deviations, nodes, cards }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  build(@Req() req: AuthenticatedRequest): Promise<RepertoireBuildResult> {
    return this.repertoire.build(req.user!.id);
  }
}
