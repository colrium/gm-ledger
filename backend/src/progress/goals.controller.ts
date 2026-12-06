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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { GoalStatus } from '@prisma/client';
import { GoalsService } from './goals.service';
import { assertSelf, type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

class ListGoalsQueryDto {
  @ApiProperty({ description: 'Must equal the token owner id' })
  @IsString()
  userId!: string;

  @ApiProperty({ enum: GoalStatus, required: false })
  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;

  @ApiProperty({ required: false, minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  take?: number;
}

class CreateGoalDto {
  @ApiProperty({ description: 'Must equal the token owner id' })
  @IsString()
  userId!: string;

  @ApiProperty({ minLength: 3, example: 'Tighten up your endgame play' })
  @IsString()
  @MinLength(3)
  title!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  target?: string;
}

class UpdateGoalDto {
  @ApiProperty({ required: false, minLength: 3 })
  @IsOptional()
  @IsString()
  @MinLength(3)
  title?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  target?: string;

  @ApiProperty({ enum: GoalStatus, required: false })
  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;
}

@ApiTags('goals')
@ApiBearerAuth('bearer')
@Controller('goals')
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get()
  @ApiOperation({ summary: 'List coaching goals for the token owner' })
  @ApiResponse({ status: 200, description: 'Goals, newest first (20 by default, max 100)' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  list(@Query() query: ListGoalsQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.goals.list(query.userId, query.status, query.take);
  }

  @Post()
  @ApiOperation({ summary: 'Create a coaching goal' })
  @ApiResponse({ status: 201, description: 'Created goal' })
  @ApiResponse({ status: 400, description: 'Invalid body', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  create(@Body() dto: CreateGoalDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    return this.goals.create(dto.userId, dto);
  }

  @Get(':id/outcome')
  @ApiOperation({
    summary: 'Compare a goal weakness before and after it was adopted',
  })
  @ApiResponse({
    status: 200,
    description:
      'Metric, before/after windows, delta and improved flag; nulls where evidence is missing',
  })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Goal not found', type: ErrorEnvelopeDto })
  outcome(
    @Param('id') id: string,
    @Query('userId') userId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    assertSelf(userId, req);
    return this.goals.outcome(userId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a coaching goal (e.g. mark COMPLETED)' })
  @ApiResponse({ status: 200, description: 'Updated goal' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Goal not found', type: ErrorEnvelopeDto })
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
  @ApiOperation({ summary: 'Delete a coaching goal' })
  @ApiResponse({ status: 200, description: '{ deleted: true }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Goal not found', type: ErrorEnvelopeDto })
  remove(
    @Param('id') id: string,
    @Query('userId') userId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    assertSelf(userId, req);
    return this.goals.remove(userId, id);
  }
}
