import { useEffect, useState } from 'react';
import { Pause, Pencil, Play, Plus, ShieldCheck, Trash2, UsersRound } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, Dialog, Field, Input, Select } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import type { TeamMember } from '@/types/api';
import { formatRelative, initials } from '@/utils/format';
import { useAddTeamMemberMutation, useGetTeamQuery, useRemoveTeamMemberMutation, useUpdateTeamMemberMutation } from './api';

type MemberRole = TeamMember['role'];

/** What each role may do; the API enforces the same split (accounts/team.py in api-services). */
export const ROLE_INFO: Record<MemberRole, { label: string; summary: string; can: string[]; cannot: string[] }> = {
  manager: {
    label: 'Manager',
    summary: 'Runs the shop day to day.',
    can: ['Orders, POS, bookings and deliveries', 'Products, stock and services', 'Customers, coupons and reports', 'Store hours, profile and open/close'],
    cannot: ['Wallet, withdrawals and bank accounts', 'Subscription & billing', 'Verification documents', 'The team'],
  },
  staff: {
    label: 'Staff',
    summary: 'Works the counter.',
    can: ['Orders, POS and bookings', 'Printing orders', 'Customer messages and notifications', 'Look up products and prices'],
    cannot: ['Change products, prices or stock', 'Reports, customers and revenue', 'Store settings', 'Money and the team'],
  },
};

/** 10-digit Indian mobile, from what was typed (spaces, +91, a leading 0). */
export function tenDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

function MemberDialog({ open, member, onClose }: { open: boolean; member: TeamMember | null; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<MemberRole>('staff');
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [add, addState] = useAddTeamMemberMutation();
  const [update, updateState] = useUpdateTeamMemberMutation();

  useEffect(() => {
    if (!open) return;
    setName(member?.name ?? '');
    setPhone(member ? member.phone.replace(/^\+91/, '') : '');
    setRole(member?.role ?? 'staff');
    setPhoneError(undefined);
  }, [open, member]);

  const digits = member ? 'ok' : tenDigits(phone);
  const valid = name.trim().length >= 2 && Boolean(digits);

  const save = async () => {
    setPhoneError(undefined);
    try {
      if (member) {
        await update({ id: member.id, name: name.trim(), role }).unwrap();
        toast.success('Saved', name.trim());
      } else {
        await add({ name: name.trim(), phone: `+91${digits}`, role }).unwrap();
        toast.success(`${name.trim()} added`, `They can sign in now with +91 ${digits} and the OTP sent to that number.`);
      }
      onClose();
    } catch (err) {
      const field = isApiError(err) ? err.fieldErrors?.phone : undefined;
      if (field) setPhoneError(field);
      else toast.error(member ? 'Could not save' : 'Could not add', err);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={member ? `Edit ${member.name}` : 'Add a team member'}
      description={member ? undefined : 'They sign in to this portal with their own mobile number and OTP, and work in your shop.'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={addState.isLoading || updateState.isLoading} disabled={!valid} onClick={save}>
            {member ? 'Save' : 'Add member'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
        </Field>
        <Field label="Mobile number" required={!member} hint={member ? 'To change the number, remove them and add the new one.' : '10-digit Indian number'} error={phoneError}>
          <Input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" disabled={Boolean(member)} />
        </Field>
        <Field label="Role" required className="sm:col-span-2" hint={ROLE_INFO[role].summary}>
          <Select value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
            <option value="staff">Staff</option>
            <option value="manager">Manager</option>
          </Select>
        </Field>
      </div>
      <RoleCompare className="mt-4" highlight={role} />
    </Dialog>
  );
}

function RoleCompare({ className, highlight }: { className?: string; highlight?: MemberRole }) {
  return (
    <div className={`grid gap-3 sm:grid-cols-2 ${className ?? ''}`}>
      {(Object.keys(ROLE_INFO) as MemberRole[]).map((r) => (
        <div key={r} className={`rounded-md border p-3 text-sm ${highlight === r ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-900/10' : 'border-line'}`}>
          <p className="font-medium">{ROLE_INFO[r].label}</p>
          <p className="mt-1 text-xs text-ink-subtle">Can</p>
          <ul className="list-disc pl-4 text-ink-muted">
            {ROLE_INFO[r].can.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-ink-subtle">Can't</p>
          <ul className="list-disc pl-4 text-ink-muted">
            {ROLE_INFO[r].cannot.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function TeamPage() {
  const toast = useToast();
  const { data, isLoading, isFetching, error, refetch } = useGetTeamQuery();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [update] = useUpdateTeamMemberMutation();
  const [remove, removeState] = useRemoveTeamMemberMutation();

  const openDialog = (m: TeamMember | null) => {
    setEditing(m);
    setDialogOpen(true);
  };

  const togglePaused = async (m: TeamMember) => {
    try {
      await update({ id: m.id, is_active: !m.is_active }).unwrap();
      toast.success(m.is_active ? `${m.name} paused` : `${m.name} can sign in again`, m.is_active ? 'They were signed out on every device.' : undefined);
    } catch (err) {
      toast.error('Could not change access', err);
    }
  };

  const full = data ? !data.can_add : false;

  return (
    <>
      <PageHeader
        title="Team"
        description="People who sign in to this portal to help run your shop. Each signs in with their own mobile number."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => openDialog(null)} disabled={!data || full}>
            Add member
          </Button>
        }
      />
      <div className="space-y-5">
        {data && (
          <Card>
            <CardBody className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p>
                <span className="font-semibold tabular">
                  {data.used} of {data.limit}
                </span>{' '}
                team seats used <span className="text-ink-subtle">(besides you, the owner)</span>
              </p>
              {full && <Badge tone="warning">Your plan's team limit is reached. Remove someone, or ask us about a bigger plan.</Badge>}
            </CardBody>
          </Card>
        )}
        <Card>
          <CardHeader title="Members" />
          <DataTable
            rows={data?.members}
            loading={isLoading || isFetching}
            error={error}
            onRetry={refetch}
            rowKey={(m) => m.id}
            empty={
              <EmptyState
                icon={<UsersRound className="h-5 w-5" />}
                title="Just you so far"
                description="Add a manager or counter staff. They get their own sign-in, and never see your wallet or bank details."
              />
            }
            columns={[
              {
                key: 'name',
                header: 'Member',
                cell: (m) => (
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">{initials(m.name)}</span>
                    <div>
                      <p className="font-medium">{m.name}</p>
                      <p className="text-xs text-ink-subtle">{m.phone}</p>
                    </div>
                  </div>
                ),
              },
              { key: 'role', header: 'Role', cell: (m) => <Badge tone={m.role === 'manager' ? 'info' : 'neutral'}>{m.role_label}</Badge> },
              {
                key: 'status',
                header: 'Access',
                cell: (m) => (m.is_active ? <Badge tone="success">Active</Badge> : <Badge tone="warning">Paused</Badge>),
              },
              { key: 'seen', header: 'Last sign-in', hideOnMobile: true, cell: (m) => (m.last_seen_at ? formatRelative(m.last_seen_at) : 'Not yet') },
              {
                key: 'actions',
                header: '',
                align: 'right',
                cell: (m) => (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" aria-label={`Edit ${m.name}`} onClick={() => openDialog(m)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={m.is_active ? `Pause ${m.name}` : `Resume ${m.name}`} onClick={() => void togglePaused(m)}>
                      {m.is_active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => setRemoving(m)}>
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="What each role can do" description="Only you, the owner, see money, documents and the team." actions={<ShieldCheck className="h-4 w-4 text-ink-subtle" />} />
          <CardBody>
            <RoleCompare />
          </CardBody>
        </Card>
      </div>
      <MemberDialog open={dialogOpen} member={editing} onClose={() => setDialogOpen(false)} />
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        tone="danger"
        loading={removeState.isLoading}
        title={removing ? `Remove ${removing.name}?` : ''}
        description="They are signed out on every device and can no longer sign in to your shop. Orders they handled stay as they are."
        confirmLabel="Remove"
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove(removing.id).unwrap();
            toast.success('Removed from your team', removing.name);
            setRemoving(null);
          } catch (err) {
            toast.error('Could not remove', err);
          }
        }}
      />
    </>
  );
}
