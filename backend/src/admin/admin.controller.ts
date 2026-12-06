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
  AdminInvitesDto,
  AdminStatsDto,
  AdminUserDetailDto,
  AdminUsersPageDto,
  AdminUserDto,
  CreateInviteDto,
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
  @ApiOperation({ summary: 'Page, search and filter users (admins only)' })
  @ApiResponse({ status: 200, description: '{ data, nextCursor } page of users', type: AdminUsersPageDto })
  @ApiResponse({ status: 400, description: 'Malformed cursor', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  list(@Query() query: ListAdminUsersDto) {
    return this.admin.list({
      query: query.query,
      cursor: query.cursor,
      take: query.take,
      role: query.role,
      status: query.status,
    });
  }

  /** Counts for the overview: totals, admins and recent signups. */
  @Get('stats')
  @ApiOperation({ summary: 'User counts for the admin overview' })
  @ApiResponse({ status: 200, description: 'Totals, admins and signups', type: AdminStatsDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  stats() {
    return this.admin.stats();
  }

  /** One user with last login, accounts, counts, goals and audit rows. */
  @Get('users/:id')
  @ApiOperation({ summary: 'One user with counts and their audit history' })
  @ApiResponse({ status: 200, description: 'The user detail', type: AdminUserDetailDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown user', type: ErrorEnvelopeDto })
  detail(@Param('id') id: string) {
    return this.admin.detail(id);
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

  /** Every invite, used and unused, newest first. */
  @Get('invites')
  @ApiOperation({ summary: 'List registration invites (admins only)' })
  @ApiResponse({ status: 200, description: 'The newest 100 invites', type: AdminInvitesDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  invites() {
    return this.admin.listInvites();
  }

  /** Create an invite for one account; `note` is optional. */
  @Post('invites')
  @ApiOperation({ summary: 'Create a registration invite' })
  @ApiResponse({ status: 201, description: 'The invite, with its code' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  createInvite(
    @Body() dto: CreateInviteDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.createInvite(req.user!.id, dto.note);
  }

  /** Revoke an unused invite; a used one stays as the account's origin. */
  @Delete('invites/:id')
  @ApiOperation({ summary: 'Revoke an unused invite' })
  @ApiResponse({ status: 200, description: '{ deleted: true }' })
  @ApiResponse({ status: 400, description: 'The invite was already used', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Not an admin', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown invite', type: ErrorEnvelopeDto })
  revokeInvite(@Param('id') id: string) {
    return this.admin.revokeInvite(id);
  }
}
