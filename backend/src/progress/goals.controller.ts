import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { GoalStatus } from '@prisma/client';
import { GoalsService } from './goals.service';
import { assertSelf, type AuthenticatedRequest } from '../auth/auth.guard';

class ListGoalsQueryDto {
  @IsString()
  userId!: string;

  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;
}

class CreateGoalDto {
  @IsString()
  userId!: string;

  @IsString()
  @MinLength(3)
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  target?: string;
}

class UpdateGoalDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  target?: string;

  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;
}

@ApiTags('goals')
@Controller('goals')
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get()
  list(@Query() query: ListGoalsQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.goals.list(query.userId, query.status);
  }

  @Post()
  create(@Body() dto: CreateGoalDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    return this.goals.create(dto.userId, dto);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Query('userId') userId: string,
    @Body() dto: UpdateGoalDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertSelf(userId, req);
    return this.goals.update(userId, id, dto);
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Query('userId') userId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    assertSelf(userId, req);
    return this.goals.remove(userId, id);
  }
}
