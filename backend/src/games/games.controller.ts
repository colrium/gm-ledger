import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { GamesService } from './games.service';
import { CreateGameDto, ListGamesQueryDto } from './dto/games.dto';

@ApiTags('games')
@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Post()
  create(@Body() dto: CreateGameDto) {
    return this.gamesService.create({
      ...dto,
      playedAt: dto.playedAt ? new Date(dto.playedAt) : undefined,
    });
  }

  @Get()
  list(@Query() query: ListGamesQueryDto) {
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
  findOne(@Param('id') id: string) {
    return this.gamesService.findOne(id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.gamesService.remove(id);
  }
}
