import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { ownStudentProfileSchema, ownTeacherProfileSchema } from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { StudentsService } from '../students/students.service';
import { TeachersService } from '../teachers/teachers.service';

class OwnStudentProfileDto extends createZodDto(ownStudentProfileSchema) {}
class OwnTeacherProfileDto extends createZodDto(ownTeacherProfileSchema) {}

/** The logged-in user's own records. Never takes an ID from the client. */
@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(
    private readonly students: StudentsService,
    private readonly teachers: TeachersService,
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
}
