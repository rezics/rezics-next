import { useId, useLayoutEffect, useRef, useState } from 'react';
import { DownloadIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { useStudyText } from './reading-sync';
import type { PassageKey, PassageRead, PassageResult } from './passage-directory-read';
import { cardLimit, retryMinutes, studyDeck, type Deck, type StudyCard, type StudySet } from './study-deck';
import { compareCards, mergeCards, readStudyFile, studyFile, type Difference } from './study-file';
import { compareSet, readSet, studySetFile } from './study-set-file';
import { StudySetTransfer } from './study-set-transfer';

type Props = {
  create: (set: StudySet) => Promise<void>;
  deck: Deck;
  reader: string;
  locale: Locale;
  busy: boolean;
  cancel: () => void;
  request: (action: PassageRead['action'], signal: AbortSignal) => Promise<PassageResult | undefined>;
  denied: () => void;
  conflict: () => void;
  apply: (cards: StudyCard[], target: PassageKey, selected: ReadonlySet<string>) => void;
};

const control = 'h-auto min-h-10 max-w-full py-1 whitespace-normal';
type Preview = ReturnType<typeof compareCards> & { name: string; entries: ReturnType<typeof comparisonEntries> };

export function StudyTransfer({ deck, reader, locale, busy, cancel, request, denied, conflict, apply, create }: Props) {
  const sync = useStudyText();
  const [copy, setCopy] = useState(false);
  const [incomingSet, setIncomingSet] = useState<ReturnType<typeof compareSet>>();
  const [preview, setPreview] = useState<Preview>();
  const [selected, setSelected] = useState(new Set<string>());
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const group = useId();
  const [checking, setChecking] = useState<string>();
  const [sources, setSources] = useState(new Map<string, string>());
  const pending = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const disabled = working || busy;
  const { cards } = deck;

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
    return () => pending.current?.abort();
  }, [preview, copy, incomingSet]);

  function begin() {
    pending.current?.abort();
    pending.current = new AbortController();
    setChecking(undefined);
    setNotice('');
    return pending.current.signal;
  }

  // Request current admission without sending the file or reading any bodies.
  async function admitted(signal: AbortSignal) {
    const result = await request({ kind: 'list' }, signal);
    if (signal.aborted) return false;
    if (result?.state === 'listed') return true;
    if (result?.state === 'denied') denied();
    else setNotice(m.library_passage_error());
    return false;
  }

  async function currentDeck(signal: AbortSignal) {
    if (!(await admitted(signal))) return false;
    const current = await studyDeck(reader, signal);
    if (signal.aborted) return false;
    if (current.state !== 'ready') setNotice(m.study_storage());
    else if (current.deck.version !== deck.version) conflict();
    else return true;
    return false;
  }

  async function prepareSet(source: StudySet | File) {
    const signal = begin();
    setWorking(true);
    try {
      if (source instanceof File) {
        const file = await readSet(source, reader);
        if (signal.aborted) return;
        if (!file) return setNotice(m.study_transfer_account());
        if (await currentDeck(signal)) setIncomingSet(compareSet(file, deck));
      } else if (await currentDeck(signal)) {
        downloadLocalBlob(studySetFile(reader, source, cards), 'rezics-study-set.json');
        setNotice(m.library_export_check_downloads());
      }
    } catch {
      if (!signal.aborted) setNotice(source instanceof File ? m.study_copy_invalid() : m.library_export_save_failed());
    } finally {
      if (!signal.aborted) setWorking(false);
    }
  }

  async function prepare(file?: File) {
    const signal = begin();
    setWorking(true);
    try {
      const incoming = file && (await readStudyFile(file, reader));
      if (signal.aborted) return;
      if (file && !incoming) return setNotice(m.study_transfer_account());
      if (!(await currentDeck(signal))) return;
      if (file && incoming) {
        const comparison = compareCards(cards, incoming);
        setSelected(new Set(comparison.additions));
        setPreview({ name: file.name, ...comparison, entries: comparisonEntries(comparison.rows, locale) });
      } else {
        downloadLocalBlob(studyFile(reader, cards), 'rezics-study-cards.json');
        setNotice(m.library_export_check_downloads());
      }
    } catch {
      if (!signal.aborted) setNotice(file ? m.study_transfer_invalid() : m.library_export_save_failed());
    } finally {
      if (!signal.aborted) setWorking(false);
    }
  }

  async function inspect({ key, incoming }: Difference) {
    const signal = begin();
    setChecking(key);
    const result = await request({ kind: 'inspect', target: incoming.target }, signal);
    if (signal.aborted) return;
    if (result?.state === 'denied') return denied();
    setChecking(undefined);
    const status =
      result?.state === 'inspected'
        ? [result.book, result.title].filter(Boolean).join(' · ')
        : result?.state === 'missing'
          ? m.study_transfer_missing()
          : result?.state === 'withheld'
            ? m.library_passage_notebook_target_unavailable()
            : m.library_passage_error();
    setSources((previous) => new Map(previous).set(key, status));
  }

  async function save(commit: () => void | Promise<void>) {
    const signal = begin();
    setWorking(true);
    if (await admitted(signal)) await commit();
    if (!signal.aborted) setWorking(false);
  }

  const title = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
        {copy ? m.study_copy_title() : m.study_transfer_title()}
      </h3>
      <Button variant="ghost" disabled={busy} onClick={cancel}>
        {m.action_cancel()}
      </Button>
    </div>
  );
  const status = <p role="status">{working ? m.library_passage_loading() : notice}</p>;
  if (copy)
    return (
      <>
        {title}
        <StudySetTransfer
          key={incomingSet ? 'preview' : 'choose'}
          sets={deck.sets ?? []}
          preview={incomingSet}
          busy={disabled}
          status={status}
          prepare={prepareSet}
          create={(set) => void save(() => create(set))}
          another={() => {
            setIncomingSet(undefined);
            setNotice('');
          }}
          back={() => {
            setCopy(false);
            setIncomingSet(undefined);
            setNotice('');
          }}
        />
      </>
    );
  if (!preview)
    return (
      <>
        {title}
        <p>
          {m.study_transfer_private()} {m.study_group_file()}
        </p>
        <p>{sync?.logFile ?? m.study_log_transfer()}</p>
        <p>{m.study_window_transfer()}</p>
        {!!cards.length && (
          <Button variant="outline" className={control} disabled={disabled} onClick={() => void prepare()}>
            <DownloadIcon aria-hidden />
            {m.study_transfer_download({ count: cards.length })}
          </Button>
        )}
        <ImportFileField
          label={m.study_transfer_file()}
          accept=".json,application/json"
          disabled={disabled}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void prepare(file);
            else setNotice('');
          }}
        />
        {status}
        <Button
          className={control}
          variant="outline"
          disabled={disabled}
          onClick={() => {
            setNotice('');
            setCopy(true);
          }}
        >
          {m.study_copy_title()}
        </Button>
      </>
    );

  const { rows, identical, additions } = preview;
  const plan = mergeCards(cards, rows, selected);
  return (
    <>
      {title}
      <p>
        <bdi className="font-medium">{preview.name}</bdi> ·{' '}
        {m.study_transfer_compare({ added: additions.length, different: rows.length - additions.length, identical })}
      </p>
      {!!rows.length && (
        <>
          <p>
            {m.study_transfer_scope()} {sync?.changes}
          </p>
          {rows.length > 4 && (
            <div className="flex flex-wrap items-center gap-2">
              {!!additions.length && (
                <Button
                  variant="outline"
                  disabled={disabled}
                  onClick={() => setSelected(new Set(selected.size ? [] : additions))}
                >
                  {selected.size ? m.collection_workbench_clear_selection() : m.study_transfer_select()}
                </Button>
              )}
              <Button variant="ghost" onClick={() => summary.current?.focus()}>
                {m.study_transfer_summary()}
              </Button>
            </div>
          )}
          <ul className="divide-y border-y">
            {preview.entries.map(({ row, reference, comparison }, index) => {
              const { key, local } = row;
              const id = group + '-' + index;
              const description = id + '-source ' + id;
              const source = checking === key ? m.library_passage_loading() : sources.get(key);
              return (
                <li key={key} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 text-muted-foreground">
                    <span id={id + '-source'}>{reference}</span>
                    <Button
                      variant="link"
                      size="sm"
                      aria-describedby={description}
                      disabled={disabled}
                      onClick={() => void inspect(row)}
                    >
                      {m.study_transfer_check()}
                    </Button>
                  </div>
                  {source && (
                    <p role="status" dir="auto">
                      {source}
                    </p>
                  )}
                  <div id={id}>{comparison}</div>
                  <label className="flex min-h-10 w-fit items-center gap-2 font-medium">
                    <Checkbox
                      aria-describedby={description}
                      checked={selected.has(key)}
                      disabled={disabled}
                      onCheckedChange={(checked) => {
                        const change = new Set(selected);
                        if (checked) change.add(key);
                        else change.delete(key);
                        setSelected(change);
                      }}
                    />
                    {local ? m.study_transfer_replace() : m.study_transfer_add()}
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div ref={summary} tabIndex={-1} className="scroll-my-28 space-y-2">
        <p role="status" className="font-medium">
          {m.study_transfer_plan({ add: plan.add, replace: plan.replace, kept: plan.kept })}
        </p>
        {plan.excess > 0 && <p role="alert">{m.study_transfer_limit({ excess: plan.excess, limit: cardLimit })}</p>}
        {status}
        <div className="flex flex-wrap items-center gap-2">
          {!!rows.length && (
            <Button
              className={control}
              disabled={disabled || !plan.first || plan.excess > 0}
              onClick={() =>
                void save(() => {
                  if (plan.first) apply(plan.next, plan.first, selected);
                })
              }
            >
              {m.study_transfer_apply({ count: selected.size })}
            </Button>
          )}
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => {
              begin();
              setSources(new Map());
              setPreview(undefined);
              heading.current?.focus();
            }}
          >
            {m.study_transfer_another()}
          </Button>
        </div>
      </div>
    </>
  );
}

// Build peer-aware labels and date comparisons once. A checkbox change only changes the plan.
function comparisonEntries(rows: Difference[], locale: Locale) {
  const fingerprints = rows.flatMap(({ incoming, local }) =>
    [incoming.range?.fingerprint, local?.range?.fingerprint].filter((value): value is string => !!value),
  );
  const releases = rows.map((row) => row.incoming.target.publicationRevisionId);
  const bookmarks = rows.map((row) => row.incoming.target.id);
  const catalogues = rows.map((row) => row.incoming.target.catalogueId);
  const minutes = new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', unitDisplay: 'short' });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' });
  const days = new Intl.NumberFormat(locale, { style: 'unit', unit: 'day', unitDisplay: 'short' });
  const version = (card: StudyCard, label?: string, exact = false) => (
    <div className="min-w-0 space-y-1">
      {label && <p className="text-sm font-medium">{label}</p>}
      <p dir="auto" className="text-base font-semibold whitespace-pre-wrap">
        {card.prompt}
      </p>
      <p className="text-muted-foreground">
        {card.range
          ? m.study_window_range({ start: card.range.start + 1, end: card.range.end })
          : m.study_window_default()}
        {card.range && <> · {shortenIdentifier(card.range.fingerprint, fingerprints)}</>}
        <br />
        {m.study_history({ reviews: card.reviews, misses: card.misses })}
        {card.reviews > 0 && <> · {card.days ? days.format(card.days) : minutes.format(retryMinutes)}</>}
        <br />
        {m.study_next({ date: exact ? new Date(card.due).toISOString() : date.format(card.due) })}
      </p>
    </div>
  );

  return rows.map((row) => {
    const { incoming, local } = row;
    const { publicationRevisionId: release, id, catalogueId } = incoming.target;
    const same = rows.filter((item) => item.incoming.target.publicationRevisionId === release);
    const reference: string[] = [m.library_passage_release({ ref: shortenIdentifier(release, releases) })];
    if (same.length > 1) reference.push(shortenIdentifier(id, bookmarks));
    if (same.some((item) => item !== row && item.incoming.target.id === id))
      reference.push(shortenIdentifier(catalogueId, catalogues));
    const exact = !!local && local.due !== incoming.due && date.format(local.due) === date.format(incoming.due);
    const comparison = local ? (
      <div className="grid gap-3 sm:grid-cols-2">
        {version(local, m.study_transfer_local(), exact)}
        {version(incoming, m.study_transfer_incoming(), exact)}
      </div>
    ) : (
      version(incoming)
    );
    return { row, comparison, reference: reference.join(' · ') };
  });
}
