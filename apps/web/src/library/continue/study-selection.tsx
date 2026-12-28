import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { languageName } from '../../subject/language';
import type { PassageRead, PassageResult } from './passage-directory-read';
import { passageId, promptLimit, type StudyCard, type StudySet } from './study-deck';
import { StudySets, type SetView, type SetWriter } from './study-sets';
import { studyReference } from './study-content';
import { round, type Practice } from './study-practice';

type Props = {
  cards: StudyCard[];
  held: ReadonlySet<string>;
  sets: StudySet[];
  save: SetWriter;
  copied: boolean;
  initial?: Practice['selection'];
  now: number;
  locale: Locale;
  busy: boolean;
  request: (action: PassageRead['action'], signal: AbortSignal) => Promise<PassageResult | undefined>;
  denied: () => void;
  cancel: () => void;
  start: (next: Practice) => void;
};

const pageSize = 8;
const control = 'h-auto min-h-9 max-w-full py-1 whitespace-normal';
const normalize = (text: string) => text.normalize('NFKC').toLowerCase();

function choices(cards: StudyCard[]) {
  const publications = new Map<string, string[]>();
  return cards.map((card) => {
    const key = passageId(card.target);
    const publication = card.target.catalogueId + '/' + card.target.publicationRevisionId;
    const group = publications.get(publication) ?? [];
    group.push(key);
    publications.set(publication, group);
    const reference = studyReference(card.target, cards);
    return { card, key, group, reference, search: normalize([card.prompt, key, reference].join(' ')) };
  });
}

type CheckProps = Pick<Props, 'locale' | 'request' | 'denied'>;

export function useStudyChecks({ locale, request, denied }: CheckProps) {
  const [checking, setChecking] = useState<string>();
  const [sources, setSources] = useState(new Map<string, string>());
  const focused = useRef<HTMLButtonElement | null>(null);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);

  useLayoutEffect(() => {
    const button = focused.current;
    if (button && document.activeElement === button) {
      button.closest('li')?.scrollIntoView({ block: 'nearest' });
    }
  }, [sources]);

  // A source label is evidence for one bookmark only. It never supplies a practice answer.
  async function inspect(card: StudyCard, key: string) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setChecking(key);
    const result = await request({ kind: 'inspect', target: card.target }, controller.signal);
    if (controller.signal.aborted) return;
    if (result?.state === 'denied') return denied();
    setChecking(undefined);
    const label =
      result?.state === 'inspected'
        ? [result.book, result.title, result.language && (languageName(result.language, locale) ?? result.language)]
            .filter(Boolean)
            .join(' · ')
        : result?.state === 'missing'
          ? m.library_passage_missing()
          : result?.state === 'withheld'
            ? m.library_passage_notebook_target_unavailable()
            : m.library_passage_error();
    setSources((previous) => new Map(previous).set(key, label));
  }

  return {
    check(card: StudyCard, key: string) {
      return (
        <Button
          size="sm"
          className={control}
          variant="outline"
          aria-disabled={!!checking}
          onClick={(event) => {
            if (checking) return;
            focused.current = event.currentTarget;
            void inspect(card, key);
          }}
        >
          {m.study_transfer_check()}
        </Button>
      );
    },
    status(key: string) {
      return (
        <div role="status" className="basis-full empty:hidden">
          {checking === key ? m.library_passage_loading() : sources.has(key) && <bdi>{sources.get(key)}</bdi>}
        </div>
      );
    },
  };
}

export function StudyHint({ card, ...props }: CheckProps & { card: StudyCard }) {
  const { check, status } = useStudyChecks(props);
  const key = passageId(card.target);
  return (
    <>
      {check(card, key)}
      {status(key)}
    </>
  );
}

export function StudySelection({
  cards,
  held,
  sets,
  save,
  copied,
  initial,
  now,
  locale,
  busy,
  request,
  denied,
  cancel,
  start,
}: Props) {
  const rows = useMemo(() => choices(cards), [cards]);
  const created = copied ? sets.at(-1) : undefined;
  const [selected, updateSelection] = useState(() => new Set(created?.keys ?? initial?.keys));
  const [view, setView] = useState<SetView>();
  const [name, setName] = useState(created?.name ?? initial?.setName);
  const [notice, setNotice] = useState(created ? m.study_group_saved() : '');
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useRef(false);
  const active = sets.find((set) => set.name === name);
  const dirty = active && (active.keys.length !== selected.size || active.keys.some((key) => !selected.has(key)));
  const [search, setSearch] = useState('');
  const [only, setOnly] = useState(!!created);
  const [page, setPage] = useState(1);
  const { check, status } = useStudyChecks({ locale, request, denied });
  const query = normalize(search.trim());
  const chosen = rows.filter(({ key }) => selected.has(key));
  const matches = only ? chosen : rows.filter((row) => row.search.includes(query));
  const due = chosen.filter(({ card, key }) => card.due <= now && !held.has(key));
  const missed = chosen.filter(({ card }) => card.misses > 0).sort((a, b) => b.card.misses - a.card.misses);
  const pages = Math.ceil(matches.length / pageSize);
  const current = Math.max(1, Math.min(page, pages));
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  function setSelected(keys: Set<string>) {
    setNotice('');
    updateSelection(keys);
  }
  function back() {
    returning.current = true;
    setView(undefined);
  }
  useLayoutEffect(() => {
    if (!view && returning.current) {
      returning.current = false;
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [view]);
  function select(set: StudySet | undefined, message = '') {
    setSelected(new Set(set?.keys));
    setOnly(!!set?.keys.length);
    setName(set?.name);
    setSearch('');
    setPage(1);
    setNotice(message);
    back();
  }
  if (view)
    return (
      <StudySets
        view={view}
        sets={sets}
        active={active}
        cards={cards}
        now={now}
        held={held}
        busy={busy}
        selected={selected}
        save={save}
        cancel={back}
        select={select}
      />
    );

  function begin(items: typeof rows, kind: 'due' | 'all' | 'missed') {
    start(
      round(
        items.map(({ key }) => key),
        { kind, keys: chosen.map(({ key }) => key), ...(active && !dirty && { setName: active.name }) },
      ),
    );
  }

  const actions = (
    <>
      <p role="status" className="text-muted-foreground">
        {m.study_set_effect()} {held.size > 0 && m.study_hold_practice()}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button className={control} disabled={busy || !due.length} onClick={() => begin(due, 'due')}>
          {m.study_set_grade({ count: due.length })}
        </Button>
        <Button
          className={control}
          variant="outline"
          disabled={busy || !chosen.length}
          onClick={() => begin(chosen, 'all')}
        >
          {m.study_set_practice({ count: chosen.length })}
        </Button>
        <Button
          className={control}
          variant="outline"
          disabled={busy || !missed.length}
          onClick={() => begin(missed, 'missed')}
        >
          {m.study_practice_start({ count: missed.length })}
        </Button>
      </div>
    </>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 scroll-my-36 text-lg font-semibold" tabIndex={-1} ref={heading}>
          {active ? <bdi>{active.name}</bdi> : m.study_set_choose()}
        </h3>
        <Button variant="ghost" disabled={busy} onClick={cancel}>
          {m.action_cancel()}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {sets.length > 0 && (
          <Button className={control} size="sm" variant="outline" disabled={busy} onClick={() => setView('list')}>
            {m.study_group_list({ count: sets.length })}
          </Button>
        )}
        {active && (
          <Button className={control} size="sm" variant="outline" disabled={busy} onClick={() => setView('edit')}>
            {m.study_group_edit()}
          </Button>
        )}
        {!!cards.length && (
          <Button
            className={control}
            size="sm"
            variant="ghost"
            disabled={busy || !chosen.length}
            onClick={() => setView('new')}
          >
            {active ? m.study_group_copy() : m.study_group_new()}
          </Button>
        )}
      </div>
      {!!active?.retired && <p>{m.study_group_retired({ count: active.retired })}</p>}
      {(dirty || notice) && <p role="status">{dirty ? m.study_group_unsaved() : notice}</p>}
      {!cards.length ? (
        <p>{m.study_empty()}</p>
      ) : (
        <>
          {active && actions}
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              className="min-w-0 flex-[1_1_12rem] bg-background"
              maxLength={promptLimit}
              autoComplete="off"
              placeholder={m.study_set_search()}
              aria-label={m.study_set_search()}
              value={search}
              onChange={(event) => {
                setOnly(false);
                setSearch(event.target.value);
                setPage(1);
              }}
            />
            <label className="flex min-h-10 items-center gap-2">
              <Checkbox
                checked={only}
                onCheckedChange={(checked) => {
                  setOnly(checked);
                  setSearch('');
                  setPage(1);
                }}
              />
              {m.library_subject_show_selected()} · {chosen.length}
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1">
            {!only && (
              <Button
                variant="outline"
                size="sm"
                className={control}
                disabled={!matches.some(({ key }) => !selected.has(key))}
                onClick={() => setSelected(new Set([...selected, ...matches.map(({ key }) => key)]))}
              >
                {m.study_set_matches({ count: matches.length })}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className={control}
              disabled={!chosen.length}
              onClick={() => {
                setSelected(new Set());
                setOnly(false);
                setPage(1);
              }}
            >
              {m.collection_workbench_clear_selection()}
            </Button>
          </div>
          {matches.length ? (
            <ul
              key={JSON.stringify([query, only, current])}
              className="max-h-[32dvh] sm:max-h-[40dvh] divide-y overflow-y-auto rounded-lg border bg-background px-3"
            >
              {matches.slice((current - 1) * pageSize, current * pageSize).map(({ card, key, reference, group }) => (
                <li key={key} className="flex scroll-my-2 flex-wrap items-center gap-x-2 py-2">
                  <label className="flex min-h-11 min-w-0 flex-[1_1_14rem] items-start gap-2 py-1">
                    <Checkbox
                      className="mt-1"
                      checked={selected.has(key)}
                      onCheckedChange={(checked) => {
                        const next = new Set(selected);
                        if (checked) next.add(key);
                        else next.delete(key);
                        setSelected(next);
                      }}
                    />
                    <span className="grid min-w-0 gap-0.5">
                      <bdi className="text-base font-medium">{card.prompt}</bdi>
                      <span className="text-muted-foreground">{reference}</span>
                      <span className="text-muted-foreground">
                        {held.has(key) && <>{m.study_hold_label()} · </>}
                        {card.due <= now ? m.study_due() : m.study_next({ date: date.format(card.due) })}
                        {' · '}
                        {m.study_history({ reviews: card.reviews, misses: card.misses })}
                      </span>
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {check(card, key)}
                    {group.length > 1 && (
                      <Button
                        size="sm"
                        className={control}
                        variant="ghost"
                        disabled={group.every((id) => selected.has(id))}
                        onClick={() => setSelected(new Set([...selected, ...group]))}
                      >
                        {m.study_set_publication({ count: group.length })}
                      </Button>
                    )}
                  </div>
                  {status(key)}
                </li>
              ))}
            </ul>
          ) : (
            <p role="status">{m.search_no_results()}</p>
          )}
          {pages > 1 && (
            <CataloguePageNavigation
              page={current}
              pages={pages}
              onPageChange={setPage}
              labels={{
                navigation: m.study_set_choose(),
                previous: m.library_import_previous_page(),
                next: m.library_next_page(),
                page: (number) => m.library_import_numbered_page({ number }),
              }}
            />
          )}
          {!active && actions}
        </>
      )}
    </>
  );
}
