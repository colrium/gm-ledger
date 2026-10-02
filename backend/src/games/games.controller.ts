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
    return this.gamesService.list(query.accountId, query.take ?? 50, query.skip ?? 0);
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
