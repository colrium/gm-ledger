import { ApiProperty } from '@nestjs/swagger';

/** Shared schema for the `HttpErrorFilter` JSON envelope. */
export class ErrorEnvelopeDto {
  @ApiProperty({ example: 404 })
  statusCode!: number;

  @ApiProperty({ example: 'Game abc not found', type: [String] })
  message!: string | string[];

  @ApiProperty({ example: 'NotFoundException' })
  error!: string;

  @ApiProperty({ example: '/api/games/abc' })
  path!: string;

  @ApiProperty({ example: '2026-10-02T12:00:00.000Z' })
  timestamp!: string;

  @ApiProperty({ example: '3f2a…', required: false })
  requestId?: string;
}
