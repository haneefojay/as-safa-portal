import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  createStudentRequestSchema,
  studentListQuerySchema,
  studentListSchema,
  studentSchema,
  studentWithPasswordSchema,
  temporaryPasswordSchema,
  updateStudentRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { MAX_PHOTO_BYTES, type UploadedPhoto } from './photo';
import { StudentsService } from './students.service';

class StudentListQueryDto extends createZodDto(studentListQuerySchema) {}
class StudentListDto extends createZodDto(studentListSchema) {}
class StudentDto extends createZodDto(studentSchema) {}
class StudentWithPasswordDto extends createZodDto(studentWithPasswordSchema) {}
class CreateStudentDto extends createZodDto(createStudentRequestSchema) {}
class UpdateStudentDto extends createZodDto(updateStudentRequestSchema) {}
class TemporaryPasswordDto extends createZodDto(temporaryPasswordSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('students')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('students')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get()
  @ApiOperation({ summary: 'Search by name, Student ID or Admission Number' })
  @ZodResponse({ type: StudentListDto })
  list(@Query() query: StudentListQueryDto): Promise<StudentListDto> {
    return this.students.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a student and login; the password is shown only here' })
  @ZodResponse({ status: 201, type: StudentWithPasswordDto })
  create(
    @CurrentUser() user: AuthContext,
    @Body() body: CreateStudentDto,
  ): Promise<StudentWithPasswordDto> {
    return this.students.create(user, body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Full profile' })
  @ZodResponse({ type: StudentDto })
  get(@Param('id', uuid) id: string): Promise<StudentDto> {
    return this.students.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit profile; an Admission Number change moves the Login ID' })
  @ZodResponse({ type: StudentDto })
  update(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: UpdateStudentDto,
  ): Promise<StudentDto> {
    return this.students.update(user, id, body);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'New 6-character password; forces a change; ends sessions' })
  @ZodResponse({ type: TemporaryPasswordDto })
  async resetPassword(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
  ): Promise<TemporaryPasswordDto> {
    return { temporaryPassword: await this.students.resetPassword(user, id) };
  }

  @Post(':id/clear-lockout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Clear a login lockout' })
  clearLockout(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<void> {
    return this.students.clearLockout(user, id);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Withdraw the student and revoke the login (data kept)' })
  @ZodResponse({ type: StudentDto })
  deactivate(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<StudentDto> {
    return this.students.deactivate(user, id);
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Undo deactivate, with a new generated password (shown once)' })
  @ZodResponse({ type: StudentWithPasswordDto })
  reactivate(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
  ): Promise<StudentWithPasswordDto> {
    return this.students.reactivate(user, id);
  }

  /** ADR-0024: Super Admin only, and only for a record with no history (else 409). */
  @Roles('SUPER_ADMIN')
  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Permanently delete a record added by mistake (no scores, records or sign-ins)',
  })
  delete(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<void> {
    return this.students.delete(user, id);
  }

  @Put(':id/photo')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a photo (field "photo"; JPEG, PNG or WebP, max 3 MB)' })
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
  @ZodResponse({ type: StudentDto })
  setPhoto(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @UploadedFile() file: UploadedPhoto | undefined,
  ): Promise<StudentDto> {
    return this.students.setPhoto(user, id, file);
  }

  @Delete(':id/photo')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove the photo' })
  deletePhoto(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<void> {
    return this.students.deletePhoto(user, id);
  }

  /** Admins, or the student themself (PolicyService); anyone else gets 404. */
  @Roles('ADMIN', 'SUPER_ADMIN', 'STUDENT')
  @Get(':id/photo')
  @ApiOperation({ summary: 'The photo (WebP)' })
  async getPhoto(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const photo = await this.students.getPhoto(user, id);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return new StreamableFile(photo, { type: 'image/webp', length: photo.length });
  }
}
