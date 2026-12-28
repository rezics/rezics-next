import { useLayoutEffect, useRef, useState } from 'react';
import { NotebookPenIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@rezics/ui/shadcn/combobox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { useReadingSync, useSyncText } from './reading-sync';
import { comparisonLabels, PairReferences } from './comparison-reference';
import type { PassageResult } from './passage-directory-read';
import type { Comparison } from './passage-directory-return';
import { ComparisonTransfer } from './comparison-transfer';
import {
  comparisonNotes,
  comparisonNotesSync,
  noteLimit,
  observationLimit,
  pairId,
  type ComparisonNote,
} from './comparison-notes';

type Pair = ComparisonNote['pair'];
type Props = {
  reader: string | null;
  enabled: boolean;
  admitted: boolean;
  opening: boolean;
  pair: Comparison | undefined;
  change: (pair: Pair) => void;
  check: (signal: AbortSignal) => Promise<PassageResult | undefined>;
  denied: () => void;
};

function FindNote({ rows, disabled, change }: { rows: ComparisonNote[]; disabled: boolean; change: Props['change'] }) {
  const label = m.library_comparison_find();
  const peers = rows.flatMap(({ pair }) => pair);
  return (
    <>
      <span className="flex items-center gap-2 font-medium">
        <NotebookPenIcon aria-hidden className="size-4" />
        {m.library_comparison_notes()} · {rows.length}
      </span>
      <Combobox
        items={rows}
        disabled={disabled}
        value={null}
        itemToStringLabel={(item: ComparisonNote) =>
          [item.text || m.library_pair_saved(), ...item.pair.flatMap((target) => comparisonLabels(target, peers))].join(
            ' ',
          )
        }
        onValueChange={(item: ComparisonNote | null) => {
          if (item) change([{ ...item.pair[0] }, { ...item.pair[1] }]);
        }}
      >
        <ComboboxInput
          aria-label={label}
          placeholder={label}
          className="min-w-0 flex-[1_1_14rem] max-sm:order-last bg-background max-sm:basis-full"
        />
        <ComboboxContent>
          <ComboboxEmpty>{m.search_no_results()}</ComboboxEmpty>
          <ComboboxList aria-label={label}>
            {(item: ComparisonNote) => (
              <ComboboxItem key={pairId(item.pair)} value={item}>
                <span className="grid min-w-0 gap-1 wrap-anywhere">
                  <bdi>{item.text || m.library_pair_saved()}</bdi>
                  <PairReferences pair={item.pair} peers={peers} />
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </>
  );
}

export function useComparisonNotes({ reader, enabled, admitted, opening, pair, change, check, denied }: Props) {
  const [rows, setRows] = useState<ComparisonNote[]>();
  const [revision, setRevision] = useState(0);
  const [transferring, setTransferring] = useState(false);
  const [failure, setFailure] = useState<'conflict' | 'unavailable' | 'full' | 'access'>();
  const [draft, setDraft] = useState<string | null>();
  const [saving, setSaving] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focus = useRef(false);
  const selected = pair?.length === 2 ? pair : undefined;
  const saved = selected && rows?.find((row) => pairId(row.pair) === pairId(selected));
  const active = enabled && !!reader && (admitted || !!rows);
  const editing = active && draft !== undefined;
  const busy = saving || opening;
  const sync = useSyncText(reader, 'comparison-notes');
  const control = useReadingSync(reader, comparisonNotesSync, !active || transferring || editing || busy, () =>
    setRevision((n) => n + 1),
  );

  useLayoutEffect(() => {
    if (!active || !reader) {
      setTransferring(false);
      setRows(undefined);
      setFailure(undefined);
      setDraft(undefined);
      setSaving(false);
      focus.current = false;
      return;
    }
    const task = new AbortController();
    controller.current = task;
    void comparisonNotes(reader, task.signal).then((result) => {
      if (task.signal.aborted) return;
      if (result.state !== 'ready') return setFailure(result.state);
      setRows(result.rows);
      setFailure(undefined);
    });
    return () => task.abort();
  }, [reader, active, revision]);

  useLayoutEffect(() => {
    if (!focus.current || !panel.current) return;
    focus.current = false;
    (panel.current.querySelector('textarea') ?? panel.current).focus({ preventScroll: true });
    panel.current.scrollIntoView({ block: 'nearest' });
  });

  function edit(value?: string | null) {
    focus.current = true;
    setDraft(value);
    setFailure(undefined);
  }

  async function save() {
    const signal = controller.current?.signal;
    if (!reader || !selected || !signal || signal.aborted || busy || draft === undefined) return;
    setSaving(true);
    const access = await check(signal);
    if (signal.aborted) return;
    if (access?.state === 'denied') return denied();
    if (access?.state !== 'listed') {
      setSaving(false);
      return setFailure('access');
    }
    const result = await comparisonNotes(reader, signal, { pair: selected, version: saved?.version, text: draft });
    if (signal.aborted) return;
    setSaving(false);
    if (result.state !== 'ready') return setFailure(result.state);
    setRows(result.rows);
    edit();
  }

  const reload = () => {
    edit();
    setRevision((value) => value + 1);
  };
  const error = failure && (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
      {failure === 'access'
        ? m.library_passage_error()
        : failure === 'full'
          ? m.library_comparison_full({ limit: noteLimit })
          : failure === 'conflict'
            ? (sync?.conflict ?? m.library_comparison_conflict())
            : m.library_comparison_storage()}
      {(!rows || failure === 'conflict' || failure === 'full') && (
        <Button variant="outline" size="sm" disabled={busy} onClick={reload}>
          {m.library_collection_reload()}
        </Button>
      )}
    </div>
  );

  const finder =
    active &&
    reader &&
    (rows ? (
      <div className="flex max-w-3xl flex-wrap items-center gap-2 text-sm">
        {!!rows.length && <FindNote rows={rows} disabled={busy || editing} change={change} />}
        <ComparisonTransfer
          open={transferring}
          setOpen={setTransferring}
          key={reader}
          reader={reader}
          rows={rows}
          disabled={busy || editing || !admitted}
          check={check}
          denied={denied}
          refresh={setRows}
          change={change}
        />
        {control}
      </div>
    ) : (
      error
    ));
  const personal = m.library_comparison_personal();
  const note = active && selected && rows && (
    <div
      ref={panel}
      tabIndex={-1}
      className="scroll-my-24 space-y-2 rounded-lg bg-muted/50 p-3 focus-visible:outline-2 focus-visible:outline-ring"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !editing || event.defaultPrevented) return;
        event.preventDefault();
        if (!busy && !event.nativeEvent.isComposing) edit();
      }}
    >
      {typeof draft === 'string' ? (
        <>
          <label className="flex flex-col gap-2">
            <span className="font-semibold">{personal}</span>
            <Textarea
              autoComplete="off"
              dir="auto"
              value={draft}
              disabled={saving}
              maxLength={observationLimit}
              className="bg-background"
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
          <div className="flex items-start justify-between gap-3 text-xs text-muted-foreground">
            <p>{sync?.pair ?? m.library_comparison_scope()}</p>
            <span className="shrink-0 tabular-nums whitespace-nowrap">
              {draft.length}/{observationLimit}
            </span>
          </div>
        </>
      ) : saved ? (
        <>
          <h4 className="font-semibold" role="status">
            {m.library_pair_saved()}
          </h4>
          {saved.text && (
            <p dir="auto" className="text-base whitespace-pre-wrap">
              {saved.text}
            </p>
          )}
          {editing && (
            <p>
              {m.library_comparison_confirm()} {sync?.changes}
            </p>
          )}
        </>
      ) : null}
      {error}
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <>
            <Button
              size="sm"
              variant={draft === null ? 'destructive' : 'default'}
              disabled={busy || failure === 'conflict' || failure === 'full'}
              onClick={() => void save()}
            >
              {draft === null ? m.library_copy_delete() : m.library_copy_save()}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => edit()}>
              {m.action_cancel()}
            </Button>
          </>
        ) : saved ? (
          <>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => edit(saved.text)}>
              {saved.text ? m.library_collection_edit() : m.library_pair_add_note()}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => edit(null)}>
              {m.library_copy_delete()}
            </Button>
          </>
        ) : rows.length >= noteLimit ? (
          <p>{m.library_comparison_full({ limit: noteLimit })}</p>
        ) : (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => edit('')}>
            <NotebookPenIcon aria-hidden />
            {m.library_comparison_add()}
          </Button>
        )}
      </div>
    </div>
  );
  return { finder, note, editing, observation: saved?.text };
}
