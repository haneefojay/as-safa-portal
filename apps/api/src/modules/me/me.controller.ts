import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { ownStudentProfileSchema } from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { StudentsService } from '../students/students.service';

class OwnStudentProfileDto extends createZodDto(ownStudentProfileSchema) {}

/** The logged-in user's own records. Never takes an ID from the client. */
@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(private readonly students: StudentsService) {}

  @Roles('STUDENT')
  @Get('student')
  @ApiOperation({ summary: "The student's own profile" })
  @ZodResponse({ type: OwnStudentProfileDto })
  student(@CurrentUser() user: AuthContext): Promise<OwnStudentProfileDto> {
    return this.students.getOwn(user);
  }
}
