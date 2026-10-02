import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { OpeningsService } from './openings.service';

@ApiTags('openings')
@Controller('openings')
export class OpeningsController {
  constructor(private readonly openingsService: OpeningsService) {}

  @Get()
  list(@Query('limit') limit?: string) {
    return this.openingsService.list(Number(limit) || 100);
  }

  @Get('search')
  search(@Query('q') q: string) {
    return this.openingsService.search(q ?? '');
  }

  @Get('detect')
  detect(@Query('moves') moves: string) {
    return this.openingsService.detect((moves ?? '').split(/\s+/));
  }
}
