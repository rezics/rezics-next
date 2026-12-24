import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Award, LockKeyhole, CircleDashed } from 'lucide-react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { PageHeading } from '../../shell/page-heading';
import { m } from '../../paraglide/messages.js';
import { usePageFind } from '../../search/header-search/page-find';
import { getLocale } from '../../paraglide/runtime.js';
import { AchievementDate, AchievementWindow } from './achievement-date';
import type { AchievementMemberRow, AchievementVisibility } from './contracts';
import { AchievementEvidenceList } from './notice-proof';
import { AchievementRequirements } from './requirements';

export type AchievementsPageProps = Readonly<{
  rows: readonly AchievementMemberRow[];
  onSetVisibility: (input: AchievementVisibility) => Promise<void>;
  navigation?: ReactNode;
}>;

type Display = Pick<AchievementVisibility, 'profile' | 'inbox'>;
type Filter = 'all' | 'earned' | 'editable' | 'corrections';
type TrackDraft = (identity: string, pending: boolean) => void;

function identity(row: AchievementMemberRow) {
  return `${row.key}:${row.version}`;
}

function editable(row: AchievementMemberRow) {
  return row.state === 'earned' && !row.hidden && (row.canShowProfile || row.canShowInbox);
}

function audience(row: AchievementMemberRow, choices: Display) {
  const places = [
    row.canShowProfile && choices.profile && m.settings_profile_heading(),
    row.canShowInbox && choices.inbox && m.nav_inbox(),
  ].filter(Boolean);
  return row.hidden || !places.length ? m.settings_privacy_private() : places.join(' · ');
}

function DisplaySettings({
  row,
  titleId,
  onSave,
  trackDraft,
}: {
  row: AchievementMemberRow;
  titleId: string;
  onSave: AchievementsPageProps['onSetVisibility'];
  trackDraft: TrackDraft;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Display | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const profile = row.canShowProfile && (draft ?? row).profile;
  const inbox = row.canShowInbox && (draft ?? row).inbox;
  const changed = (row.canShowProfile && profile !== row.profile) || (row.canShowInbox && inbox !== row.inbox);
  const key = identity(row);
  useEffect(() => {
    if (!changed) return;
    trackDraft(key, true);
    return () => trackDraft(key, false);
  }, [changed, key, trackDraft]);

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
    <details data-award-display="">
      <NativeDisclosureSummary
        aria-describedby={titleId}
        className="ui-control w-fit cursor-pointer content-center rounded-md text-sm font-medium text-primary outline-offset-4"
      >
        <span>{m.rwearned_settings()}</span>
        {changed && (
          <span className="ms-2 text-sm text-foreground">
            {m.rwearned_draft({ audience: audience(row, { profile, inbox }) })}
          </span>
        )}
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
                {m.rwearned_profile()}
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
                {m.rwearned_inbox()}
              </label>
            </div>
          )}
          <div className="flex basis-full flex-wrap gap-2">
            <Button className="ui-control" disabled={status === 'saving' || !changed} type="submit" variant="outline">
              {status === 'saving' ? m.settings_saving() : m.rwearned_save()}
            </Button>
            {changed && (
              <Button
                type="button"
                variant="ghost"
                className="ui-control"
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
              {m.rwearned_saved()}
            </p>
          )}
          {status === 'failed' && (
            <p className="text-sm text-destructive" role="alert">
              {m.rwearned_failed()}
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
  visible,
  trackDraft,
  returnToSearch,
}: {
  row: AchievementMemberRow;
  onSetVisibility: AchievementsPageProps['onSetVisibility'];
  visible: boolean;
  trackDraft: TrackDraft;
  returnToSearch: () => void;
}) {
  const titleId = useId();
  const Icon = row.hidden ? LockKeyhole : row.state === 'in-progress' ? CircleDashed : Award;
  return (
    <li
      aria-labelledby={titleId}
      hidden={!visible}
      className={visible ? 'grid grid-cols-[auto_minmax(0,1fr)] gap-3 py-5 sm:gap-4' : 'hidden'}
    >
      <Icon
        aria-hidden="true"
        className={row.state === 'earned' ? 'mt-1 size-5 text-primary' : 'mt-1 size-5 text-muted-foreground'}
      />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id={titleId} className="min-w-0 text-lg font-semibold leading-snug wrap-anywhere">
            {row.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {row.state === 'earned' && <span className="font-medium text-primary">{m.rwearned_earned()}</span>}
            {row.state === 'revoked' && <Badge variant="destructive">{m.rwearned_revoked()}</Badge>}
            {row.hidden && <Badge variant="outline">{m.rwearned_hidden()}</Badge>}
          </div>
        </div>
        {row.description && row.description !== row.title ? (
          <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground wrap-anywhere">
            {row.description}
          </p>
        ) : null}
        {row.activeWindow && <AchievementWindow {...row.activeWindow} />}
        {row.state === 'in-progress' ? (
          <div className="mt-3 max-w-md">
            <AchievementRequirements requirements={row.requirements} />
          </div>
        ) : (
          <>
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>
                {row.state === 'revoked' && `${m.rwearned_earned()} `}
                <AchievementDate value={row.earnedAt} />
              </span>
              {row.state === 'earned' && <span>{m.rwearned_current({ audience: audience(row, row) })}</span>}
            </p>
            {editable(row) && (
              <DisplaySettings
                key={String(row.canShowProfile) + String(row.canShowInbox)}
                row={row}
                titleId={titleId}
                onSave={onSetVisibility}
                trackDraft={trackDraft}
              />
            )}
            <details data-award-history="">
              <NativeDisclosureSummary
                aria-describedby={titleId}
                className="ui-control w-fit cursor-pointer content-center rounded-md text-sm font-medium text-primary outline-offset-4"
              >
                <span>{m.rwearned_history()}</span>
                {row.corrections.length > 0 && (
                  <Badge className="ms-2" variant="outline">
                    {m.rwearned_corrections()}
                  </Badge>
                )}
              </NativeDisclosureSummary>
              <div className="grid gap-4 pb-1 text-sm">
                <p className="text-muted-foreground">{m.rwearned_version({ version: row.version })}</p>
                {row.corrections.length > 0 && (
                  <div>
                    <h3 className="sr-only">{m.rwearned_corrections()}</h3>
                    <ol className="grid gap-2">
                      {row.corrections.map(({ status, reason, occurredAt }, index) => (
                        <li key={`${occurredAt}:${index}`}>
                          <span className="font-medium">
                            {status === 'revoked' ? m.rwearned_revoked() : m.rwearned_restored()}
                          </span>
                          {' · '}
                          <AchievementDate value={occurredAt} />
                          <p className="whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{reason}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                <div>
                  <h3 className="mb-1 font-medium">{m.rwearned_contributions()}</h3>
                  <AchievementEvidenceList evidence={row.evidence} />
                </div>
                <Button
                  type="button"
                  variant="link"
                  className="ui-control justify-self-start px-0"
                  onClick={returnToSearch}
                >
                  {m.rwearned_back()}
                </Button>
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
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const inHeader = usePageFind({
    enabled: rows.length > 0,
    label: m.rwearned_search(),
    query,
    onSubmit: setQuery,
  });
  const focusSearch = useCallback(() => {
    const field =
      search.current ??
      list.current?.ownerDocument.querySelector<HTMLInputElement>('[data-list-search] input[type="search"]');
    if (field) field.focus();
    else list.current?.ownerDocument.getElementById(headingId)?.focus();
  }, [headingId]);
  const [filter, setFilter] = useState<Filter>('all');
  const [drafts, setDrafts] = useState<ReadonlySet<string>>(() => new Set());
  const [history, setHistory] = useState<string | null>(null);
  const [jump, setJump] = useState<{ key: string; section: 'display' | 'history' } | null>(null);
  const [firstKey, setFirstKey] = useState(rows[0]?.key);
  // A new native window has its own search. A refresh of this window keeps its controls.
  if (firstKey !== rows[0]?.key) {
    setFirstKey(rows[0]?.key);
    setFilter('all');
    setQuery('');
    setHistory(null);
  }
  const trackDraft = useCallback<TrackDraft>((key, pending) => {
    setDrafts((current) => {
      const next = new Set(current);
      if (pending) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  const normalize = (text: string) => text.normalize('NFC').toLocaleLowerCase(getLocale());
  const term = normalize(query.trim());
  const matches = (row: AchievementMemberRow) =>
    (!term || normalize(row.title).includes(term)) &&
    (filter === 'all' ||
      (filter === 'earned' && row.state === 'earned') ||
      (filter === 'editable' && editable(row)) ||
      (filter === 'corrections' && row.state !== 'in-progress' && row.corrections.length > 0));
  const filters: [Filter, string][] = [
    ['all', m.rwearned_all()],
    ['earned', m.rwearned_earned()],
    ['corrections', m.rwearned_corrections()],
  ];
  if (rows.some(editable)) filters.push(['editable', m.rwearned_editable()]);
  else if (filter === 'editable') setFilter('all');
  const clear = () => {
    setQuery('');
    setFilter('all');
    focusSearch();
  };
  const resume = (row: AchievementMemberRow, section: 'display' | 'history') => (
    <Button
      key={section + identity(row)}
      type="button"
      variant="link"
      className="ui-control justify-start px-0 text-start"
      onClick={() => {
        if (!matches(row)) {
          setQuery('');
          setFilter('all');
        }
        setJump({ key: identity(row), section });
      }}
    >
      {section === 'display'
        ? m.rwearned_resume({ title: row.title })
        : row.hidden
          ? m.rwearned_history()
          : m.rwearned_return({ title: row.title })}
    </Button>
  );
  useLayoutEffect(() => {
    if (!jump) return;
    const index = rows.findIndex((row) => identity(row) === jump.key);
    const details = list.current?.children[index]?.querySelector<HTMLDetailsElement>(`[data-award-${jump.section}]`);
    if (details) {
      details.open = true;
      details.querySelector('summary')?.focus();
    } else focusSearch();
    setJump(null);
  }, [jump, rows, focusSearch]);
  const previous = rows.find((row) => row.state !== 'in-progress' && identity(row) === history);
  const pending = rows.filter((row) => editable(row) && drafts.has(identity(row)));
  const hasResults = rows.some(matches);
  return (
    <section aria-labelledby={headingId} className="mx-auto w-full min-w-0 max-w-3xl pb-8 wrap-anywhere">
      <PageHeading id={headingId} tabIndex={-1}>
        {m.rwearned_title()}
      </PageHeading>
      {rows.length ? (
        <>
          <div className="mt-4 flex min-w-0 flex-wrap items-center gap-2">
            {!inHeader && (
              <Input
                ref={search}
                type="search"
                autoComplete="off"
                aria-label={m.rwearned_search()}
                placeholder={m.rwearned_search()}
                className="min-w-0 flex-1 basis-64"
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
              />
            )}
            <div className="flex min-w-0 flex-wrap gap-1" role="group" aria-label={m.rwearned_title()}>
              {filters.map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  variant={filter === value ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={filter === value}
                  className="ui-control-sm"
                  onClick={() => setFilter(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          {previous && resume(previous, 'history')}
          {pending.length > 0 && (
            <div className="grid max-h-40 min-w-0 justify-items-start overflow-y-auto">
              {pending.map((row) => resume(row, 'display'))}
            </div>
          )}
          {!hasResults && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
              <p role="status" className="text-sm text-muted-foreground">
                {m.rwearned_no_match()}
              </p>
              <Button type="button" variant="outline" className="ui-control" onClick={clear}>
                {m.rw_personal_clear()}
              </Button>
            </div>
          )}
          <ul ref={list} className="mt-3 divide-y divide-border border-y border-border" hidden={!hasResults}>
            {rows.map((row) => (
              <AchievementRow
                key={identity(row)}
                row={row}
                visible={matches(row)}
                trackDraft={trackDraft}
                onSetVisibility={onSetVisibility}
                returnToSearch={() => {
                  setHistory(identity(row));
                  focusSearch();
                }}
              />
            ))}
          </ul>
        </>
      ) : (
        <p role="status" className="mt-5 border-t py-6 text-sm text-muted-foreground">
          {m.rwearned_empty()}
        </p>
      )}
      {navigation}
    </section>
  );
}
