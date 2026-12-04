import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  myAssignmentsSchema,
  myClassStudentsSchema,
  myClassTeacherSchema,
  ownStudentProfileSchema,
  ownTeacherProfileSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AssignmentsService } from '../assignments/assignments.service';
import { EnrollmentService } from '../enrollments/enrollment.service';
import { StudentsService } from '../students/students.service';
import { TeachersService } from '../teachers/teachers.service';

class OwnStudentProfileDto extends createZodDto(ownStudentProfileSchema) {}
class OwnTeacherProfileDto extends createZodDto(ownTeacherProfileSchema) {}
class MyAssignmentsDto extends createZodDto(myAssignmentsSchema) {}
class MyClassTeacherDto extends createZodDto(myClassTeacherSchema) {}
class MyClassStudentsDto extends createZodDto(myClassStudentsSchema) {}

/**
 * The logged-in user's own records. The user always comes from the session; the one ID taken
 * from the client (a class) is scope-checked by PolicyService.
 */
@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(
    private readonly students: StudentsService,
    private readonly teachers: TeachersService,
    private readonly assignments: AssignmentsService,
    private readonly enrollments: EnrollmentService,
  ) {}

  @Roles('STUDENT')
  @Get('student')
  @ApiOperation({ summary: "The student's own profile" })
  @ZodResponse({ type: OwnStudentProfileDto })
  student(@CurrentUser() user: AuthContext): Promise<OwnStudentProfileDto> {
    return this.students.getOwn(user);
  }

  @Roles('TEACHER')
  @Get('teacher')
  @ApiOperation({ summary: "The teacher's own profile" })
  @ZodResponse({ type: OwnTeacherProfileDto })
  teacher(@CurrentUser() user: AuthContext): Promise<OwnTeacherProfileDto> {
    return this.teachers.getOwn(user);
  }

  @Roles('TEACHER')
  @Get('assignments')
  @ApiOperation({ summary: "The teacher's active assignments in the current session" })
  @ZodResponse({ type: MyAssignmentsDto })
  myAssignments(@CurrentUser() user: AuthContext): Promise<MyAssignmentsDto> {
    return this.assignments.myAssignments(user);
  }

  @Roles('TEACHER')
  @Get('class-teacher')
  @ApiOperation({ summary: 'Classes the teacher is class teacher of (current session)' })
  @ZodResponse({ type: MyClassTeacherDto })
  myClassTeacher(@CurrentUser() user: AuthContext): Promise<MyClassTeacherDto> {
    return this.assignments.myClassTeacher(user);
  }

  @Roles('TEACHER')
  @Get('classes/:classId/students')
  @ApiOperation({
    summary: 'Read-only list of a class the teacher teaches or is class teacher of (else 404)',
  })
  @ZodResponse({ type: MyClassStudentsDto })
  myClassStudents(
    @CurrentUser() user: AuthContext,
    @Param('classId', new ParseUUIDPipe({ version: '4' })) classId: string,
  ): Promise<MyClassStudentsDto> {
    return this.enrollments.teacherClassList(user, classId);
  }
}
