import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { OpeningsService } from './openings.service';
import { Public } from '../auth/public.decorator';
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
  @ApiOperation({ summary: 'List known opening lines' })
  @ApiResponse({ status: 200, description: 'Opening lines (ECO, name, SAN moves)' })
  list(@Query() query: ListOpeningsQueryDto) {
    return this.openingsService.list(query.limit ?? 100);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search openings by name or ECO code' })
  @ApiResponse({ status: 200, description: 'Matching opening lines' })
  search(@Query() query: SearchOpeningsQueryDto) {
    return this.openingsService.search(query.q ?? '');
  }

  @Get('detect')
  @ApiOperation({ summary: 'Detect the opening from a SAN move list' })
  @ApiResponse({ status: 200, description: 'Longest matching opening line, or null' })
  detect(@Query() query: DetectOpeningQueryDto) {
    return this.openingsService.detect((query.moves ?? '').split(/\s+/));
  }
}
