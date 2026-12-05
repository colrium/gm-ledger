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
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AdminGuard, type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import { AdminService } from './admin.service';
import {
  AdminAuditPageDto,
  AdminUsersPageDto,
  AdminUserDto,
  ListAdminAuditDto,
  ListAdminUsersDto,
  UpdateAdminUserDto,
} from './dto/admin.dto';

@ApiTags('admin')
@ApiBearerAuth('bearer')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  /** Page every user, newest first; `query` searches username, email or name. */
  @Get('users')
  @ApiOperation({ summary: 'Page and search users (admins only)' })
  @ApiResponse({ status: 200, description: '{ data, nextCursor } page of users', type: AdminUsersPageDto })
  @ApiResponse({ status: 400, description: 'Malformed cursor', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  list(@Query() query: ListAdminUsersDto) {
    return this.admin.list({
      query: query.query,
      cursor: query.cursor,
      take: query.take,
    });
  }

  /**
   * The admin audit stream: every role change, disable, re-enable and delete,
   * newest first, with the actor and target snapshots.
   */
  @Get('audit')
  @ApiOperation({ summary: 'Page the admin audit trail (admins only)' })
  @ApiResponse({ status: 200, description: '{ data, nextCursor } page of mutations', type: AdminAuditPageDto })
  @ApiResponse({ status: 400, description: 'Malformed cursor', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  audit(@Query() query: ListAdminAuditDto) {
    return this.admin.listAudit({
      targetId: query.targetId,
      actorId: query.actorId,
      cursor: query.cursor,
      take: query.take,
    });
  }

  /** Change a user's role, disable or re-enable them. */
  @Patch('users/:id')
  @ApiOperation({ summary: "Change a user's role or disabled flag" })
  @ApiResponse({ status: 200, description: 'The updated user', type: AdminUserDto })
  @ApiResponse({ status: 400, description: 'Empty update or a refused self/last-admin edit', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown user', type: ErrorEnvelopeDto })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateAdminUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.update(id, req.user!.id, dto);
  }

  /**
   * Archive a user: the row and its data stay, sign-in is refused, and
   * `POST :id/restore` undoes it until the nightly purge.
   */
  @Delete('users/:id')
  @ApiOperation({
    summary: 'Archive a user (type their username or email in `confirm`)',
  })
  @ApiResponse({ status: 200, description: '{ deleted: true }' })
  @ApiResponse({ status: 400, description: 'Missing/wrong confirm, deleting yourself or the last active admin', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown user', type: ErrorEnvelopeDto })
  remove(
    @Param('id') id: string,
    @Query('confirm') confirm: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.remove(id, req.user!.id, confirm);
  }

  /** Undo an archived delete inside the TTL window. */
  @Post('users/:id/restore')
  @ApiOperation({ summary: 'Restore an archived user' })
  @ApiResponse({ status: 201, description: 'The restored user', type: AdminUserDto })
  @ApiResponse({ status: 400, description: 'That account is not deleted', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown user', type: ErrorEnvelopeDto })
  restore(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.admin.restore(id, req.user!.id);
  }
}
