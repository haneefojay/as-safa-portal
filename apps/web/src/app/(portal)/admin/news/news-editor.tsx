'use client';

import {
  NEWS_EXCERPT_MAX,
  NEWS_IMAGE_MAX_BYTES,
  NEWS_TITLE_MAX,
  type NewsImage,
  type NewsPost,
  type NewsPostCreate,
  newsPostCreateSchema,
  slugify,
} from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bold,
  Heading2,
  ImagePlus,
  ImageUp,
  Italic,
  Link2,
  List,
  type LucideIcon,
  Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { toast } from '@/components/ui/sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { Markdown } from '@/components/site/markdown';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardLabel } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { applyApiErrors } from '@/lib/form-errors';
import { uploadWithProgress } from '@/lib/upload';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { type FormatAction, applyFormat, insertImage } from './news-format';
import { NEWS_QUERY_ROOT } from './news-list';

type Values = z.input<typeof newsPostCreateSchema>;
const FIELDS = ['title', 'excerpt', 'body', 'coverImageKey'] as const;

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Checked before uploading, so a wrong file fails at once instead of after the upload. */
export function imageProblem(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'Choose a JPEG, PNG or WebP picture.';
  if (file.size > NEWS_IMAGE_MAX_BYTES) {
    return `Choose a picture under ${NEWS_IMAGE_MAX_BYTES / 1024 / 1024} MB.`;
  }
  return null;
}

async function uploadImage(file: File, onProgress: (fraction: number) => void) {
  const body = new FormData();
  body.append('image', file);
  return uploadWithProgress<NewsImage>('POST', '/news/images', body, onProgress);
}

function valuesOf(post: NewsPost | null): Values {
  return {
    title: post?.title ?? '',
    excerpt: post?.excerpt ?? '',
    body: post?.body ?? '',
    coverImageKey: post?.coverImageKey ?? null,
  };
}

const TOOLBAR: { action: FormatAction; label: string; Icon: LucideIcon }[] = [
  { action: 'bold', label: 'Bold', Icon: Bold },
  { action: 'italic', label: 'Italic', Icon: Italic },
  { action: 'heading', label: 'Heading', Icon: Heading2 },
  { action: 'list', label: 'Bulleted list', Icon: List },
  { action: 'link', label: 'Link', Icon: Link2 },
];

type Confirm = 'publish' | 'unpublish' | 'delete' | null;

/**
 * FE-8.3 news editor: title, summary, cover picture and a Markdown body with a toolbar and a live
 * preview (the same renderer as the website). `post` is null for a new post, which is created as
 * a draft on the first save. Publishing puts it on the website within seconds (/api/revalidate).
 */
export function NewsEditor({ post: initial }: { post: NewsPost | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [post, setPost] = React.useState(initial);
  const [coverUrl, setCoverUrl] = React.useState(initial?.coverImageUrl ?? null);
  const [coverProgress, setCoverProgress] = React.useState<number | null>(null);
  const [bodyImageProgress, setBodyImageProgress] = React.useState<number | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<Confirm>(null);
  const bodyRef = React.useRef<HTMLTextAreaElement | null>(null);
  const coverInput = React.useRef<HTMLInputElement>(null);
  const bodyImageInput = React.useRef<HTMLInputElement>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    setValue,
    getValues,
    reset,
    formState: { errors, isSubmitting, isDirty, dirtyFields },
  } = useForm<Values, unknown, NewsPostCreate>({
    resolver: zodResolver(newsPostCreateSchema),
    defaultValues: valuesOf(initial),
    mode: 'onTouched',
  });
  const [title, excerpt, body, coverImageKey] = useWatch({
    control,
    name: ['title', 'excerpt', 'body', 'coverImageKey'],
  });
  const { dialog: leaveDialog } = useUnsavedChanges(isDirty, 'this post');

  const published = post?.status === 'PUBLISHED';
  // The address follows the title until the first publish, then stays fixed (BE-8.1).
  const slug = post?.publishedAt ? post.slug : slugify(title) || post?.slug || '';

  function afterChange(next: NewsPost) {
    setPost(next);
    setCoverUrl(next.coverImageUrl);
    reset(valuesOf(next));
    void queryClient.invalidateQueries({ queryKey: [NEWS_QUERY_ROOT] });
    router.refresh();
  }

  async function save(values: NewsPostCreate) {
    setFormError(null);
    try {
      if (!post) {
        const created = await apiClient.post<NewsPost>('/news', values);
        reset(valuesOf(created));
        void queryClient.invalidateQueries({ queryKey: [NEWS_QUERY_ROOT] });
        toast.success('Draft saved.');
        router.replace(`/admin/news/${created.id}`);
        return;
      }
      const changes: Partial<NewsPostCreate> = {};
      for (const field of FIELDS) {
        if (dirtyFields[field]) Object.assign(changes, { [field]: values[field] ?? null });
      }
      const saved = await apiClient.patch<NewsPost>(`/news/${post.id}`, changes);
      afterChange(saved);
      toast.success(published ? 'Saved. The website shows the change.' : 'Draft saved.');
    } catch (error) {
      let first: (typeof FIELDS)[number] | null = null;
      setFormError(
        applyApiErrors(error, FIELDS, (field, text) => {
          setError(field, { message: text });
          first ??= field;
        }),
      );
      if (first && first !== 'coverImageKey') setFocus(first);
    }
  }

  async function changeCover(file: File) {
    const problem = imageProblem(file);
    if (problem) {
      setError('coverImageKey', { message: problem });
      return;
    }
    setCoverProgress(0);
    try {
      const image = await uploadImage(file, setCoverProgress);
      setValue('coverImageKey', image.key, { shouldDirty: true, shouldValidate: true });
      setCoverUrl(image.url);
    } catch (error) {
      setError('coverImageKey', { message: friendlyMessage(error) });
    } finally {
      setCoverProgress(null);
    }
  }

  function format(action: FormatAction) {
    const textarea = bodyRef.current;
    if (!textarea) return;
    const edit = applyFormat(
      getValues('body'),
      textarea.selectionStart,
      textarea.selectionEnd,
      action,
    );
    setValue('body', edit.value, { shouldDirty: true });
    // After React writes the new value, put the selection back where the Admin types next.
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    });
  }

  async function addBodyImage(file: File) {
    const problem = imageProblem(file);
    if (problem) {
      setError('body', { message: problem });
      return;
    }
    const position = bodyRef.current?.selectionStart ?? getValues('body').length;
    setBodyImageProgress(0);
    try {
      const image = await uploadImage(file, setBodyImageProgress);
      const alt = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ');
      const edit = insertImage(getValues('body'), position, image.url, alt);
      setValue('body', edit.value, { shouldDirty: true, shouldValidate: true });
      requestAnimationFrame(() => {
        bodyRef.current?.focus();
        bodyRef.current?.setSelectionRange(edit.selectionStart, edit.selectionEnd);
      });
    } catch (error) {
      setError('body', { message: friendlyMessage(error) });
    } finally {
      setBodyImageProgress(null);
    }
  }

  async function runConfirmed() {
    if (!post) return;
    if (confirm === 'delete') {
      await apiClient.delete(`/news/${post.id}`);
      void queryClient.invalidateQueries({ queryKey: [NEWS_QUERY_ROOT] });
      toast.success('Draft deleted.');
      router.push('/admin/news');
      return;
    }
    const next = await apiClient.post<NewsPost>(`/news/${post.id}/${confirm}`);
    afterChange(next);
    setConfirm(null);
    toast.success(
      confirm === 'publish' ? 'Published. It is on the website now.' : 'Taken off the website.',
    );
  }

  const { ref: bodyFieldRef, ...bodyField } = register('body');
  const uploading = coverProgress !== null || bodyImageProgress !== null;

  return (
    <form
      noValidate
      aria-label={post ? 'Edit news post' : 'New news post'}
      className="grid gap-4"
      onSubmit={(event) => void handleSubmit(save)(event)}
    >
      <FormAlert message={formError} />

      <Card>
        <CardContent className="grid gap-5 pt-5">
          <FormField
            label="Title"
            helper={
              slug ? (
                <>
                  Web address: <span className="font-mono text-small">/news/{slug}</span>
                  {post?.publishedAt ? null : ' (fixed when you first publish)'}
                </>
              ) : (
                'A short, plain headline, e.g. “Inter-house sports day 2027”.'
              )
            }
            error={errors.title?.message}
          >
            <FormControl>
              <Input maxLength={NEWS_TITLE_MAX} autoComplete="off" {...register('title')} />
            </FormControl>
          </FormField>
          <FormField
            label="Summary"
            helper={
              <span className="tabular-nums">
                Shown in news lists and when the link is shared. {excerpt.length} of{' '}
                {NEWS_EXCERPT_MAX} characters.
              </span>
            }
            error={errors.excerpt?.message}
          >
            <FormControl>
              <Textarea rows={2} maxLength={NEWS_EXCERPT_MAX} {...register('excerpt')} />
            </FormControl>
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardLabel>Cover picture</CardLabel>
            <CardDescription>
              Optional. Shown above the post and in news lists. JPEG, PNG or WebP, under 5 MB.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          {coverUrl && coverImageKey ? (
            // A resized WebP served by the API.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverUrl}
              alt="Cover picture"
              className="aspect-[16/9] w-full max-w-md rounded-lg border border-line object-cover"
            />
          ) : null}
          <input
            ref={coverInput}
            type="file"
            accept={IMAGE_TYPES.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void changeCover(file);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              loading={coverProgress !== null}
              onClick={() => coverInput.current?.click()}
            >
              <ImageUp aria-hidden="true" />
              {coverImageKey ? 'Change picture' : 'Upload picture'}
            </Button>
            {coverImageKey ? (
              <Button
                variant="ghost"
                onClick={() =>
                  setValue('coverImageKey', null, { shouldDirty: true, shouldValidate: true })
                }
              >
                Remove picture
              </Button>
            ) : null}
          </div>
          {coverProgress !== null ? (
            <p className="text-small text-ink-600 tabular-nums" aria-live="polite">
              Uploading… {Math.round(coverProgress * 100)}%
            </p>
          ) : null}
          {errors.coverImageKey?.message ? (
            <p className="text-small text-danger-600">{errors.coverImageKey.message}</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardLabel>Post</CardLabel>
            <CardDescription>
              Write in plain text. Use the buttons for bold, headings, lists, links and pictures.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="write">
            {/* Phones and tablets switch between writing and the preview; desktops show both. */}
            <TabsList className="lg:hidden">
              <TabsTrigger value="write">Write</TabsTrigger>
              <TabsTrigger value="preview">Preview</TabsTrigger>
            </TabsList>
            <div className="grid gap-6 lg:grid-cols-2">
              <TabsContent
                value="write"
                forceMount
                className="grid content-start gap-2 data-[state=inactive]:hidden lg:pt-0 lg:data-[state=inactive]:grid"
              >
                <div
                  role="toolbar"
                  aria-label="Formatting"
                  className="flex flex-wrap gap-1 rounded-md border border-line bg-subtle p-1"
                >
                  {TOOLBAR.map(({ action, label, Icon }) => (
                    <Button
                      key={action}
                      variant="ghost"
                      size="icon"
                      onClick={() => format(action)}
                      title={label}
                    >
                      <Icon aria-hidden="true" />
                      <span className="sr-only">{label}</span>
                    </Button>
                  ))}
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Picture"
                    loading={bodyImageProgress !== null}
                    onClick={() => bodyImageInput.current?.click()}
                  >
                    <ImagePlus aria-hidden="true" />
                    <span className="sr-only">Add a picture</span>
                  </Button>
                  <input
                    ref={bodyImageInput}
                    type="file"
                    accept={IMAGE_TYPES.join(',')}
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void addBodyImage(file);
                    }}
                  />
                </div>
                <FormField label="Post text" error={errors.body?.message}>
                  <FormControl>
                    <Textarea
                      rows={16}
                      className="font-mono text-body"
                      {...bodyField}
                      ref={(element) => {
                        bodyFieldRef(element);
                        bodyRef.current = element;
                      }}
                    />
                  </FormControl>
                </FormField>
              </TabsContent>
              <TabsContent
                value="preview"
                forceMount
                className="grid content-start gap-2 data-[state=inactive]:hidden lg:pt-0 lg:data-[state=inactive]:grid"
              >
                <p className="text-small font-semibold text-ink-600">Preview</p>
                <div className="min-h-40 rounded-md border border-line bg-paper p-4">
                  {body.trim() ? (
                    <Markdown>{body}</Markdown>
                  ) : (
                    <p className="text-body text-ink-600">
                      The post will appear here as you write.
                    </p>
                  )}
                </div>
              </TabsContent>
            </div>
          </Tabs>
        </CardContent>
      </Card>

      <div className="sticky bottom-3 z-20 flex flex-col gap-3 rounded-lg border border-line bg-paper p-3 shadow-2 sm:flex-row sm:items-center sm:justify-between sm:pl-4">
        <p className="text-small text-ink-600" aria-live="polite">
          {!post
            ? 'New post. It stays a draft until you publish it.'
            : isDirty
              ? published
                ? 'Unsaved changes. Saving updates the website.'
                : 'Unsaved changes.'
              : published
                ? 'Published on the website.'
                : 'Draft. Only Admins can see it.'}
        </p>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {post && !published && !isDirty ? (
            <Button variant="ghost" onClick={() => setConfirm('delete')}>
              <Trash2 aria-hidden="true" />
              Delete draft
            </Button>
          ) : null}
          {post && published && !isDirty ? (
            <Button variant="secondary" onClick={() => setConfirm('unpublish')}>
              Unpublish
            </Button>
          ) : null}
          {!post || isDirty ? (
            <Button type="submit" loading={isSubmitting} disabled={uploading}>
              {published ? 'Save changes' : 'Save draft'}
            </Button>
          ) : null}
          {post && !published && !isDirty ? (
            <Button onClick={() => setConfirm('publish')}>Publish</Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        destructive={confirm === 'delete'}
        title={
          confirm === 'publish'
            ? `Publish “${post?.title ?? ''}” on the website?`
            : confirm === 'unpublish'
              ? `Take “${post?.title ?? ''}” off the website?`
              : `Delete the draft “${post?.title ?? ''}”?`
        }
        description={
          confirm === 'publish'
            ? `Anyone can read it at /news/${slug}, and it shows on the home page as the latest news.`
            : confirm === 'unpublish'
              ? 'The post goes back to draft. Its link stops working until you publish it again.'
              : 'The draft is deleted for good. This cannot be undone.'
        }
        confirmLabel={
          confirm === 'publish'
            ? 'Publish post'
            : confirm === 'unpublish'
              ? 'Take off the website'
              : 'Delete draft'
        }
        onConfirm={runConfirmed}
      />
      {leaveDialog}
    </form>
  );
}
