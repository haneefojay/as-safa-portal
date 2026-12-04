'use client';

import {
  type Admin,
  type AdminWithPassword,
  MAX_PAGE_SIZE,
  type Paginated,
  type TemporaryPassword,
} from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EllipsisVertical,
  KeyRound,
  Pencil,
  ShieldCheck,
  UserPlus,
  UserRoundCheck,
  UserRoundX,
} from 'lucide-react';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type Credential, CredentialDialog } from '@/components/credential-dialog';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { Notice } from '@/components/notice';
import { PersonStatusBadge } from '@/components/person-status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { formatDateTime } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { AdminFormDialog } from './admin-form-dialog';

const QUERY_KEY = ['admins'];

type Action = 'add' | 'rename' | 'reset' | 'revoke' | 'restore' | null;

/** FE-1.5: the Super Admin's list of Admin accounts, with every account action on each row. */
export function AdminsManager({ maxAdmins }: { maxAdmins: number }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    // A school has at most a few Admins (active and revoked); one page holds them all.
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<Admin>>('/admins', { signal, query: { pageSize: MAX_PAGE_SIZE } }),
  });
  const [action, setAction] = React.useState<Action>(null);
  // Kept after a dialog closes, so its title does not blank out while it animates away.
  const [target, setTarget] = React.useState<Admin | null>(null);
  const [credential, setCredential] = React.useState<Credential | null>(null);

  const admins = query.data?.items ?? [];
  const activeCount = admins.filter((admin) => admin.status === 'ACTIVE').length;
  const atLimit = activeCount >= maxAdmins;

  function open(next: Exclude<Action, null>, admin: Admin | null) {
    setTarget(admin);
    setAction(next);
  }

  function close(isOpen: boolean) {
    if (!isOpen) setAction(null);
  }

  function refresh() {
    return queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  }

  function showPassword(admin: Admin, password: string) {
    setCredential({
      name: admin.displayName,
      loginIdLabel: 'Username',
      loginId: admin.username,
      password,
    });
  }

  const addButton = (
    <Button onClick={() => open('add', null)} disabled={!query.isSuccess || atLimit}>
      <UserPlus aria-hidden="true" />
      Add Admin
    </Button>
  );

  return (
    <div className="grid gap-4">
      {query.isSuccess && admins.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-body text-ink-600">
            <span className="font-semibold text-ink-900 tabular-nums">
              {activeCount} of {maxAdmins}
            </span>{' '}
            Admin accounts in use
          </p>
          {addButton}
        </div>
      ) : null}

      {atLimit ? (
        <Notice title={`All ${maxAdmins} Admin accounts are in use.`}>
          Revoke an Admin who no longer needs access before you add or restore another.
        </Notice>
      ) : null}

      {query.isPending ? (
        <Card aria-busy="true" aria-label="Loading Admins" className="grid gap-4 p-4">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-12 w-full" />
          ))}
        </Card>
      ) : query.isError ? (
        <ErrorState
          title="Could not load Admins."
          description={friendlyMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : admins.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck />}
          title="No Admins yet."
          description="Add the staff who will manage students, teachers and results."
          action={addButton}
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {admins.map((admin) => (
              <li
                key={admin.id}
                className="flex items-start justify-between gap-3 px-4 py-3 sm:items-center"
              >
                <div className="grid min-w-0 gap-1 sm:grid-cols-[minmax(0,14rem)_minmax(0,10rem)_minmax(0,1fr)] sm:items-center sm:gap-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink-900">{admin.displayName}</p>
                    <p className="truncate text-small text-ink-600">{admin.username}</p>
                  </div>
                  <div>
                    <PersonStatusBadge status={admin.status} />
                  </div>
                  <p className="text-small text-ink-600">
                    {admin.status === 'REVOKED'
                      ? 'Cannot log in'
                      : admin.mustChangePassword
                        ? 'Has not chosen a password yet'
                        : admin.lastLoginAt
                          ? `Last login ${formatDateTime(admin.lastLoginAt)}`
                          : 'Never logged in'}
                  </p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="shrink-0">
                      <EllipsisVertical aria-hidden="true" />
                      <span className="sr-only">Actions for {admin.displayName}</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => open('rename', admin)}>
                      <Pencil aria-hidden="true" />
                      Change name
                    </DropdownMenuItem>
                    {admin.status === 'ACTIVE' ? (
                      <>
                        <DropdownMenuItem onSelect={() => open('reset', admin)}>
                          <KeyRound aria-hidden="true" />
                          Reset password
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem destructive onSelect={() => open('revoke', admin)}>
                          <UserRoundX aria-hidden="true" />
                          Revoke access
                        </DropdownMenuItem>
                      </>
                    ) : (
                      <DropdownMenuItem disabled={atLimit} onSelect={() => open('restore', admin)}>
                        <UserRoundCheck aria-hidden="true" />
                        {atLimit ? 'Restore access (limit reached)' : 'Restore access'}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <AdminFormDialog
        open={action === 'add' || action === 'rename'}
        onOpenChange={close}
        admin={action === 'rename' ? target : null}
        onSubmit={async (values) => {
          if (action === 'rename' && target) {
            await apiClient.patch<Admin>(`/admins/${target.id}`, {
              displayName: values.displayName,
            });
            toast.success('Name saved.');
          } else {
            const created = await apiClient.post<AdminWithPassword>('/admins', values);
            showPassword(created.admin, created.temporaryPassword);
          }
          setAction(null);
          await refresh();
        }}
      />

      <ConfirmDialog
        open={action === 'reset'}
        onOpenChange={close}
        title={`Reset ${target?.displayName ?? ''}’s password?`}
        description="They are logged out on every device and must choose a new password when they next log in. You will see the new password once."
        confirmLabel="Reset password"
        onConfirm={async () => {
          if (!target) return;
          const { temporaryPassword } = await apiClient.post<TemporaryPassword>(
            `/admins/${target.id}/reset-password`,
          );
          setAction(null);
          showPassword(target, temporaryPassword);
          await refresh();
        }}
      />

      <ConfirmDialog
        open={action === 'revoke'}
        onOpenChange={close}
        destructive
        title={`Revoke ${target?.displayName ?? ''}’s access?`}
        description="They are logged out at once and cannot log in again. Their past work stays in the audit log, and you can restore them later."
        confirmLabel="Revoke access"
        onConfirm={async () => {
          if (!target) return;
          await apiClient.post<Admin>(`/admins/${target.id}/revoke`);
          setAction(null);
          toast.success(`${target.displayName}’s access is revoked.`);
          await refresh();
        }}
      />

      <ConfirmDialog
        open={action === 'restore'}
        onOpenChange={close}
        title={`Restore ${target?.displayName ?? ''}’s access?`}
        description="They can log in again with a new password, which you will see once."
        confirmLabel="Restore access"
        onConfirm={async () => {
          if (!target) return;
          const result = await apiClient.post<AdminWithPassword>(`/admins/${target.id}/restore`);
          setAction(null);
          showPassword(result.admin, result.temporaryPassword);
          await refresh();
        }}
      />

      <CredentialDialog credential={credential} onAcknowledge={() => setCredential(null)} />
    </div>
  );
}
