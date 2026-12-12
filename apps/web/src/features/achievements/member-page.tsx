import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Award, LockKeyhole, CircleDashed } from 'lucide-react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { PageHeading } from '../../shell/page-heading';
import { m } from '../../paraglide/messages.js';
import { AchievementDate, AchievementWindow } from './achievement-date';
import type { AchievementMemberRow, AchievementVisibility } from './contracts';
import { AchievementEvidenceList } from './notice-proof';
import { AchievementRequirements } from './requirements';

export type AchievementsPageProps = Readonly<{
  rows: readonly AchievementMemberRow[];
  onSetVisibility: (input: AchievementVisibility) => Promise<void>;
  navigation?: ReactNode;
}>;

function DisplaySettings({
  row,
  onSave,
}: {
  row: AchievementMemberRow;
  onSave: AchievementsPageProps['onSetVisibility'];
}) {
  const id = useId();
  const [draft, setDraft] = useState<Pick<AchievementVisibility, 'profile' | 'inbox'> | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const profile = row.canShowProfile && (draft ?? row).profile;
  const inbox = row.canShowInbox && (draft ?? row).inbox;
  if (row.hidden || (!row.canShowProfile && !row.canShowInbox)) return null;
  const changed = profile !== row.profile || inbox !== row.inbox;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!changed || status === 'saving') return;
    setStatus('saving');
    try {
      await onSave({ key: row.key, profile, inbox });
      setDraft(null);
      setStatus('saved');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <details>
      <NativeDisclosureSummary className="min-h-11 w-fit content-center rounded-md text-sm font-medium text-primary outline-offset-4">
        Display settings
      </NativeDisclosureSummary>
      <form className="pb-3" onSubmit={save}>
        <fieldset className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1" disabled={status === 'saving'}>
          <legend className="sr-only">{row.title}</legend>
          {row.canShowProfile && (
            <div className="flex min-h-11 items-center gap-3">
              <Checkbox
                checked={profile}
                id={`${id}-profile`}
                onCheckedChange={(checked) => {
                  setDraft({ profile: checked, inbox });
                  setStatus('idle');
                }}
              />
              <label className="flex min-h-11 items-center text-sm" htmlFor={`${id}-profile`}>
                Show on my profile
              </label>
            </div>
          )}
          {row.canShowInbox && (
            <div className="flex min-h-11 items-center gap-3">
              <Checkbox
                checked={inbox}
                id={`${id}-inbox`}
                onCheckedChange={(checked) => {
                  setDraft({ profile, inbox: checked });
                  setStatus('idle');
                }}
              />
              <label className="flex min-h-11 items-center text-sm" htmlFor={`${id}-inbox`}>
                Show in my inbox
              </label>
            </div>
          )}
          <div className="flex basis-full flex-wrap gap-2">
            <Button
              className="min-h-11 max-w-full whitespace-normal"
              disabled={status === 'saving' || !changed}
              type="submit"
              variant="outline"
            >
              {status === 'saving' ? 'Saving…' : 'Save display settings'}
            </Button>
            {changed && (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                disabled={status === 'saving'}
                onClick={() => {
                  setDraft(null);
                  setStatus('idle');
                }}
              >
                {m.rw_personal_undo()}
              </Button>
            )}
          </div>
          {status === 'saved' && (
            <p className="text-sm text-muted-foreground" role="status">
              Display settings saved.
            </p>
          )}
          {status === 'failed' && (
            <p className="text-sm text-destructive" role="alert">
              Couldn’t save display settings. Try again.
            </p>
          )}
        </fieldset>
      </form>
    </details>
  );
}

function AchievementRow({
  row,
  onSetVisibility,
}: {
  row: AchievementMemberRow;
  onSetVisibility: AchievementsPageProps['onSetVisibility'];
}) {
  const Icon = row.hidden ? LockKeyhole : row.state === 'in-progress' ? CircleDashed : Award;
  const audience = [
    row.canShowProfile && row.profile && m.settings_profile_heading(),
    row.canShowInbox && row.inbox && m.nav_inbox(),
  ].filter(Boolean);
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 py-5 sm:gap-4">
      <Icon
        aria-hidden="true"
        className={row.state === 'earned' ? 'mt-1 size-5 text-primary' : 'mt-1 size-5 text-muted-foreground'}
      />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="min-w-0 text-lg font-semibold leading-snug wrap-anywhere">{row.title}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {row.state === 'earned' && <span className="font-medium text-primary">Earned</span>}
            {row.state === 'revoked' && <Badge variant="destructive">Revoked</Badge>}
            {row.hidden && <Badge variant="outline">Hidden</Badge>}
          </div>
        </div>
        <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground wrap-anywhere">
          {row.description}
        </p>
        {row.activeWindow && <AchievementWindow {...row.activeWindow} />}
        {row.state === 'in-progress' ? (
          <div className="mt-3 max-w-md">
            <AchievementRequirements requirements={row.requirements} />
          </div>
        ) : (
          <>
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>
                {row.state === 'revoked' && 'Earned '}
                <AchievementDate value={row.earnedAt} />
              </span>
              <span>Version {row.version}</span>
              {row.state === 'earned' && (
                <span>{row.hidden || !audience.length ? m.settings_privacy_private() : audience.join(' · ')}</span>
              )}
            </p>
            {row.state === 'earned' && (
              <DisplaySettings
                key={String(row.canShowProfile) + String(row.canShowInbox)}
                row={row}
                onSave={onSetVisibility}
              />
            )}
            <details>
              <NativeDisclosureSummary className="min-h-11 w-fit content-center rounded-md text-sm font-medium text-primary outline-offset-4">
                Evidence and history
              </NativeDisclosureSummary>
              <div className="grid gap-4 pb-1 text-sm">
                <div>
                  <h3 className="mb-1 font-medium">Qualifying contributions</h3>
                  <AchievementEvidenceList evidence={row.evidence} />
                </div>
                {row.corrections.length > 0 && (
                  <div>
                    <h3 className="mb-1 font-medium">Corrections</h3>
                    <ol className="grid gap-2">
                      {row.corrections.map(({ status, reason, occurredAt }, index) => (
                        <li key={`${occurredAt}:${index}`}>
                          <span className="font-medium">{status === 'revoked' ? 'Revoked' : 'Restored'}</span>
                          {' · '}
                          <AchievementDate value={occurredAt} />
                          <p className="whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{reason}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </details>
          </>
        )}
      </div>
    </li>
  );
}

export function AchievementsPage({ rows, onSetVisibility, navigation }: AchievementsPageProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mx-auto w-full min-w-0 max-w-3xl pb-8 wrap-anywhere">
      <PageHeading id={headingId} tabIndex={-1}>
        Achievements
      </PageHeading>
      {rows.length ? (
        <ul className="mt-5 divide-y divide-border border-y border-border">
          {rows.map((row) => (
            <AchievementRow key={`${row.key}:${row.version}`} row={row} onSetVisibility={onSetVisibility} />
          ))}
        </ul>
      ) : (
        <p role="status" className="mt-5 border-t py-6 text-sm text-muted-foreground">
          You have no achievements to view yet.
        </p>
      )}
      {navigation}
    </section>
  );
}
