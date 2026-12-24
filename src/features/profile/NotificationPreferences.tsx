import { Field, Select, Skeleton, Switch } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { useNotificationSettingsQuery, useUpdateNotificationSettingsMutation } from '@/features/notifications/api';

/**
 * Settings → Notifications: which types reach this person's devices, and the language of their notifications.
 * Each person on the team has their own; everything still appears in the notification centre.
 */
export function NotificationPreferences() {
  const toast = useToast();
  const { data, isLoading, error } = useNotificationSettingsQuery();
  const [update] = useUpdateNotificationSettingsMutation();
  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (error && isApiError(error) && error.status === 404) return null; // older API
  if (!data) return null;

  const save = async (change: Parameters<typeof update>[0], done: string) => {
    try {
      await update(change).unwrap();
      toast.success(done);
    } catch (err) {
      toast.error('Could not save', err);
    }
  };

  return (
    <div className="space-y-4">
      <Field label="Notification language" hint="New notifications and pushes arrive in this language.">
        <Select value={data.language} onChange={(e) => void save({ language: e.target.value }, 'Language saved')}>
          {data.languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </Select>
      </Field>
      <div>
        <p className="text-sm font-medium">Push to your devices</p>
        <p className="mb-2 text-xs text-ink-muted">Turned-off types still appear in the notification centre.</p>
        <ul className="divide-y divide-line rounded-md border border-line">
          {data.types.map((t) => (
            <li key={t.type} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 text-sm">
                <span className="block font-medium">{t.label}</span>
                {t.hint && <span className="block text-xs text-ink-muted">{t.hint}</span>}
              </span>
              <Switch
                checked={t.push}
                label={`Push: ${t.label}`}
                onChange={(on) => void save({ push: { [t.type]: on } }, on ? `${t.label}: push on` : `${t.label}: notification centre only`)}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
