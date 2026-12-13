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
  NEWS_IMAGE_MAX_BYTES,
  newsImageSchema,
  newsListQuerySchema,
  newsListSchema,
  newsPostCreateSchema,
  newsPostSchema,
  newsPostUpdateSchema,
  publicNewsListSchema,
  publicNewsPostSchema,
  publicNewsQuerySchema,
} from '@asafa/shared';
import {
  type AuthContext,
  CurrentUser,
  Public,
  Roles,
} from '../../common/decorators/auth.decorators';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { notFound } from '../auth/policy.service';
import { type UploadedImage } from './news-image';
import { NewsService } from './news.service';

class NewsPostCreateDto extends createZodDto(newsPostCreateSchema) {}
class NewsPostUpdateDto extends createZodDto(newsPostUpdateSchema) {}
class NewsPostDto extends createZodDto(newsPostSchema) {}
class NewsListQueryDto extends createZodDto(newsListQuerySchema) {}
class NewsListDto extends createZodDto(newsListSchema) {}
class NewsImageDto extends createZodDto(newsImageSchema) {}
class PublicNewsQueryDto extends createZodDto(publicNewsQuerySchema) {}
class PublicNewsListDto extends createZodDto(publicNewsListSchema) {}
class PublicNewsPostDto extends createZodDto(publicNewsPostSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

/** BE-8.1: Admins write and publish website news from the portal (Q20: same Admin login). */
@ApiTags('news')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('news')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get()
  @ApiOperation({ summary: 'All posts, drafts included, most recently changed first' })
  @ZodResponse({ type: NewsListDto })
  list(@Query() query: NewsListQueryDto): Promise<NewsListDto> {
    return this.news.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a draft; the slug comes from the title (-2 if taken)' })
  @ZodResponse({ status: 201, type: NewsPostDto })
  create(@CurrentUser() user: AuthContext, @Body() body: NewsPostCreateDto): Promise<NewsPostDto> {
    return this.news.create(user, body);
  }

  @Post('images')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload an image (field "image"; JPEG, PNG or WebP, max 5 MB) → WebP, 1600 px max',
  })
  @UseInterceptors(
    FileInterceptor('image', { limits: { fileSize: NEWS_IMAGE_MAX_BYTES, files: 1 } }),
  )
  @ZodResponse({ status: 201, type: NewsImageDto })
  uploadImage(@UploadedFile() file: UploadedImage | undefined): Promise<NewsImageDto> {
    return this.news.uploadImage(file);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One post with its body' })
  @ZodResponse({ type: NewsPostDto })
  get(@Param('id', uuid) id: string): Promise<NewsPostDto> {
    return this.news.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a post (a published post updates on the website)' })
  @ZodResponse({ type: NewsPostDto })
  update(
    @CurrentUser() user: AuthContext,
    @Param('id', uuid) id: string,
    @Body() body: NewsPostUpdateDto,
  ): Promise<NewsPostDto> {
    return this.news.update(user, id, body);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Put the post on the website' })
  @ZodResponse({ type: NewsPostDto })
  publish(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<NewsPostDto> {
    return this.news.publish(user, id);
  }

  @Post(':id/unpublish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take the post off the website (back to draft)' })
  @ZodResponse({ type: NewsPostDto })
  unpublish(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<NewsPostDto> {
    return this.news.unpublish(user, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a draft (409 NEWS_IS_PUBLISHED for a published post)' })
  async remove(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<void> {
    await this.news.remove(user, id);
  }
}

/** The website's read side: published posts only, and the public news images. */
@ApiTags('public')
@Controller('public')
export class PublicNewsController {
  constructor(
    private readonly news: NewsService,
    private readonly storage: FileStorage,
  ) {}

  @Public()
  @Get('news')
  @ApiOperation({ summary: 'Published news posts, newest first' })
  @ZodResponse({ type: PublicNewsListDto })
  list(
    @Query() query: PublicNewsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicNewsListDto> {
    res.setHeader('Cache-Control', 'public, max-age=60');
    return this.news.publicList(query);
  }

  @Public()
  @Get('news/:slug')
  @ApiOperation({ summary: 'One published news post' })
  @ZodResponse({ type: PublicNewsPostDto })
  get(
    @Param('slug') slug: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicNewsPostDto> {
    if (!/^[a-z0-9-]{1,100}$/.test(slug)) throw notFound();
    res.setHeader('Cache-Control', 'public, max-age=60');
    return this.news.publicGet(slug);
  }

  /** File names are UUIDs (ADR-0018) and change on every upload, so they cache for a year. */
  @Public()
  @Get('files/news/:name')
  @ApiOperation({ summary: 'A news image' })
  async image(
    @Param('name') name: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    if (!/^[0-9a-f-]{36}\.webp$/.test(name)) throw notFound();
    const data = await this.storage.get(`public/news/${name}`);
    if (!data) throw notFound();
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(data, { type: 'image/webp', length: data.length });
  }
}
