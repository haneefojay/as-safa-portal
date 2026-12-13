import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  classConductSchema,
  saveConductRequestSchema,
  saveConductResponseSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ConductService } from './conduct.service';

class ClassConductDto extends createZodDto(classConductSchema) {}
class SaveConductDto extends createZodDto(saveConductRequestSchema) {}
class SaveConductResponseDto extends createZodDto(saveConductResponseSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('results')
@Controller()
export class ConductController {
  constructor(private readonly conduct: ConductService) {}

  /** The class teacher (else 404) or Admins. */
  @Roles('TEACHER', 'ADMIN', 'SUPER_ADMIN')
  @Get('classes/:classId/terms/:termId/conduct')
  @ApiOperation({ summary: 'Affective domain (six traits, 1–10) and days present per student' })
  @ZodResponse({ type: ClassConductDto })
  list(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
  ): Promise<ClassConductDto> {
    return this.conduct.get(user, { classId, termId });
  }

  @Roles('TEACHER')
  @Put('classes/:classId/terms/:termId/conduct')
  @ApiOperation({
    summary:
      'Save affective domain and days present (404 not class teacher, 423 locked, 409 stale)',
  })
  @ZodResponse({ type: SaveConductResponseDto })
  save(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Body() body: SaveConductDto,
  ): Promise<SaveConductResponseDto> {
    return this.conduct.save(user, { classId, termId }, body);
  }
}
