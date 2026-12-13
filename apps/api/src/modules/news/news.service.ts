import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  NEWS_IMAGE_MAX_BYTES,
  type NewsImage,
  type NewsList,
  type NewsListItem,
  type NewsListQuery,
  type NewsPost as NewsPostItem,
  type NewsPostCreate,
  type NewsPostUpdate,
  type PublicNewsList,
  type PublicNewsPost,
  type PublicNewsQuery,
  type PublicNewsSummary,
  slugify,
  toSkipTake,
  uniqueSlug,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { detectImageType } from '../students/photo';
import { PUBLIC_FILES_PREFIX } from '../settings/settings.service';
import { normaliseNewsImage, type UploadedImage } from './news-image';
import { newsPaths, RevalidateClient } from './revalidate.client';

const POST_SELECT = {
  id: true,
  title: true,
  slug: true,
  excerpt: true,
  body: true,
  coverImageKey: true,
  status: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, displayName: true, loginId: true } },
} as const satisfies Prisma.NewsPostSelect;

type PostRow = Prisma.NewsPostGetPayload<{ select: typeof POST_SELECT }>;

/** `public/news/<uuid>.webp` → `/api/v1/public/files/news/<uuid>.webp` */
export function newsImageUrl(key: string): string {
  return `${PUBLIC_FILES_PREFIX}${key.replace(/^public\//, '')}`;
}

function toItem(row: PostRow): NewsPostItem {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    body: row.body,
    coverImageKey: row.coverImageKey,
    coverImageUrl: row.coverImageKey ? newsImageUrl(row.coverImageKey) : null,
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    author: { id: row.author.id, name: row.author.displayName ?? row.author.loginId },
  };
}

function toListItem(row: PostRow): NewsListItem {
  const { body, ...item } = toItem(row);
  void body;
  return item;
}

const PUBLIC_SELECT = {
  slug: true,
  title: true,
  excerpt: true,
  coverImageKey: true,
  publishedAt: true,
  updatedAt: true,
} as const satisfies Prisma.NewsPostSelect;

type PublicRow = Prisma.NewsPostGetPayload<{ select: typeof PUBLIC_SELECT }>;

function toPublicSummary(row: PublicRow): PublicNewsSummary {
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    coverImageUrl: row.coverImageKey ? newsImageUrl(row.coverImageKey) : null,
    // Published rows always have it (set on the first publish and never cleared).
    publishedAt: (row.publishedAt ?? row.updatedAt).toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Newest first; posts published at the same moment in a stable order. */
const PUBLIC_ORDER: Prisma.NewsPostOrderByWithRelationInput[] = [
  { publishedAt: 'desc' },
  { id: 'asc' },
];

/**
 * Website news (BE-8.1). Admins write and publish in the portal; the website reads published
 * posts only. Publishing, unpublishing and editing a published post ask Next.js to rebuild the
 * affected pages after the commit.
 */
@Injectable()
export class NewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: FileStorage,
    private readonly revalidator: RevalidateClient,
  ) {}

  // ---------------------------------------------------------------- Admin

  async list(query: NewsListQuery): Promise<NewsList> {
    const where: Prisma.NewsPostWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.newsPost.findMany({
        where,
        select: POST_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.newsPost.count({ where }),
    ]);
    return { items: rows.map(toListItem), page: query.page, pageSize: query.pageSize, total };
  }

  async get(id: string, db: PrismaService | Tx = this.prisma): Promise<NewsPostItem> {
    const row = await db.newsPost.findUnique({ where: { id }, select: POST_SELECT });
    if (!row) throw notFound();
    return toItem(row);
  }

  async create(auth: AuthContext, input: NewsPostCreate): Promise<NewsPostItem> {
    const coverImageKey = input.coverImageKey ?? null;
    if (coverImageKey) await this.assertImageExists(coverImageKey);
    return this.prisma.$transaction(async (tx) => {
      const slug = await this.freeSlug(tx, input.title);
      const row = await tx.newsPost.create({
        data: {
          title: input.title,
          slug,
          excerpt: input.excerpt,
          body: input.body,
          coverImageKey,
          authorId: auth.userId,
        },
        select: POST_SELECT,
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.NEWS_CREATED,
        entityType: AuditEntity.NEWS_POST,
        entityId: row.id,
        after: { title: row.title, slug: row.slug },
      });
      return toItem(row);
    });
  }

  async update(auth: AuthContext, id: string, input: NewsPostUpdate): Promise<NewsPostItem> {
    if (input.coverImageKey) await this.assertImageExists(input.coverImageKey);
    const { post, revalidate } = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockPost(tx, id);
      const data: Prisma.NewsPostUpdateInput = { ...input };
      // The slug follows the title only until the first publish, so shared links never break.
      if (input.title !== undefined && input.title !== current.title && !current.publishedAt) {
        data.slug = await this.freeSlug(tx, input.title, id);
      }
      const row = await tx.newsPost.update({ where: { id }, data, select: POST_SELECT });
      const changed = (Object.keys(input) as (keyof NewsPostUpdate)[]).filter(
        (key) => input[key] !== current[key],
      );
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.NEWS_UPDATED,
        entityType: AuditEntity.NEWS_POST,
        entityId: id,
        before: { title: current.title, slug: current.slug },
        after: { title: row.title, slug: row.slug },
        meta: { fields: changed, status: row.status },
      });
      return { post: toItem(row), revalidate: row.status === 'PUBLISHED' };
    });
    if (revalidate) await this.revalidator.revalidate(newsPaths(post.slug));
    return post;
  }

  /** Idempotent: publishing a published post changes nothing. */
  async publish(auth: AuthContext, id: string): Promise<NewsPostItem> {
    const { post, changed } = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockPost(tx, id);
      if (current.status === 'PUBLISHED') return { post: await this.get(id, tx), changed: false };
      const row = await tx.newsPost.update({
        where: { id },
        data: { status: 'PUBLISHED', publishedAt: current.publishedAt ?? new Date() },
        select: POST_SELECT,
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.NEWS_PUBLISHED,
        entityType: AuditEntity.NEWS_POST,
        entityId: id,
        meta: { title: row.title, slug: row.slug, firstPublish: !current.publishedAt },
      });
      return { post: toItem(row), changed: true };
    });
    if (changed) await this.revalidator.revalidate(newsPaths(post.slug));
    return post;
  }

  /** Idempotent: unpublishing a draft changes nothing. */
  async unpublish(auth: AuthContext, id: string): Promise<NewsPostItem> {
    const { post, changed } = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockPost(tx, id);
      if (current.status === 'DRAFT') return { post: await this.get(id, tx), changed: false };
      const row = await tx.newsPost.update({
        where: { id },
        data: { status: 'DRAFT' },
        select: POST_SELECT,
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.NEWS_UNPUBLISHED,
        entityType: AuditEntity.NEWS_POST,
        entityId: id,
        meta: { title: row.title, slug: row.slug },
      });
      return { post: toItem(row), changed: true };
    });
    if (changed) await this.revalidator.revalidate(newsPaths(post.slug));
    return post;
  }

  /** Drafts only: a published post must be unpublished first (409 NEWS_IS_PUBLISHED). */
  async remove(auth: AuthContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.lockPost(tx, id);
      if (current.status === 'PUBLISHED') {
        throw new AppException(
          409,
          ErrorCode.NEWS_IS_PUBLISHED,
          'This post is on the website. Unpublish it before deleting it.',
        );
      }
      await tx.newsPost.delete({ where: { id } });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.NEWS_DELETED,
        entityType: AuditEntity.NEWS_POST,
        entityId: id,
        before: { title: current.title, slug: current.slug },
      });
    });
    // Images are not deleted: the same image may be embedded in another post's body.
  }

  /** JPEG, PNG or WebP up to 5 MB → WebP at most 1600 px wide, as a public file (ADR-0018). */
  async uploadImage(file: UploadedImage | undefined): Promise<NewsImage> {
    if (!file || file.size === 0) {
      throw new AppException(400, ErrorCode.INVALID_FILE, 'Choose an image to upload.');
    }
    if (file.size > NEWS_IMAGE_MAX_BYTES) {
      throw new AppException(413, ErrorCode.PAYLOAD_TOO_LARGE, 'The image must be 5 MB or less.');
    }
    if (!detectImageType(file.buffer)) {
      throw new AppException(
        400,
        ErrorCode.INVALID_FILE,
        'The image must be a JPEG, PNG or WebP file.',
      );
    }
    let webp: Buffer;
    try {
      webp = await normaliseNewsImage(file.buffer);
    } catch {
      throw new AppException(
        400,
        ErrorCode.INVALID_FILE,
        'This image could not be read. Try another file.',
      );
    }
    const key = `public/news/${randomUUID()}.webp`;
    await this.storage.put(key, webp);
    return { key, url: newsImageUrl(key) };
  }

  // ---------------------------------------------------------------- Public (website)

  async publicList(query: PublicNewsQuery): Promise<PublicNewsList> {
    const where: Prisma.NewsPostWhereInput = { status: 'PUBLISHED' };
    const [rows, total] = await Promise.all([
      this.prisma.newsPost.findMany({
        where,
        select: PUBLIC_SELECT,
        orderBy: PUBLIC_ORDER,
        ...toSkipTake(query),
      }),
      this.prisma.newsPost.count({ where }),
    ]);
    return {
      items: rows.map(toPublicSummary),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** A draft, a deleted post and a slug that never existed all get the same 404. */
  async publicGet(slug: string): Promise<PublicNewsPost> {
    const row = await this.prisma.newsPost.findFirst({
      where: { slug, status: 'PUBLISHED' },
      select: { ...PUBLIC_SELECT, body: true },
    });
    if (!row) throw notFound();
    return { ...toPublicSummary(row), body: row.body };
  }

  // ---------------------------------------------------------------- Helpers

  /** Row lock so publish, unpublish, edit and delete of one post cannot interleave. */
  private async lockPost(tx: Tx, id: string) {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "NewsPost" WHERE id = ${id}::uuid FOR UPDATE`;
    if (locked.length === 0) throw notFound();
    return tx.newsPost.findUniqueOrThrow({
      where: { id },
      select: {
        title: true,
        slug: true,
        excerpt: true,
        body: true,
        coverImageKey: true,
        status: true,
        publishedAt: true,
      },
    });
  }

  /** `slugify(title)`, then `-2`, `-3`… Serialised so two posts cannot claim the same slug. */
  private async freeSlug(tx: Tx, title: string, exceptId?: string): Promise<string> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('news-slug', 0))`;
    const base = slugify(title);
    const rows = await tx.newsPost.findMany({
      where: { slug: { startsWith: base }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
      select: { slug: true },
    });
    return uniqueSlug(base, new Set(rows.map((row) => row.slug)));
  }

  private async assertImageExists(key: string): Promise<void> {
    if (!(await this.storage.exists(key))) {
      throw new AppException(400, ErrorCode.INVALID_FILE, 'Upload the cover image again.');
    }
  }
}
