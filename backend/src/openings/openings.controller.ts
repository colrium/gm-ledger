import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { OpeningsService } from './openings.service';
import {
  DetectOpeningQueryDto,
  ListOpeningsQueryDto,
  SearchOpeningsQueryDto,
} from './dto/openings.dto';

@ApiTags('openings')
@Controller('openings')
@Public()
export class OpeningsController {
  constructor(private readonly openingsService: OpeningsService) {}

  @Get()
  list(@Query() query: ListOpeningsQueryDto) {
    return this.openingsService.list(query.limit ?? 100);
  }

  @Get('search')
  search(@Query() query: SearchOpeningsQueryDto) {
    return this.openingsService.search(query.q ?? '');
  }

  @Get('detect')
  detect(@Query() query: DetectOpeningQueryDto) {
    return this.openingsService.detect((query.moves ?? '').split(/\s+/));
  }
}
