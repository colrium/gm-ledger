import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { GamesService } from './games.service';
import { CreateGameDto, ListGamesQueryDto } from './dto/games.dto';
import { type AuthenticatedRequest } from '../auth/auth.guard';

@ApiTags('games')
@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Post()
  async create(@Body() dto: CreateGameDto, @Req() req: AuthenticatedRequest) {
    await this.gamesService.assertAccountOwner(dto.accountId, req.user!.id);
    return this.gamesService.create({
      ...dto,
      playedAt: dto.playedAt ? new Date(dto.playedAt) : undefined,
    });
  }

  @Get()
  async list(@Query() query: ListGamesQueryDto, @Req() req: AuthenticatedRequest) {
    await this.gamesService.assertAccountOwner(query.accountId, req.user!.id);
    return this.gamesService.list(query.accountId, {
      take: query.take,
      cursor: query.cursor,
      timeClass: query.timeClass,
      result: query.result,
      opening: query.opening,
      since: query.since ? new Date(query.since) : undefined,
      until: query.until ? new Date(query.until) : undefined,
      skip: query.skip,
    });
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.gamesService.findOne(id, req.user!.id);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.gamesService.remove(id, req.user!.id);
  }
}
