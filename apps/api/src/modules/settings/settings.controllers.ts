import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  gradeBandListQuerySchema,
  gradeBandListSchema,
  gradeBandSetSchema,
  publicSchoolSchema,
  replaceGradeBandsRequestSchema,
  settingsSchema,
  updateSettingsRequestSchema,
} from '@asafa/shared';
import {
  type AuthContext,
  CurrentUser,
  Public,
  Roles,
} from '../../common/decorators/auth.decorators';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { notFound } from '../auth/policy.service';
import { GradeBandsService } from './grade-bands.service';
import { MAX_LOGO_BYTES, type UploadedLogo } from './logo';
import { SettingsService } from './settings.service';

class SettingsDto extends createZodDto(settingsSchema) {}
class UpdateSettingsDto extends createZodDto(updateSettingsRequestSchema) {}
class GradeBandListQueryDto extends createZodDto(gradeBandListQuerySchema) {}
class GradeBandListDto extends createZodDto(gradeBandListSchema) {}
class GradeBandSetDto extends createZodDto(gradeBandSetSchema) {}
class ReplaceGradeBandsDto extends createZodDto(replaceGradeBandsRequestSchema) {}
class PublicSchoolDto extends createZodDto(publicSchoolSchema) {}

@ApiTags('settings')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'All school settings (defaults for keys never set)' })
  @ZodResponse({ type: SettingsDto })
  getAll(): Promise<SettingsDto> {
    return this.settings.getAll();
  }

  @Patch()
  @ApiOperation({
    summary: 'Change some settings (validated per key; limits.maxAdmins is Super Admin only)',
  })
  @ZodResponse({ type: SettingsDto })
  update(@CurrentUser() user: AuthContext, @Body() body: UpdateSettingsDto): Promise<SettingsDto> {
    return this.settings.update(user, body);
  }

  @Put('logo')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload the school logo (field "logo"; PNG or JPEG, max 2 MB)' })
  @UseInterceptors(FileInterceptor('logo', { limits: { fileSize: MAX_LOGO_BYTES, files: 1 } }))
  @ZodResponse({ type: PublicSchoolDto })
  setLogo(
    @CurrentUser() user: AuthContext,
    @UploadedFile() file: UploadedLogo | undefined,
  ): Promise<PublicSchoolDto> {
    return this.settings.setLogo(user, file);
  }
}

@ApiTags('settings')
@Controller('grade-bands')
export class GradeBandsController {
  constructor(private readonly bands: GradeBandsService) {}

  /** Teachers need the bands to show the grade while typing. */
  @Roles('ADMIN', 'SUPER_ADMIN', 'TEACHER')
  @Get()
  @ApiOperation({ summary: 'Grade bands per class level (all levels, or ?level=)' })
  @ZodResponse({ type: GradeBandListDto })
  list(@Query() query: GradeBandListQueryDto): Promise<GradeBandListDto> {
    return this.bands.list(query.level);
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Put()
  @ApiOperation({
    summary: "Replace one level's bands (must cover 0–100 with no gaps or overlaps)",
  })
  @ZodResponse({ type: GradeBandSetDto })
  replace(
    @CurrentUser() user: AuthContext,
    @Body() body: ReplaceGradeBandsDto,
  ): Promise<GradeBandSetDto> {
    return this.bands.replace(user, body);
  }
}

@ApiTags('public')
@Controller('public')
export class PublicSchoolController {
  constructor(
    private readonly settings: SettingsService,
    private readonly storage: FileStorage,
  ) {}

  @Public()
  @Get('school')
  @ApiOperation({ summary: 'School name, motto, address and logo URL' })
  @ZodResponse({ type: PublicSchoolDto })
  async school(@Res({ passthrough: true }) res: Response): Promise<PublicSchoolDto> {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return this.settings.publicSchool();
  }

  /** Public files only (logo now, news images in BE-8). File names are UUIDs (ADR-0018). */
  @Public()
  @Get('files/logo/:name')
  @ApiOperation({ summary: 'A public file (the school logo)' })
  async logo(
    @Param('name') name: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    if (!/^[0-9a-f-]{36}\.png$/.test(name)) throw notFound();
    const data = await this.storage.get(`public/logo/${name}`);
    if (!data) throw notFound();
    // The name changes on every upload, so the file can be cached for a long time.
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(data, { type: 'image/png', length: data.length });
  }
}
