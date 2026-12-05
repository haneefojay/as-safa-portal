import { Controller, Get, Param, ParseUUIDPipe, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { broadsheetQuerySchema, broadsheetSchema } from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { fileResponse, PDF_CONTENT_TYPE, XLSX_CONTENT_TYPE } from '../../common/http/file-response';
import { BroadsheetService } from './broadsheet.service';

class BroadsheetDto extends createZodDto(broadsheetSchema) {}
class BroadsheetQueryDto extends createZodDto(broadsheetQuerySchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

/**
 * BE-5.3. Q11 default: Admins only. If the school says class teachers may see their class's
 * broadsheet, add TEACHER here and a PolicyService class-teacher check; nothing else changes.
 */
@ApiTags('report-cards')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('classes/:classId/terms/:termId')
export class BroadsheetController {
  constructor(private readonly broadsheets: BroadsheetService) {}

  @Get('broadsheet')
  @ApiOperation({ summary: 'Class broadsheet: subjects × students, with class statistics' })
  @ZodResponse({ type: BroadsheetDto })
  get(
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Query() query: BroadsheetQueryDto,
  ): Promise<BroadsheetDto> {
    return this.broadsheets.build(classId, termId, query.detail);
  }

  @Get('broadsheet.xlsx')
  @ApiOperation({ summary: 'Broadsheet as Excel (values only)' })
  @ApiProduces(XLSX_CONTENT_TYPE)
  async excel(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Query() query: BroadsheetQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.broadsheets.excel(user, classId, termId, query.detail);
    return fileResponse(res, { type: XLSX_CONTENT_TYPE, ...file, disposition: 'attachment' });
  }

  @Get('broadsheet.pdf')
  @ApiOperation({ summary: 'Broadsheet as an A4 landscape PDF' })
  @ApiProduces(PDF_CONTENT_TYPE)
  async pdf(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Query() query: BroadsheetQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.broadsheets.pdf(user, classId, termId, query.detail);
    return fileResponse(res, { type: PDF_CONTENT_TYPE, ...file, disposition: 'inline' });
  }
}
