import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { signatureStatusSchema } from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { MAX_SIGNATURE_BYTES, type UploadedSignature } from './signature';
import { SignaturesService } from './signatures.service';

class SignatureStatusDto extends createZodDto(signatureStatusSchema) {}

const upload = () =>
  UseInterceptors(
    FileInterceptor('signature', { limits: { fileSize: MAX_SIGNATURE_BYTES, files: 1 } }),
  );

/** Signatures are personal: never cached by shared caches, never public (ADR-0021). */
function png(res: Response, data: Buffer): StreamableFile {
  res.setHeader('Cache-Control', 'private, no-store');
  return new StreamableFile(data, { type: 'image/png', length: data.length });
}

@ApiTags('signatures')
@Controller('me/signature')
export class OwnSignatureController {
  constructor(private readonly signatures: SignaturesService) {}

  @Roles('TEACHER')
  @Put()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Set the teacher\'s own report card signature (field "signature")' })
  @upload()
  @ZodResponse({ type: SignatureStatusDto })
  set(
    @CurrentUser() user: AuthContext,
    @UploadedFile() file: UploadedSignature | undefined,
  ): Promise<SignatureStatusDto> {
    return this.signatures.setOwn(user, file);
  }

  @Roles('TEACHER')
  @Get('image')
  @ApiProduces('image/png')
  @ApiOperation({ summary: "The teacher's own signature (404 if none)" })
  async image(
    @CurrentUser() user: AuthContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return png(res, await this.signatures.ownImage(user));
  }
}

@ApiTags('signatures')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('teachers/:id/signature')
export class TeacherSignatureController {
  constructor(private readonly signatures: SignaturesService) {}

  @Put()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Set a teacher\'s report card signature for them (field "signature")' })
  @upload()
  @ZodResponse({ type: SignatureStatusDto })
  set(
    @CurrentUser() user: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UploadedFile() file: UploadedSignature | undefined,
  ): Promise<SignatureStatusDto> {
    return this.signatures.setForTeacher(user, id, file);
  }

  @Get('image')
  @ApiProduces('image/png')
  @ApiOperation({ summary: "A teacher's signature (404 if none)" })
  async image(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return png(res, await this.signatures.teacherImage(id));
  }
}

@ApiTags('signatures')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('settings/head-signature')
export class HeadSignatureController {
  constructor(private readonly signatures: SignaturesService) {}

  @Get()
  @ApiOperation({ summary: "Whether the head of school's signature is on file" })
  @ZodResponse({ type: SignatureStatusDto })
  status(): Promise<SignatureStatusDto> {
    return this.signatures.headStatus();
  }

  @Put()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Set the head of school\'s report card signature (field "signature")' })
  @upload()
  @ZodResponse({ type: SignatureStatusDto })
  set(
    @CurrentUser() user: AuthContext,
    @UploadedFile() file: UploadedSignature | undefined,
  ): Promise<SignatureStatusDto> {
    return this.signatures.setHead(user, file);
  }

  @Get('image')
  @ApiProduces('image/png')
  @ApiOperation({ summary: "The head of school's signature (404 if none)" })
  async image(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return png(res, await this.signatures.headImage());
  }
}
