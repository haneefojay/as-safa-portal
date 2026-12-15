import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown, safeUrl } from './markdown';

const IMAGE = '/api/v1/public/files/news/0b8e8a54-6a4f-4d8e-9a51-2f0c2d9b8f11.webp';

describe('Markdown', () => {
  it('never renders raw HTML, scripts or event handlers', () => {
    const { container } = render(
      <Markdown>{'Hello <script>alert(1)</script> <img src=x onerror="alert(1)"> world'}</Markdown>,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('[onerror]')).toBeNull();
    expect(container.innerHTML).not.toContain('<script');
  });

  it('drops javascript: and data: links but keeps their text', () => {
    render(<Markdown>{'[click](javascript:alert(1)) and [data](data:text/html,hi)'}</Markdown>);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText(/click/)).toBeInTheDocument();
  });

  it('keeps site links and opens other sites in a new tab', () => {
    render(
      <Markdown>{'[Admissions](/admissions) and [WAEC](https://www.waecnigeria.org)'}</Markdown>,
    );
    expect(screen.getByRole('link', { name: 'Admissions' })).toHaveAttribute('href', '/admissions');
    const external = screen.getByRole('link', { name: /WAEC/ });
    expect(external).toHaveAttribute('target', '_blank');
    expect(external).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows images uploaded through the portal and drops any other image', () => {
    render(
      <Markdown>{`![Assembly](${IMAGE})\n\n![Tracker](https://evil.example/pixel.gif)`}</Markdown>,
    );
    const images = screen.getAllByRole('img');
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('src', IMAGE);
    expect(images[0]).toHaveAttribute('loading', 'lazy');
  });

  it('renders lists and tables (GFM) and starts headings at h2', () => {
    render(
      <Markdown>
        {'# Sports day\n\n- Relay\n- Football\n\n| Class | Points |\n| - | - |\n| JSS1 | 12 |'}
      </Markdown>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Sports day' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});

describe('safeUrl', () => {
  it.each([
    ['/news/sports-day', '/news/sports-day'],
    ['https://example.com', 'https://example.com'],
    ['mailto:academy.asfa@gmail.com', 'mailto:academy.asfa@gmail.com'],
    ['tel:+2348058836405', 'tel:+2348058836405'],
    ['javascript:alert(1)', ''],
    [' JavaScript:alert(1)', ''],
    ['//evil.example/x', ''],
    ['vbscript:x', ''],
  ])('%s → %s', (input, expected) => {
    expect(safeUrl(input)).toBe(expected);
  });
});
