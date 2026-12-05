import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  bulkTeachingAssignmentRequestSchema,
  copyAssignmentsRequestSchema,
  copyAssignmentsResponseSchema,
  createTeachingAssignmentRequestSchema,
  handoverRequestSchema,
  handoverResponseSchema,
  setClassTeacherRequestSchema,
  sessionScopeQuerySchema,
  setClassTeacherResponseSchema,
  teachingAssignmentItemsSchema,
  teachingAssignmentListQuerySchema,
  teachingAssignmentListSchema,
  teachingAssignmentSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AssignmentsService } from './assignments.service';

class ListQueryDto extends createZodDto(teachingAssignmentListQuerySchema) {}
class ListDto extends createZodDto(teachingAssignmentListSchema) {}
class AssignmentDto extends createZodDto(teachingAssignmentSchema) {}
class CreateDto extends createZodDto(createTeachingAssignmentRequestSchema) {}
class BulkDto extends createZodDto(bulkTeachingAssignmentRequestSchema) {}
class ItemsDto extends createZodDto(teachingAssignmentItemsSchema) {}
class SessionScopeQueryDto extends createZodDto(sessionScopeQuerySchema) {}
class SetClassTeacherDto extends createZodDto(setClassTeacherRequestSchema) {}
class SetClassTeacherResponseDto extends createZodDto(setClassTeacherResponseSchema) {}
class HandoverDto extends createZodDto(handoverRequestSchema) {}
class HandoverResponseDto extends createZodDto(handoverResponseSchema) {}
class CopyAssignmentsDto extends createZodDto(copyAssignmentsRequestSchema) {}
class CopyAssignmentsResponseDto extends createZodDto(copyAssignmentsResponseSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('assignments')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller()
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get('teaching-assignments')
  @ApiOperation({ summary: 'Filter by session, teacher, class, subject, active' })
  @ZodResponse({ type: ListDto })
  list(@Query() query: ListQueryDto): Promise<ListDto> {
    return this.assignments.list(query);
  }

  @Post('teaching-assignments')
  @ApiOperation({
    summary: 'Assign; 409 ASSIGNMENT_CONFLICT names the current teacher unless replace: true',
  })
  @ZodResponse({ status: 201, type: AssignmentDto })
  create(@CurrentUser() user: AuthContext, @Body() body: CreateDto): Promise<AssignmentDto> {
    return this.assignments.create(user, body);
  }

  @Post('teaching-assignments/bulk')
  @ApiOperation({ summary: 'One teacher, several classes and subjects; all or nothing' })
  @ZodResponse({ status: 201, type: ItemsDto })
  bulk(@CurrentUser() user: AuthContext, @Body() body: BulkDto): Promise<ItemsDto> {
    return this.assignments.bulk(user, body);
  }

  @Post('teaching-assignments/:id/end')
  @HttpCode(200)
  @ApiOperation({ summary: 'End the assignment (history is kept)' })
  @ZodResponse({ type: AssignmentDto })
  end(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<AssignmentDto> {
    return this.assignments.end(user, id);
  }

  @Get('classes/:id/class-teacher')
  @ApiOperation({ summary: 'The active class teacher (current session unless sessionId is given)' })
  @ZodResponse({ type: SetClassTeacherResponseDto })
  getClassTeacher(
    @Param('id', uuid) id: string,
    @Query() query: SessionScopeQueryDto,
  ): Promise<SetClassTeacherResponseDto> {
    return this.assignments.getClassTeacher(id, query.sessionId);
  }

  @Put('classes/:id/class-teacher')
  @ApiOperation({ summary: 'Set the class teacher (ends the previous one); null removes' })
  @ZodResponse({ type: SetClassTeacherResponseDto })
  setClassTeacher(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: SetClassTeacherDto,
  ): Promise<SetClassTeacherResponseDto> {
    return this.assignments.setClassTeacher(user, id, body);
  }

  @Post('teachers/:id/handover')
  @HttpCode(200)
  @ApiOperation({ summary: "Move all of a teacher's active assignments in a session to another" })
  @ZodResponse({ type: HandoverResponseDto })
  handover(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: HandoverDto,
  ): Promise<HandoverResponseDto> {
    return this.assignments.handover(user, id, body);
  }

  @Post('sessions/:toId/assignments/copy-from')
  @HttpCode(200)
  @ApiOperation({
    summary: "BE-7.2: copy a past session's active teaching assignments and class teachers",
  })
  @ZodResponse({ type: CopyAssignmentsResponseDto })
  copyFrom(
    @CurrentUser() user: AuthContext,
    @Param('toId', uuid) toId: string,
    @Body() body: CopyAssignmentsDto,
  ): Promise<CopyAssignmentsResponseDto> {
    return this.assignments.copyFromSession(user, toId, body);
  }
}
