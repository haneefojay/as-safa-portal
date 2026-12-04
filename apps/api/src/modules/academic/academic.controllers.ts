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
  academicContextSchema,
  academicSessionSchema,
  createSessionRequestSchema,
  sessionListQuerySchema,
  sessionListSchema,
  termSchema,
  updateSessionRequestSchema,
  updateTermRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AcademicService } from './academic.service';

class SessionListQueryDto extends createZodDto(sessionListQuerySchema) {}
class SessionListDto extends createZodDto(sessionListSchema) {}
class SessionDto extends createZodDto(academicSessionSchema) {}
class CreateSessionDto extends createZodDto(createSessionRequestSchema) {}
class UpdateSessionDto extends createZodDto(updateSessionRequestSchema) {}
class TermDto extends createZodDto(termSchema) {}
class UpdateTermDto extends createZodDto(updateTermRequestSchema) {}
class AcademicContextDto extends createZodDto(academicContextSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('academics')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('sessions')
export class SessionsController {
  constructor(private readonly academic: AcademicService) {}

  @Get()
  @ApiOperation({ summary: 'Sessions with their three terms, newest first' })
  @ZodResponse({ type: SessionListDto })
  list(@Query() query: SessionListQueryDto): Promise<SessionListDto> {
    return this.academic.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a session with First, Second and Third Term (no dates yet)' })
  @ZodResponse({ status: 201, type: SessionDto })
  create(@Body() body: CreateSessionDto): Promise<SessionDto> {
    return this.academic.create(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit the name or dates' })
  @ZodResponse({ type: SessionDto })
  update(@Param('id', uuid) id: string, @Body() body: UpdateSessionDto): Promise<SessionDto> {
    return this.academic.update(id, body);
  }
}

@ApiTags('academics')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('terms')
export class TermsController {
  constructor(private readonly academic: AcademicService) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Term dates and next term begins' })
  @ZodResponse({ type: TermDto })
  update(@Param('id', uuid) id: string, @Body() body: UpdateTermDto): Promise<TermDto> {
    return this.academic.updateTerm(id, body);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Make this the active term; its session becomes current' })
  @ZodResponse({ type: AcademicContextDto })
  activate(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
  ): Promise<AcademicContextDto> {
    return this.academic.activateTerm(user, id);
  }
}

@ApiTags('academics')
@Controller('academic-context')
export class AcademicContextController {
  constructor(private readonly academic: AcademicService) {}

  @Roles('STUDENT', 'TEACHER', 'ADMIN', 'SUPER_ADMIN')
  @Get()
  @ApiOperation({ summary: 'The current session and active term (every screen uses this)' })
  @ZodResponse({ type: AcademicContextDto })
  get(): Promise<AcademicContextDto> {
    return this.academic.context();
  }
}
