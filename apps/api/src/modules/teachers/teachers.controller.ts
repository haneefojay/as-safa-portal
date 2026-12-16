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
  createTeacherRequestSchema,
  teacherListQuerySchema,
  teacherListSchema,
  teacherSchema,
  teacherRestoreResponseSchema,
  teacherWithPasswordSchema,
  temporaryPasswordSchema,
  updateTeacherRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { TeachersService } from './teachers.service';

class TeacherListQueryDto extends createZodDto(teacherListQuerySchema) {}
class TeacherListDto extends createZodDto(teacherListSchema) {}
class TeacherDto extends createZodDto(teacherSchema) {}
class TeacherWithPasswordDto extends createZodDto(teacherWithPasswordSchema) {}
class TeacherRestoreDto extends createZodDto(teacherRestoreResponseSchema) {}
class CreateTeacherDto extends createZodDto(createTeacherRequestSchema) {}
class UpdateTeacherDto extends createZodDto(updateTeacherRequestSchema) {}
class TemporaryPasswordDto extends createZodDto(temporaryPasswordSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('teachers')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('teachers')
export class TeachersController {
  constructor(private readonly teachers: TeachersService) {}

  @Get()
  @ApiOperation({ summary: 'List and search by name, Teacher ID or phone' })
  @ZodResponse({ type: TeacherListDto })
  list(@Query() query: TeacherListQueryDto): Promise<TeacherListDto> {
    return this.teachers.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a teacher and login; the password is shown only here' })
  @ZodResponse({ status: 201, type: TeacherWithPasswordDto })
  create(
    @CurrentUser() user: AuthContext,
    @Body() body: CreateTeacherDto,
  ): Promise<TeacherWithPasswordDto> {
    return this.teachers.create(user, body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Profile (assignments arrive in BE-2)' })
  @ZodResponse({ type: TeacherDto })
  get(@Param('id', uuid) id: string): Promise<TeacherDto> {
    return this.teachers.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit; a Teacher ID change moves the Login ID' })
  @ZodResponse({ type: TeacherDto })
  update(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: UpdateTeacherDto,
  ): Promise<TeacherDto> {
    return this.teachers.update(user, id, body);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'New 6-character password; forces a change; ends sessions' })
  @ZodResponse({ type: TemporaryPasswordDto })
  async resetPassword(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
  ): Promise<TemporaryPasswordDto> {
    return { temporaryPassword: await this.teachers.resetPassword(user, id) };
  }

  @Post(':id/clear-lockout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Clear a login lockout' })
  clearLockout(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<void> {
    return this.teachers.clearLockout(user, id);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @ApiOperation({ summary: 'Teacher has left: revoke the login and end sessions now' })
  @ZodResponse({ type: TeacherDto })
  revoke(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<TeacherDto> {
    return this.teachers.revoke(user, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Undo revoke: new password (shown once); classes and subjects the revoke ended come back where still free',
  })
  @ZodResponse({ type: TeacherRestoreDto })
  restore(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
  ): Promise<TeacherRestoreDto> {
    return this.teachers.restore(user, id);
  }
}
