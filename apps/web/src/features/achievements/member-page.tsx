import { useId, useState, type FormEvent } from 'react';
import { Award, ChevronDown, LockKeyhole } from 'lucide-react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { AchievementDate } from './achievement-date';
import { achievementSourceLabel, type AchievementMemberRow, type AchievementVisibility } from './contracts';
import { AchievementRequirements } from './requirements';

export type AchievementsPageProps = Readonly<{
  rows: readonly AchievementMemberRow[];
  onSetVisibility: (input: AchievementVisibility) => Promise<void>;
  onLoadMore?: () => Promise<void>;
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
  const { profile, inbox } = draft ?? row;
  if (!row.canShowProfile && !row.canShowInbox) return null;

  async function save(event: FormEvent) {
    event.preventDefault();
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
    <form className="border-t border-border pt-4" onSubmit={save}>
      <fieldset className="grid gap-1" disabled={status === 'saving'}>
        <legend className="mb-1 text-sm font-medium">Display settings</legend>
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
        <Button
          className="w-fit"
          disabled={status === 'saving' || (profile === row.profile && inbox === row.inbox)}
          type="submit"
          variant="outline"
        >
          {status === 'saving' ? 'Saving…' : 'Save display settings'}
        </Button>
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
  );
}

function AchievementRow({
  row,
  onSetVisibility,
}: {
  row: AchievementMemberRow;
  onSetVisibility: AchievementsPageProps['onSetVisibility'];
}) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 py-5 sm:gap-4">
      <span
        aria-hidden="true"
        className={`grid size-10 place-content-center rounded-xl sm:size-11 ${row.state === 'earned' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}
      >
        {row.hidden ? <LockKeyhole className="size-5" /> : <Award className="size-5" />}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{row.title}</h2>
          {row.state === 'earned' && <Badge variant="secondary">Earned</Badge>}
          {row.state === 'revoked' && <Badge variant="destructive">Revoked</Badge>}
          {row.hidden && <Badge variant="outline">Hidden</Badge>}
          {row.state === 'earned' && !row.hidden && !row.canShowProfile && <Badge variant="outline">Private</Badge>}
        </div>
        <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{row.description}</p>
        {row.state === 'in-progress' ? (
          <div className="mt-4 max-w-sm">
            <AchievementRequirements requirements={row.requirements} />
          </div>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted-foreground">
              Earned <AchievementDate value={row.earnedAt} />
            </p>
            <details className="group mt-2">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-md text-sm font-medium text-primary outline-offset-4 [&::-webkit-details-marker]:hidden">
                Evidence and history
                <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
              </summary>
              <div className="grid gap-4 pb-1 text-sm">
                <div>
                  <h3 className="mb-1 font-medium">Qualifying contributions</h3>
                  <ul className="grid gap-2">
                    {row.evidence.map(({ source, reference, occurredAt }) => (
                      <li key={`${source}:${reference}`}>
                        <span>{achievementSourceLabel[source]}</span>
                        <span className="block text-muted-foreground">
                          <span className="font-mono text-xs [overflow-wrap:anywhere]">{reference}</span>
                          {' · '}
                          <AchievementDate value={occurredAt} />
                        </span>
                      </li>
                    ))}
                  </ul>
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
                {row.state === 'earned' && <DisplaySettings row={row} onSave={onSetVisibility} />}
              </div>
            </details>
          </>
        )}
      </div>
    </li>
  );
}

export function AchievementsPage({ rows, onSetVisibility, onLoadMore }: AchievementsPageProps) {
  const headingId = useId();
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  async function loadMore() {
    setLoading(true);
    setLoadFailed(false);
    try {
      await onLoadMore?.();
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section aria-labelledby={headingId} className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl font-semibold tracking-tight" id={headingId}>
        Achievements
      </h1>
      {rows.length ? (
        <ul className="mt-5 divide-y divide-border border-y border-border">
          {rows.map((row) => (
            <AchievementRow key={`${row.key}:${row.version}`} row={row} onSetVisibility={onSetVisibility} />
          ))}
        </ul>
      ) : (
        <p className="mt-5 rounded-xl border border-border p-4 text-sm text-muted-foreground">
          You have no achievements to view yet.
        </p>
      )}
      {onLoadMore && (
        <Button className="mt-4" disabled={loading} onClick={() => void loadMore()} variant="outline">
          {loading ? 'Loading…' : 'Load more achievements'}
        </Button>
      )}
      {loadFailed && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          Couldn’t load more achievements. Try again.
        </p>
      )}
    </section>
  );
}
