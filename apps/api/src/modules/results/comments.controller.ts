import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  classCommentsSchema,
  commentBankSchema,
  saveCommentsRequestSchema,
  saveCommentsResponseSchema,
  savePrincipalCommentsRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { CommentsService } from './comments.service';

class ClassCommentsDto extends createZodDto(classCommentsSchema) {}
class SaveCommentsDto extends createZodDto(saveCommentsRequestSchema) {}
class SavePrincipalCommentsDto extends createZodDto(savePrincipalCommentsRequestSchema) {}
class SaveCommentsResponseDto extends createZodDto(saveCommentsResponseSchema) {}
class CommentBankDto extends createZodDto(commentBankSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('results')
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  /** The class teacher (else 404) or Admins. */
  @Roles('TEACHER', 'ADMIN', 'SUPER_ADMIN')
  @Get('classes/:classId/terms/:termId/comments')
  @ApiOperation({ summary: 'Students with comments, term average and subject completeness' })
  @ZodResponse({ type: ClassCommentsDto })
  list(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
  ): Promise<ClassCommentsDto> {
    return this.comments.get(user, { classId, termId });
  }

  @Roles('TEACHER')
  @Put('classes/:classId/terms/:termId/comments')
  @ApiOperation({
    summary: 'Class teacher comments (404 not class teacher, 423 locked, 409 stale)',
  })
  @ZodResponse({ type: SaveCommentsResponseDto })
  save(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Body() body: SaveCommentsDto,
  ): Promise<SaveCommentsResponseDto> {
    return this.comments.saveClassTeacher(user, { classId, termId }, body);
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Put('classes/:classId/terms/:termId/principal-comments')
  @ApiOperation({ summary: "Principal's comments (shown only when the setting is on)" })
  @ZodResponse({ type: SaveCommentsResponseDto })
  savePrincipal(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Body() body: SavePrincipalCommentsDto,
  ): Promise<SaveCommentsResponseDto> {
    return this.comments.savePrincipal(user, { classId, termId }, body);
  }

  @Roles('TEACHER', 'ADMIN', 'SUPER_ADMIN')
  @Get('comment-bank')
  @ApiOperation({ summary: 'Suggested comments (the comments.bank setting)' })
  @ZodResponse({ type: CommentBankDto })
  commentBank(): Promise<CommentBankDto> {
    return this.comments.commentBank();
  }
}
