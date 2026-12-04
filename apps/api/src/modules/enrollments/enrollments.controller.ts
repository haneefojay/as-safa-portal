import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  classStudentListSchema,
  copyPreviousSubjectsRequestSchema,
  createEnrollmentRequestSchema,
  enrollmentSchema,
  enrollmentSubjectsSchema,
  sessionScopeQuerySchema,
  setEnrollmentSubjectsRequestSchema,
  subjectMatrixSchema,
  updateEnrollmentRequestSchema,
  updateSubjectMatrixRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { EnrollmentService } from './enrollment.service';

class SessionScopeQueryDto extends createZodDto(sessionScopeQuerySchema) {}
class ClassStudentListDto extends createZodDto(classStudentListSchema) {}
class EnrollmentDto extends createZodDto(enrollmentSchema) {}
class CreateEnrollmentDto extends createZodDto(createEnrollmentRequestSchema) {}
class UpdateEnrollmentDto extends createZodDto(updateEnrollmentRequestSchema) {}
class EnrollmentSubjectsDto extends createZodDto(enrollmentSubjectsSchema) {}
class SetEnrollmentSubjectsDto extends createZodDto(setEnrollmentSubjectsRequestSchema) {}
class CopyPreviousDto extends createZodDto(copyPreviousSubjectsRequestSchema) {}
class SubjectMatrixDto extends createZodDto(subjectMatrixSchema) {}
class UpdateSubjectMatrixDto extends createZodDto(updateSubjectMatrixRequestSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('enrollments')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller()
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentService) {}

  @Get('classes/:id/students')
  @ApiOperation({ summary: 'Students enrolled in the class in a session (default: current)' })
  @ZodResponse({ type: ClassStudentListDto })
  classStudents(
    @Param('id', uuid) id: string,
    @Query() query: SessionScopeQueryDto,
  ): Promise<ClassStudentListDto> {
    return this.enrollments.listClassStudents(id, query.sessionId);
  }

  @Post('enrollments')
  @ApiOperation({ summary: 'Enroll a student in a class for a session (SS: with department)' })
  @ZodResponse({ status: 201, type: EnrollmentDto })
  create(
    @CurrentUser() user: AuthContext,
    @Body() body: CreateEnrollmentDto,
  ): Promise<EnrollmentDto> {
    return this.enrollments.create(user, body);
  }

  @Patch('enrollments/:id')
  @ApiOperation({ summary: 'Change class (only before results) or department' })
  @ZodResponse({ type: EnrollmentDto })
  update(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: UpdateEnrollmentDto,
  ): Promise<EnrollmentDto> {
    return this.enrollments.update(user, id, body);
  }

  @Get('enrollments/:id/subjects')
  @ApiOperation({
    summary: 'SS: offered, available and groups; other classes: derived (read only)',
  })
  @ZodResponse({ type: EnrollmentSubjectsDto })
  subjects(@Param('id', uuid) id: string): Promise<EnrollmentSubjectsDto> {
    return this.enrollments.getSubjects(id);
  }

  @Put('enrollments/:id/subjects')
  @ApiOperation({ summary: 'SS only: set the subjects; at most one per group' })
  @ZodResponse({ type: EnrollmentSubjectsDto })
  setSubjects(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: SetEnrollmentSubjectsDto,
  ): Promise<EnrollmentSubjectsDto> {
    return this.enrollments.setSubjects(user, id, body);
  }

  @Post('enrollments/:id/subjects/copy-previous')
  @HttpCode(200)
  @ApiOperation({ summary: "Copy last session's subjects that the class still offers" })
  @ZodResponse({ type: EnrollmentSubjectsDto })
  copyPrevious(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: CopyPreviousDto,
  ): Promise<EnrollmentSubjectsDto> {
    return this.enrollments.copyPrevious(user, id, body);
  }

  @Get('classes/:id/subject-matrix')
  @ApiOperation({ summary: 'SS: students × available subjects, for bulk ticking' })
  @ZodResponse({ type: SubjectMatrixDto })
  matrix(
    @Param('id', uuid) id: string,
    @Query() query: SessionScopeQueryDto,
  ): Promise<SubjectMatrixDto> {
    return this.enrollments.getMatrix(id, query.sessionId);
  }

  @Put('classes/:id/subject-matrix')
  @ApiOperation({ summary: 'Save the whole matrix; all or nothing with per-row errors' })
  @ZodResponse({ type: SubjectMatrixDto })
  updateMatrix(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: UpdateSubjectMatrixDto,
  ): Promise<SubjectMatrixDto> {
    return this.enrollments.updateMatrix(user, id, body);
  }
}
