import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ArrowRight, ShieldQuestion } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { AccountSync, useSyncEnabled } from '../../../../account-sync';
import { m } from '../../../../paraglide/messages.js';
import type { Locale } from '../../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { PageHeading } from '../../../../shell/page-heading';
import { subjectHref } from '../../../../subject/subject-href';
import { FicLink } from '../../fic-link';
import { candidateContext } from '../../candidate-context';
import { comparisonHref, subjectId, type ComparisonSearch } from '../address';
import { ComparisonFinder } from '../finder';
import { storyTaskNames } from '../story-names';
import { Confirm, Remove } from './confirm';
import { labels, type Labels } from './copy';
import { GuideDialog } from './guide';
import { ImportGuide } from './import-guide';
import { compareEndings, limits, newCandidate, type Disclosure } from './model';
import { NextChoice } from './next-choice';
import { Rules } from './rules';
import { RankHandoff } from './rank-handoff';
import { useShelf, useTitles } from './store';
import { endingAdapter, endingArea } from './sync';

type Props = {
  locale: Locale;
  owner: string | null;
  current: () => boolean;
  search: ComparisonSearch;
  mode: 'find' | 'routes';
  navigate: (next: ComparisonSearch, replace: boolean) => Promise<void>;
};

export default function StoryComparison(props: Props) {
  const { locale, current, search, owner } = props;
  const account = owner && subjectId.test(owner) ? owner : null;
  const synced = useSyncEnabled(account, endingArea);
  const t = labels(locale, synced);
  // The parent keys this visit to its admitted reader and locale. Keep the adapter across draft changes.
  const adapter = useMemo(
    () => (account ? endingAdapter(account, current, labels(locale)) : null),
    [account, current, locale],
  );
  const shelf = useShelf(owner, search, t, current);
  return (
    <div className="min-w-0 space-y-3">
      <Reading key={shelf.generation} {...props} shelf={shelf} t={t} />
      {adapter && (
        <div className="space-y-2">
          <p className="max-w-prose text-sm text-muted-foreground">{t.sync}</p>
          <AccountSync adapter={adapter} onApplied={shelf.refresh} />
        </div>
      )}
    </div>
  );
}

// A reopened shelf gets new public identity checks and starts without any disclosure or dialog.
function Reading({
  locale,
  current,
  owner,
  mode,
  search,
  navigate,
  shelf,
  t,
}: Props & { shelf: ReturnType<typeof useShelf>; t: Labels }) {
  const names = storyTaskNames[locale];
  const o = { locale };
  const input = useId();
  const rules = useId();
  const [consent, setConsent] = useState<Disclosure>('hidden');
  useEffect(() => setConsent('hidden'), [mode]);
  const { state, dirty, error, put, save, undo, change, blocker, setEditing, conflict, saving } = shelf;
  const { records, paused, retry } = useTitles(state?.draft.titles ?? [], locale, current, () => setConsent('hidden'));
  if (!state) return <p role="status">{m.candidate_loading({}, o)}</p>;
  const { draft } = state;
  const { titles, rule } = draft;
  const find = mode === 'find';
  const other = find ? 'routes' : 'find';
  const destination = { ...search, story: other } as const;
  const disclosure = find ? consent : 'hidden';
  const preferred = Object.values(rule.needs).filter((need) => need === 'prefer').length;
  const rows = titles.map((row) => {
    const record = records[row.id];
    const guide = record ? row.editions[row.active]?.guide : undefined;
    return { row, record, guide, result: compareEndings(guide, rule, disclosure) };
  });
  if (disclosure === 'rank') rows.sort((a, b) => (b.result.preferred ?? -1) - (a.result.preferred ?? -1));
  const peers = identityPeers(
    rows.flatMap(({ record }) => (record ? [record] : [])),
    (record) => record.id,
    (record) => [record.title.text],
  );
  const saveControls = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      {dirty && <span className="text-sm text-muted-foreground">{t.unsaved}</span>}
      {state.previous && (
        <Button className="ui-control-sm" type="button" variant="outline" onClick={undo}>
          {t.undo}
        </Button>
      )}
      {conflict && (
        <Confirm
          t={t}
          title={t.keep}
          explanation={t.conflict}
          action={t.keep}
          confirm={() => void save(false, true)}
          trigger={
            <Button className="ui-control" type="button" disabled={saving}>
              {t.keep}
            </Button>
          }
        />
      )}
      {!state.invalid && !conflict && (
        <Button
          type="button"
          variant={dirty ? 'default' : 'outline'}
          className="ui-control"
          onClick={() => save()}
          disabled={saving || (!dirty && !!state.raw)}
        >
          {state.raw && !dirty ? t.saved : t.save}
        </Button>
      )}
    </div>
  );
  return (
    <div className="min-w-0 space-y-5 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeading className="text-2xl sm:text-3xl">{names[mode]}</PageHeading>
        <a
          className="ui-touch-target inline-flex items-center gap-2 text-sm font-medium text-destination hover:underline"
          href={comparisonHref(locale, destination)}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
            event.preventDefault();
            setConsent('hidden');
            void navigate(destination, false);
          }}
        >
          {names[other]} <ArrowRight aria-hidden className="size-4" />
        </a>
      </div>
      <div
        className={find ? 'grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10' : 'max-w-3xl'}
      >
        <section className="min-w-0 space-y-4">
          <p className="max-w-prose text-muted-foreground">{find ? t.intro : t.play}</p>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-medium" htmlFor={input}>
                {t.add} · {titles.length}/{limits.titles}
              </label>
              {!paused && (
                <ImportGuide
                  t={t}
                  titles={titles}
                  put={(next) => {
                    put(next);
                    setConsent('hidden');
                  }}
                  locale={locale}
                  current={current}
                />
              )}
            </div>
            {titles.length === limits.titles ? (
              <p role="status">{t.capacity}</p>
            ) : (
              <ComparisonFinder
                key={titles.length}
                label={t.add}
                input={input}
                locale={locale}
                current={current}
                disabled={paused}
                exclude={titles.map((item) => item.id)}
                choose={({ id }) => put(newCandidate(id, titles))}
              />
            )}
          </div>
          {find && titles.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <ShieldQuestion className="size-4 shrink-0" aria-hidden /> {t.alert}
                </p>
                <button
                  type="button"
                  className="ui-touch-target text-sm font-medium text-destination hover:underline lg:hidden"
                  onClick={() => document.getElementById(rules)?.focus()}
                >
                  {t.rule}
                </button>
              </div>
              <ChoiceField
                aria-label={t.alert}
                wrap
                value={consent}
                items={[
                  { value: 'hidden', label: t.hide },
                  { value: 'verdict', label: t.verdict },
                  { value: 'rank', label: t.rank },
                ]}
                onValueChange={(value: Disclosure) => setConsent(value)}
              />
            </div>
          )}
          <ul className="divide-y border-y empty:hidden">
            {rows.map(({ row, record, result }) => {
              const name = record?.title.text || m.subject_value_unlabelled({}, o);
              const identity = (
                <ResourceIdentifier
                  locale={locale}
                  label={m.draft_preview_subject_id({}, o)}
                  value={row.id}
                  peers={peers.get(row.id)}
                />
              );
              const title = record && (
                <span className="min-w-0">
                  <bdi lang={record.title.lang}>{name}</bdi>
                  {peers.has(row.id) && identity}
                </span>
              );
              return (
                <li key={row.id} className="min-w-0 space-y-2 py-3">
                  {record ? (
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <div className="min-w-0">
                        <a
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-destination underline-offset-4 hover:underline"
                          href={subjectHref({ id: record.id, label: name }, locale).href}
                        >
                          <bdi lang={record.title.lang}>{name}</bdi>
                          <span className="sr-only"> · {m.catalogue_context_new_tab({}, o)}</span>
                        </a>
                        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                          <span lang={record.type.lang}>{record.type.text}</span>
                          {peers.has(row.id) && identity}
                        </p>
                      </div>
                      {!find && !paused && (
                        <NextChoice
                          row={row}
                          title={title}
                          name={name}
                          t={t}
                          current={current}
                          put={put}
                          changed={!!state.previous && !state.invalid}
                        />
                      )}
                      {find && (
                        <p
                          role="status"
                          className={
                            disclosure === 'hidden' ? 'text-sm text-muted-foreground' : 'text-sm font-semibold'
                          }
                        >
                          {t[result.verdict]}
                          {preferred > 0 && result.preferred !== undefined && (
                            <>
                              {' '}
                              · {t.prefer} {result.preferred}/{preferred}
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  ) : record === null ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span role="status">{m.subject_compare_unavailable({}, o)}</span>
                      {identity}
                      <Button type="button" variant="outline" className="ui-control-sm" onClick={() => retry(row.id)}>
                        {m.subject_section_retry({}, o)}
                      </Button>
                    </div>
                  ) : (
                    <p role="status">{m.candidate_loading({}, o)}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <GuideDialog
                      changed={dirty}
                      row={row}
                      title={title}
                      t={t}
                      find={find}
                      rule={rule}
                      put={put}
                      editing={setEditing}
                      current={current}
                    />
                    {record?.typeId && (
                      <FicLink
                        id={record.id}
                        type={record.typeId}
                        context={candidateContext}
                        locale={locale}
                        inline
                        title={name}
                      />
                    )}
                    {(record || record === null) && (
                      <Remove
                        t={t}
                        title={title ?? identity}
                        remove={() => change({ ...draft, titles: titles.filter((item) => item.id !== row.id) })}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {find && !paused && rows.some(({ record }) => record) && (
            <RankHandoff
              t={t}
              locale={locale}
              current={current}
              records={titles.flatMap(({ id }) => records[id] ?? [])}
            />
          )}
        </section>
        {find && (
          <Rules
            id={rules}
            t={t}
            rule={rule}
            change={(rule) => change({ ...draft, rule })}
            ranked={disclosure === 'rank' ? rows.flatMap(({ guide }) => (guide ? [guide] : [])) : undefined}
          />
        )}
      </div>
      <div
        className={
          'flex flex-wrap items-center justify-between gap-2 border-t bg-background py-3' +
          (dirty ? ' sticky bottom-0 z-10' : '')
        }
      >
        <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          {(!owner || !subjectId.test(owner)) && <p>{t.local}</p>}
          {state.raw !== null && (!dirty || state.invalid) && (
            <Confirm
              t={t}
              title={names[mode]}
              explanation={t.clear}
              action={t.delete}
              confirm={() => save(true)}
              trigger={
                <Button className="ui-control-sm" type="button" variant="ghost">
                  {m.library_subject_clear({}, o)}
                </Button>
              }
            />
          )}
        </div>
        {saveControls}
        {error && (
          <div className="flex w-full flex-wrap items-center gap-x-3 text-sm">
            <p role="alert" className="text-destructive">
              {error}
            </p>
            {(error === t.changed || conflict) && (
              <Confirm
                t={t}
                title={t.reopen}
                explanation={t.discard}
                action={t.reopen}
                confirm={shelf.reopen}
                trigger={
                  <Button className="ui-control-sm" type="button" variant="outline" disabled={saving}>
                    {t.reopen}
                  </Button>
                }
              />
            )}
          </div>
        )}
      </div>
      {blocker.status === 'blocked' && (
        <Confirm
          t={t}
          title={t.unsaved}
          explanation={t.discard}
          action={t.discardButton}
          confirm={blocker.proceed}
          cancel={blocker.reset}
        />
      )}
    </div>
  );
}
