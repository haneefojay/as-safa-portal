import type { MeResponse } from '@asafa/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/providers/auth-provider';
import { SchoolProvider } from '@/components/providers/school-provider';
import type { SchoolBrand } from './school-logo';
import { PortalShell } from './portal-shell';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const ADMIN: MeResponse = {
  user: {
    id: '00000000-0000-4000-8000-000000000002',
    role: 'ADMIN',
    displayName: 'Mrs Bisola Adewale',
    mustChangePassword: false,
    loginId: 'badewale',
  },
  profile: { kind: 'ADMIN' },
};

function renderShell(school: SchoolBrand) {
  return render(
    <AuthProvider me={ADMIN}>
      <SchoolProvider school={school}>
        <PortalShell term="First Term, 2026/2027">
          <p>Page</p>
        </PortalShell>
      </SchoolProvider>
    </AuthProvider>,
  );
}

describe('PortalShell school brand', () => {
  it('shows the logo uploaded in Settings in the sidebar and the top bar', () => {
    const logoUrl = '/api/v1/public/files/logo/new.png';
    const { container } = renderShell({ name: 'As-Safa Academy', logoUrl });

    const sidebar = container.querySelector('aside');
    const topBar = container.querySelector('header');
    expect(sidebar?.querySelector('img')).toHaveAttribute('src', logoUrl);
    expect(topBar?.querySelector('img')).toHaveAttribute('src', logoUrl);
    expect(container.querySelectorAll('svg path.fill-brand-600')).toHaveLength(0);
  });

  it('uses the school name from Settings', () => {
    const { container } = renderShell({ name: 'As-Safa Model School', logoUrl: null });
    const sidebar = container.querySelector('aside') as HTMLElement;
    expect(within(sidebar).getByText('As-Safa Model School')).toBeInTheDocument();
  });

  it('falls back to the built-in crest until a logo is uploaded', () => {
    const { container } = renderShell(null);
    expect(container.querySelector('aside img')).toBeNull();
    expect(container.querySelector('aside svg path.fill-brand-600')).not.toBeNull();
    expect(screen.getAllByText('As-Safa Academy').length).toBeGreaterThan(0);
  });
});
