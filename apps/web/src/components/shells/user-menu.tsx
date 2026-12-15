'use client';

import { ChevronsUpDown, LogOut, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from '@/components/ui/sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/components/providers/auth-provider';
import { ROLE_LABEL } from '@/config/navigation';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { cn } from '@/lib/utils';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ''}${parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : ''}`.toUpperCase();
}

function profileHref(role: string): string | null {
  if (role === 'TEACHER') return '/teacher/profile';
  if (role === 'STUDENT') return '/student/profile';
  return null;
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-initials={initials(name)}
      className={cn(
        'inline-flex size-9 before:content-[attr(data-initials)] shrink-0 items-center justify-center rounded-full bg-brand-100 text-small font-semibold text-brand-800',
        className,
      )}
    >
      {/* Drawn from CSS content so the initials stay a picture: the menu's name is the full name. */}
    </span>
  );
}

/** Name, role and log out. `compact` shows only the avatar (mobile top bar). */
export function UserMenu({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const profile = profileHref(user.role);

  async function logout() {
    setPending(true);
    try {
      await apiClient.post('/auth/logout');
      router.replace('/login');
      router.refresh();
    } catch (error) {
      setPending(false);
      toast.error(friendlyMessage(error));
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'flex min-h-11 items-center gap-3 rounded-md text-left hover:bg-subtle',
          compact ? 'p-1' : 'w-full p-2',
        )}
        aria-label={compact ? `Account: ${user.displayName}` : undefined}
      >
        <Avatar name={user.displayName} />
        {compact ? null : (
          <>
            <span className="grid min-w-0 flex-1">
              <span className="truncate text-small font-semibold text-ink-900">
                {user.displayName}
              </span>
              <span className="truncate text-micro font-normal text-ink-600">
                {ROLE_LABEL[user.role]}
              </span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-ink-600" aria-hidden="true" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={compact ? 'end' : 'start'}
        side={compact ? 'bottom' : 'top'}
        className="w-60"
      >
        <DropdownMenuLabel className="grid gap-0.5">
          <span className="text-small font-semibold text-ink-900">{user.displayName}</span>
          <span className="font-normal">Login ID {user.loginId}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {profile ? (
          <DropdownMenuItem asChild>
            <Link href={profile}>
              <User aria-hidden="true" />
              My profile
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          disabled={pending}
          onSelect={(event) => {
            event.preventDefault();
            void logout();
          }}
        >
          <LogOut aria-hidden="true" />
          {pending ? 'Logging out…' : 'Log out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
