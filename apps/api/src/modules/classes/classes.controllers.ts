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
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  classListQuerySchema,
  classListSchema,
  classSubjectListSchema,
  copyClassSubjectsRequestSchema,
  createClassRequestSchema,
  createSubjectGroupRequestSchema,
  createSubjectRequestSchema,
  departmentListQuerySchema,
  departmentListSchema,
  departmentRequestSchema,
  departmentSchema,
  replaceClassSubjectsRequestSchema,
  schoolClassSchema,
  sessionScopeQuerySchema,
  subjectGroupListSchema,
  subjectGroupSchema,
  subjectListQuerySchema,
  subjectListSchema,
  subjectSchema,
  updateClassRequestSchema,
  updateSubjectGroupRequestSchema,
  updateSubjectRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { CatalogueService } from './catalogue.service';
import { ClassSubjectsService } from './class-subjects.service';

class ClassListQueryDto extends createZodDto(classListQuerySchema) {}
class ClassListDto extends createZodDto(classListSchema) {}
class SchoolClassDto extends createZodDto(schoolClassSchema) {}
class CreateClassDto extends createZodDto(createClassRequestSchema) {}
class UpdateClassDto extends createZodDto(updateClassRequestSchema) {}
class DepartmentListQueryDto extends createZodDto(departmentListQuerySchema) {}
class DepartmentListDto extends createZodDto(departmentListSchema) {}
class DepartmentDto extends createZodDto(departmentSchema) {}
class DepartmentRequestDto extends createZodDto(departmentRequestSchema) {}
class SubjectListQueryDto extends createZodDto(subjectListQuerySchema) {}
class SubjectListDto extends createZodDto(subjectListSchema) {}
class SubjectDto extends createZodDto(subjectSchema) {}
class CreateSubjectDto extends createZodDto(createSubjectRequestSchema) {}
class UpdateSubjectDto extends createZodDto(updateSubjectRequestSchema) {}
class SessionScopeQueryDto extends createZodDto(sessionScopeQuerySchema) {}
class ClassSubjectListDto extends createZodDto(classSubjectListSchema) {}
class ReplaceClassSubjectsDto extends createZodDto(replaceClassSubjectsRequestSchema) {}
class CopyClassSubjectsDto extends createZodDto(copyClassSubjectsRequestSchema) {}
class SubjectGroupListDto extends createZodDto(subjectGroupListSchema) {}
class SubjectGroupDto extends createZodDto(subjectGroupSchema) {}
class CreateSubjectGroupDto extends createZodDto(createSubjectGroupRequestSchema) {}
class UpdateSubjectGroupDto extends createZodDto(updateSubjectGroupRequestSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('academics')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('classes')
export class ClassesController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly classSubjects: ClassSubjectsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Classes in sortOrder; `active=true` for pickers' })
  @ZodResponse({ type: ClassListDto })
  list(@Query() query: ClassListQueryDto): Promise<ClassListDto> {
    return this.catalogue.listClasses(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a class (arms are separate classes)' })
  @ZodResponse({ status: 201, type: SchoolClassDto })
  create(@Body() body: CreateClassDto): Promise<SchoolClassDto> {
    return this.catalogue.createClass(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit or deactivate' })
  @ZodResponse({ type: SchoolClassDto })
  update(@Param('id', uuid) id: string, @Body() body: UpdateClassDto): Promise<SchoolClassDto> {
    return this.catalogue.updateClass(id, body);
  }

  @Roles('SUPER_ADMIN')
  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a class never used (ADR-0025); 409 if students, results or promotions use it',
  })
  delete(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<void> {
    return this.catalogue.deleteClass(user, id);
  }

  @Get(':id/subjects')
  @ApiOperation({ summary: 'Subjects of the class in a session (default: current)' })
  @ZodResponse({ type: ClassSubjectListDto })
  subjects(
    @Param('id', uuid) id: string,
    @Query() query: SessionScopeQueryDto,
  ): Promise<ClassSubjectListDto> {
    return this.classSubjects.list(id, query.sessionId);
  }

  @Put(':id/subjects')
  @ApiOperation({
    summary:
      'Replace the list; 409 SUBJECT_HAS_RESULTS when removing a subject with scores unless force',
  })
  @ZodResponse({ type: ClassSubjectListDto })
  replaceSubjects(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: ReplaceClassSubjectsDto,
  ): Promise<ClassSubjectListDto> {
    return this.classSubjects.replace(user, id, body);
  }

  @Post(':id/subjects/copy-from')
  @HttpCode(200)
  @ApiOperation({ summary: "Add another session's subjects that are missing" })
  @ZodResponse({ type: ClassSubjectListDto })
  copySubjects(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: CopyClassSubjectsDto,
  ): Promise<ClassSubjectListDto> {
    return this.classSubjects.copyFrom(user, id, body);
  }

  @Get(':id/subject-groups')
  @ApiOperation({ summary: 'SS choose-one groups in a session (default: current)' })
  @ZodResponse({ type: SubjectGroupListDto })
  groups(
    @Param('id', uuid) id: string,
    @Query() query: SessionScopeQueryDto,
  ): Promise<SubjectGroupListDto> {
    return this.classSubjects.listGroups(id, query.sessionId);
  }

  @Post(':id/subject-groups')
  @ApiOperation({ summary: 'SS only: a group of class subjects; students take at most one' })
  @ZodResponse({ status: 201, type: SubjectGroupDto })
  createGroup(
    @Param('id', uuid) id: string,
    @Body() body: CreateSubjectGroupDto,
  ): Promise<SubjectGroupDto> {
    return this.classSubjects.createGroup(id, body);
  }
}

@ApiTags('academics')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('subject-groups')
export class SubjectGroupsController {
  constructor(private readonly classSubjects: ClassSubjectsService) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Rename or change members' })
  @ZodResponse({ type: SubjectGroupDto })
  update(
    @Param('id', uuid) id: string,
    @Body() body: UpdateSubjectGroupDto,
  ): Promise<SubjectGroupDto> {
    return this.classSubjects.updateGroup(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete the group (students keep their subjects)' })
  delete(@Param('id', uuid) id: string): Promise<void> {
    return this.classSubjects.deleteGroup(id);
  }
}

@ApiTags('academics')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get()
  @ApiOperation({ summary: 'Departments (SS)' })
  @ZodResponse({ type: DepartmentListDto })
  list(@Query() query: DepartmentListQueryDto): Promise<DepartmentListDto> {
    return this.catalogue.listDepartments(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a department' })
  @ZodResponse({ status: 201, type: DepartmentDto })
  create(@Body() body: DepartmentRequestDto): Promise<DepartmentDto> {
    return this.catalogue.createDepartment(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename' })
  @ZodResponse({ type: DepartmentDto })
  update(
    @Param('id', uuid) id: string,
    @Body() body: DepartmentRequestDto,
  ): Promise<DepartmentDto> {
    return this.catalogue.updateDepartment(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a department no student was ever in (ADR-0025); 409 if used' })
  delete(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<void> {
    return this.catalogue.deleteDepartment(user, id);
  }
}

@ApiTags('academics')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get()
  @ApiOperation({ summary: 'Subject catalogue; `active=true` for pickers' })
  @ZodResponse({ type: SubjectListDto })
  list(@Query() query: SubjectListQueryDto): Promise<SubjectListDto> {
    return this.catalogue.listSubjects(query);
  }

  @Post()
  @ApiOperation({ summary: 'Add a subject to the catalogue' })
  @ZodResponse({ status: 201, type: SubjectDto })
  create(@Body() body: CreateSubjectDto): Promise<SubjectDto> {
    return this.catalogue.createSubject(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit or deactivate' })
  @ZodResponse({ type: SubjectDto })
  update(@Param('id', uuid) id: string, @Body() body: UpdateSubjectDto): Promise<SubjectDto> {
    return this.catalogue.updateSubject(id, body);
  }
}
