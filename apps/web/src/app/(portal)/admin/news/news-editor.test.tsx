import type { NewsPost } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { NewsEditor } from './news-editor';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/news',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const draft: NewsPost = {
  id: '5b0f8f6e-3f43-4d32-9d5a-0d6f5f1a2b3c',
  title: 'Inter-house sports day',
  slug: 'inter-house-sports-day',
  excerpt: 'Red House won the relay.',
  body: 'The **whole school** came out.',
  coverImageKey: null,
  coverImageUrl: null,
  status: 'DRAFT',
  publishedAt: null,
  createdAt: '2026-12-10T09:00:00.000Z',
  updatedAt: '2026-12-10T09:00:00.000Z',
  author: { id: '0f4b8c1e-8a2d-4f6e-9b3a-1c2d3e4f5a6b', name: 'Mrs Bisi Adeyemi' },
};

function renderEditor(post: NewsPost | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <NewsEditor post={post} />
    </QueryClientProvider>,
  );
  return { user };
}

describe('NewsEditor', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks before publishing, then publishes', async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ ...draft, status: 'PUBLISHED', publishedAt: draft.updatedAt });
    const { user } = renderEditor(draft);

    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(
      await screen.findByText(/Anyone can read it at \/news\/inter-house-sports-day/),
    ).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Publish post' }));
    expect(post).toHaveBeenCalledWith(`/news/${draft.id}/publish`);
  });

  it('offers Delete for drafts only', () => {
    renderEditor(draft);
    expect(screen.getByRole('button', { name: 'Delete draft' })).toBeInTheDocument();
  });

  it('offers Unpublish, not Delete, for a published post', () => {
    renderEditor({ ...draft, status: 'PUBLISHED', publishedAt: draft.updatedAt });
    expect(screen.queryByRole('button', { name: 'Delete draft' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
  });

  it('previews the Markdown as the website shows it', () => {
    renderEditor(draft);
    expect(screen.getByText('whole school').tagName).toBe('STRONG');
  });

  it('saves a new post as a draft and opens it', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(draft);
    const { user } = renderEditor(null);
    await user.type(screen.getByLabelText('Title'), draft.title);
    await user.type(screen.getByLabelText('Summary'), draft.excerpt);
    await user.type(screen.getByLabelText('Post text'), 'Pupils ran.');
    expect(screen.getByText('/news/inter-house-sports-day')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(post).toHaveBeenCalledWith('/news', {
      title: draft.title,
      excerpt: draft.excerpt,
      body: 'Pupils ran.',
      coverImageKey: null,
    });
    expect(replace).toHaveBeenCalledWith(`/admin/news/${draft.id}`);
  });
});
