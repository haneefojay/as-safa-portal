import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';

/** Images in a post must be ones uploaded through the portal (`POST /news/images`). */
export const NEWS_IMAGE_PREFIX = '/api/v1/public/files/news/';

/**
 * Only same-site paths and http(s), mailto and tel links survive; anything else (javascript:,
 * data:, vbscript:) becomes an empty href. Exported for tests.
 */
export function safeUrl(url: string): string {
  const value = url.trim();
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  if (value.startsWith('#')) return value;
  return /^(https?:|mailto:|tel:)/i.test(value) ? value : '';
}

function isExternal(href: string): boolean {
  return /^https?:/i.test(href);
}

const components: Components = {
  // The page title is the only h1, so a post's headings start at h2.
  h1: ({ node: _node, ...props }) => <h2 {...props} />,
  h2: ({ node: _node, ...props }) => <h3 {...props} />,
  h3: ({ node: _node, ...props }) => <h4 {...props} />,
  a: ({ node: _node, href, children, ...props }) => {
    const safe = href ? safeUrl(href) : '';
    if (!safe) return <span>{children}</span>;
    return (
      <a
        {...props}
        href={safe}
        {...(isExternal(safe) ? { rel: 'noopener noreferrer', target: '_blank' } : {})}
      >
        {children}
        {isExternal(safe) ? <span className="sr-only"> (opens in a new tab)</span> : null}
      </a>
    );
  },
  img: ({ node: _node, src, alt }) => {
    if (typeof src !== 'string' || !src.startsWith(NEWS_IMAGE_PREFIX)) return null;
    // Images are already resized to WebP by the API (BE-8.1); next/image adds nothing here.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt ?? ''} loading="lazy" decoding="async" />;
  },
};

/**
 * A news post body (FE-8.1, FE-8.3 preview). Raw HTML in the Markdown is never rendered
 * (react-markdown escapes it) and the output is sanitised as well (rehype-sanitize, security
 * doc). Renders on the server for the website, so public pages ship no Markdown JavaScript.
 */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn('prose-news', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        urlTransform={safeUrl}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
