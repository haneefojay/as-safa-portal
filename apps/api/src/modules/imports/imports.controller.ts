import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  IMPORT_MAX_FILE_BYTES,
  importBatchDetailSchema,
  importBatchListQuerySchema,
  importBatchListSchema,
  importBatchSchema,
  importCommitRequestSchema,
  importCommitResultSchema,
  importRowsQuerySchema,
  type ImportType,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ImportCommitService } from './import-commit.service';
import { ImportStagingService, type UploadedSpreadsheet } from './import-staging.service';
import { ImportTemplatesService } from './import-templates.service';
import { XLSX_CONTENT_TYPE } from './import-workbook';
import { ImportsService } from './imports.service';

class ImportBatchDto extends createZodDto(importBatchSchema) {}
class ImportBatchDetailDto extends createZodDto(importBatchDetailSchema) {}
class ImportBatchListDto extends createZodDto(importBatchListSchema) {}
class ImportBatchListQueryDto extends createZodDto(importBatchListQuerySchema) {}
class ImportRowsQueryDto extends createZodDto(importRowsQuerySchema) {}
class ImportCommitRequestDto extends createZodDto(importCommitRequestSchema) {}
class ImportCommitResultDto extends createZodDto(importCommitResultSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });
const upload = FileInterceptor('file', { limits: { fileSize: IMPORT_MAX_FILE_BYTES, files: 1 } });

/** Never cached: staged rows and login details are personal data. */
function download(res: Response, type: string, fileName: string, body: Buffer): StreamableFile {
  res.setHeader('Cache-Control', 'no-store');
  return new StreamableFile(body, {
    type,
    length: body.length,
    disposition: `attachment; filename="${fileName.replace(/["\\\r\n]/g, '')}"`,
  });
}

@ApiTags('imports')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('imports')
export class ImportsController {
  constructor(
    private readonly templates: ImportTemplatesService,
    private readonly staging: ImportStagingService,
    private readonly imports: ImportsService,
    private readonly commits: ImportCommitService,
  ) {}

  // ------------------------------------------------------------------ BE-3.1 templates

  @Get('templates/students.xlsx')
  @ApiOperation({ summary: 'Student template: instructions, header row, dropdowns' })
  async studentsTemplate(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return download(
      res,
      XLSX_CONTENT_TYPE,
      'students-template.xlsx',
      await this.templates.build('STUDENTS'),
    );
  }

  @Get('templates/teachers.xlsx')
  @ApiOperation({ summary: 'Teacher template: Teacher ID, First name, Last name, Phone' })
  async teachersTemplate(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return download(
      res,
      XLSX_CONTENT_TYPE,
      'teachers-template.xlsx',
      await this.templates.build('TEACHERS'),
    );
  }

  // ------------------------------------------------------------ BE-3.2 upload and preview

  @Post('students')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a student .xlsx (field "file", max 5 MB) → staged batch' })
  @UseInterceptors(upload)
  @ZodResponse({ status: 201, type: ImportBatchDto })
  uploadStudents(
    @CurrentUser() user: AuthContext,
    @UploadedFile() file: UploadedSpreadsheet | undefined,
  ): Promise<ImportBatchDto> {
    return this.stage(user, 'STUDENTS', file);
  }

  @Post('teachers')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a teacher .xlsx (field "file", max 5 MB) → staged batch' })
  @UseInterceptors(upload)
  @ZodResponse({ status: 201, type: ImportBatchDto })
  uploadTeachers(
    @CurrentUser() user: AuthContext,
    @UploadedFile() file: UploadedSpreadsheet | undefined,
  ): Promise<ImportBatchDto> {
    return this.stage(user, 'TEACHERS', file);
  }

  @Get()
  @ApiOperation({ summary: 'Recent import batches, newest first' })
  @ZodResponse({ type: ImportBatchListDto })
  list(@Query() query: ImportBatchListQueryDto): Promise<ImportBatchListDto> {
    return this.imports.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Summary and rows (filter by status) with errors per row' })
  @ZodResponse({ type: ImportBatchDetailDto })
  get(
    @Param('id', uuid) id: string,
    @Query() query: ImportRowsQueryDto,
  ): Promise<ImportBatchDetailDto> {
    return this.imports.get(id, query);
  }

  @Get(':id/errors.xlsx')
  @ApiOperation({ summary: 'The invalid rows as uploaded, with an Errors column' })
  async errors(
    @Param('id', uuid) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.imports.errorsWorkbook(id);
    return download(res, XLSX_CONTENT_TYPE, file.fileName, file.buffer);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Discard a staged batch' })
  discard(@Param('id', uuid) id: string): Promise<void> {
    return this.imports.discard(id);
  }

  // -------------------------------------------------------- BE-3.3 commit and credentials

  @Post(':id/commit')
  @HttpCode(200)
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'A UUID; reuse it on retry' })
  @ApiOperation({ summary: 'Write the valid rows; a retry with the same key replays the result' })
  @ZodResponse({ type: ImportCommitResultDto })
  commit(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: ImportCommitRequestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<ImportCommitResultDto> {
    return this.commits.commit(user, id, body.mode, idempotencyKey);
  }

  @Get(':id/credentials.zip')
  @ApiOperation({ summary: 'One-time zip: credentials.xlsx and credential-slips.pdf' })
  async credentials(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const zip = await this.imports.downloadCredentials(user, id);
    return download(res, 'application/zip', 'login-details.zip', zip);
  }

  private async stage(
    user: AuthContext,
    type: ImportType,
    file: UploadedSpreadsheet | undefined,
  ): Promise<ImportBatchDto> {
    const id = await this.staging.stage(user, type, file);
    return this.imports.getBatch(id);
  }
}
