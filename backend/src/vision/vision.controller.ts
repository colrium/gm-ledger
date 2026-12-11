import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import {
  VisionService,
  type BlindfoldNext,
  type StoredVisionResult,
  type VisionDrillStats,
} from './vision.service';
import {
  VISION_DRILLS,
  VISION_MODES,
  type BlindfoldPlacement,
  type VisionDrillName,
  type VisionLevelState,
  type VisionModeName,
} from './vision';

class PlacementDto {
  @ApiProperty({ description: 'Square from a1 to h8', example: 'e4' })
  @IsString()
  @MaxLength(2)
  square!: string;

  @ApiProperty({ enum: ['w', 'b'] })
  @IsIn(['w', 'b'])
  color!: 'w' | 'b';

  @ApiProperty({ enum: ['p', 'n', 'b', 'r', 'q', 'k'] })
  @IsIn(['p', 'n', 'b', 'r', 'q', 'k'])
  type!: BlindfoldPlacement['type'];
}

class CreateVisionResultDto {
  @ApiProperty({ enum: VISION_DRILLS })
  @IsIn(VISION_DRILLS)
  drill!: VisionDrillName;

  @ApiProperty({ description: 'Level the run was played at, 1 to 5', minimum: 1, maximum: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  level!: number;

  @ApiProperty({ enum: VISION_MODES })
  @IsIn(VISION_MODES)
  mode!: VisionModeName;

  @ApiProperty({ description: 'Answers given in the run' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  attempts!: number;

  @ApiProperty({ description: 'Correct answers; the server recomputes accuracy' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(500)
  correct!: number;

  @ApiProperty({ required: false, description: 'Score as shown by the drill; defaults to correct' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  score?: number;

  @ApiProperty({ description: 'Run duration in milliseconds' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3_600_000)
  durationMs!: number;

  @ApiProperty({ required: false, description: 'Drill specific facts to keep with the run' })
  @IsOptional()
  @IsObject()
  details?: Record<string, unknown>;
}

class BlindfoldAttemptDto {
  @ApiProperty({ description: 'Token issued by GET /blindfold/next' })
  @IsString()
  @MaxLength(4096)
  token!: string;

  @ApiProperty({ description: 'Pieces placed by the player', type: [PlacementDto] })
  @IsArray()
  @ArrayMaxSize(64)
  @ValidateNested({ each: true })
  @Type(() => PlacementDto)
  placements!: BlindfoldPlacement[];

  @ApiProperty({ enum: VISION_MODES, required: false, default: 'UNTIMED' })
  @IsOptional()
  @IsIn(VISION_MODES)
  mode?: VisionModeName;

  @ApiProperty({ required: false, description: 'Rebuild time in milliseconds' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(900_000)
  durationMs?: number;
}

class BlindfoldNextQueryDto {
  @ApiProperty({ required: false, description: 'Level 1 to 5; defaults to the server recommended level', minimum: 1, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  level?: number;
}

class VisionHistoryQueryDto {
  @ApiProperty({ required: false, default: 20, description: 'Page size, maximum 100' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  take?: number;

  @ApiProperty({ required: false, description: 'Opaque page token from the previous nextCursor' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @ApiProperty({ required: false, enum: VISION_DRILLS })
  @IsOptional()
  @IsIn(VISION_DRILLS)
  drill?: VisionDrillName;
}

@ApiTags('vision')
@ApiBearerAuth('bearer')
@Controller('vision')
export class VisionController {
  constructor(private readonly vision: VisionService) {}

  @Post('results')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Store one vision drill run and read the updated level',
    description:
      'The server validates the run, rejects impossible rates, recomputes ' +
      'accuracy, stores the row and decides the recommended level. A level ' +
      'is never self-declared.',
  })
  @ApiResponse({ status: 201, description: 'StoredVisionResult with levelState and accuracy' })
  @ApiResponse({ status: 400, description: 'Implausible or malformed run', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Too many runs', type: ErrorEnvelopeDto })
  storeResult(
    @Body() dto: CreateVisionResultDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ result: StoredVisionResult; levelState: VisionLevelState }> {
    return this.vision.storeResult(req.user!.id, dto);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Per drill best score, last ten runs, trend and server level',
  })
  @ApiResponse({ status: 200, description: 'Per drill stats with levelState and rule text' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  stats(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ drills: VisionDrillStats[] }> {
    return this.vision.stats(req.user!.id);
  }

  @Get('history')
  @ApiOperation({
    summary: 'Vision run history, newest first, cursor paginated',
    description:
      'Ordered by (createdAt, id) descending. Returns { data, nextCursor }; ' +
      'nextCursor is null on the last page.',
  })
  @ApiResponse({ status: 200, description: 'StoredVisionResult page' })
  @ApiResponse({ status: 400, description: 'Malformed cursor', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  history(
    @Query() query: VisionHistoryQueryDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ data: StoredVisionResult[]; nextCursor: string | null }> {
    return this.vision.history(req.user!.id, query);
  }

  @Get('blindfold/next')
  @ApiOperation({
    summary: 'Next blindfold recall position from your own analysed games',
    description:
      'Returns { token, fen, showMs, source }. Source names the game, or is ' +
      'book when a book position was used because no analysed candidate exists.',
  })
  @ApiResponse({ status: 200, description: 'BlindfoldNext with signed token' })
  @ApiResponse({ status: 400, description: 'Bad level', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No position could be prepared', type: ErrorEnvelopeDto })
  blindfoldNext(
    @Query() query: BlindfoldNextQueryDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<BlindfoldNext> {
    return this.vision.blindfoldNext(req.user!.id, query.level);
  }

  @Post('blindfold/attempt')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Score a blindfold rebuild and store the run',
    description:
      'Verifies the signed token, scores placements square by square ' +
      '(correct, missing, extra), stores a VisionResult and returns the ' +
      'full diff with the updated level state.',
  })
  @ApiResponse({ status: 201, description: 'Stored result with diff and levelState' })
  @ApiResponse({ status: 400, description: 'Invalid or expired token, or bad placements', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Too many attempts', type: ErrorEnvelopeDto })
  blindfoldAttempt(
    @Body() dto: BlindfoldAttemptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.vision.blindfoldAttempt(req.user!.id, dto);
  }
}
