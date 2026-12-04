import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  adminListQuerySchema,
  adminListSchema,
  adminSchema,
  adminWithPasswordSchema,
  createAdminRequestSchema,
  temporaryPasswordSchema,
  updateAdminRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AdminsService } from './admins.service';

class AdminListQueryDto extends createZodDto(adminListQuerySchema) {}
class AdminListDto extends createZodDto(adminListSchema) {}
class AdminDto extends createZodDto(adminSchema) {}
class AdminWithPasswordDto extends createZodDto(adminWithPasswordSchema) {}
class CreateAdminDto extends createZodDto(createAdminRequestSchema) {}
class UpdateAdminDto extends createZodDto(updateAdminRequestSchema) {}
class TemporaryPasswordDto extends createZodDto(temporaryPasswordSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('admins')
@Roles('SUPER_ADMIN')
@Controller('admins')
export class AdminsController {
  constructor(private readonly admins: AdminsService) {}

  @Get()
  @ApiOperation({ summary: 'List Admins' })
  @ZodResponse({ type: AdminListDto })
  list(@Query() query: AdminListQueryDto): Promise<AdminListDto> {
    return this.admins.list(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Create an Admin; the generated password is shown only in this response',
  })
  @ZodResponse({ status: 201, type: AdminWithPasswordDto })
  create(
    @CurrentUser() user: AuthContext,
    @Body() body: CreateAdminDto,
  ): Promise<AdminWithPasswordDto> {
    return this.admins.create(user, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update display name' })
  @ZodResponse({ type: AdminDto })
  update(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: UpdateAdminDto,
  ): Promise<AdminDto> {
    return this.admins.update(user, id, body);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'New 6-character password; forces a change; ends sessions' })
  @ZodResponse({ type: TemporaryPasswordDto })
  async resetPassword(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
  ): Promise<TemporaryPasswordDto> {
    return { temporaryPassword: await this.admins.resetPassword(user, id) };
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke access and end sessions immediately' })
  @ZodResponse({ type: AdminDto })
  revoke(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<AdminDto> {
    return this.admins.revoke(user, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore access with a new generated password' })
  @ZodResponse({ type: AdminWithPasswordDto })
  restore(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
  ): Promise<AdminWithPasswordDto> {
    return this.admins.restore(user, id);
  }
}
