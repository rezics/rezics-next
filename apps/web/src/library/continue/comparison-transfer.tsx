import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightLeftIcon, DownloadIcon } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { useSyncText } from './reading-sync';
import { comparePairs, comparisonFile, readComparisonFile } from './comparison-file';
import { comparisonNotes, noteLimit, pairId, type ComparisonNote, type PairRecord } from './comparison-notes';
import { PairReferences } from './comparison-reference';
import type { PassageResult } from './passage-directory-read';

type Props = {
  reader: string;
  rows: ComparisonNote[];
  disabled: boolean;
  check: (signal: AbortSignal) => Promise<PassageResult | undefined>;
  denied: () => void;
  refresh: (notes: ComparisonNote[]) => void;
  change: (pair: PairRecord['pair']) => void;
};

const References = memo(PairReferences);
const control = 'h-auto min-h-10 max-w-full py-1 whitespace-normal';

export function ComparisonTransfer({
  open,
  setOpen,
  ...props
}: Props & {
  open: boolean;
  setOpen: (value: boolean) => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const target = useRef<PairRecord['pair'] | null>(null);
  const title = m.library_pair_transfer_title();

  return (
    <>
      <Button
        ref={opener}
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        className={control}
        disabled={props.disabled}
        onClick={() => setOpen(true)}
      >
        <ArrowRightLeftIcon aria-hidden />
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(visible) => {
          if (!visible && target.current) {
            props.change(target.current);
            target.current = null;
          }
        }}
        title={title}
        description={m.library_pair_transfer_private()}
        closeLabel={m.library_destination_close()}
        finalFocus={() => (target.current ? false : (opener.current ?? false))}
        className="sm:max-w-2xl"
      >
        {open && (
          <Exchange
            {...props}
            change={([a, b]) => {
              target.current = [{ ...a }, { ...b }];
              setOpen(false);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

type Preview = ReturnType<typeof comparePairs> & { name: string };

function Exchange({ reader, rows, disabled, check, denied, refresh, change }: Props) {
  const sync = useSyncText(reader, 'comparison-notes');
  const [preview, setPreview] = useState<Preview>();
  const [saved, setSaved] = useState<PairRecord[]>();
  const [selected, setSelected] = useState(new Set<string>());
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  const busy = disabled || working;

  useLayoutEffect(() => () => pending.current?.abort(), []);
  useLayoutEffect(() => {
    if (preview || saved || notice) {
      summary.current?.focus({ preventScroll: true });
      summary.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [preview, saved, notice]);

  const choices = useMemo(
    () =>
      preview?.rows ??
      rows.map((incoming) => ({
        incoming,
        key: pairId(incoming.pair),
        local: undefined,
      })),
    [preview, rows],
  );
  const chosen = choices.filter(({ key }) => selected.has(key));
  const replace = chosen.filter(({ local }) => local).length;
  const add = chosen.length - replace;
  const excess = rows.length + add - noteLimit;
  const peers = useMemo(
    () => (saved ?? choices.map(({ incoming }) => incoming)).flatMap(({ pair }) => pair),
    [saved, choices],
  );

  function reset() {
    setSelected(new Set());
    setPreview(undefined);
    setNotice('');
    summary.current?.focus();
  }

  async function run(action: File | 'download' | 'import') {
    if (busy) return;
    pending.current?.abort();
    const task = new AbortController();
    pending.current = task;
    const { signal } = task;
    setWorking(true);
    setNotice('');
    try {
      const access = await check(signal);
      if (signal.aborted) return;
      if (access?.state === 'denied') return denied();
      if (access?.state !== 'listed') return setNotice(m.library_passage_error());
      if (action === 'import') {
        const writes = chosen.map(({ incoming, local }) => ({ ...incoming, version: local?.version }));
        const result = await comparisonNotes(reader, signal, writes);
        if (signal.aborted) return;
        if (result.state === 'ready') {
          refresh(result.rows);
          setSaved(chosen.map(({ incoming }) => incoming));
          return;
        }
        if (result.state === 'unavailable') return setNotice(m.library_comparison_storage());
        // A concurrent edit or addition invalidates this review. Read again before offering another choice.
      }
      const pairs = typeof action === 'string' ? undefined : await readComparisonFile(action, reader);
      if (signal.aborted) return;
      if (typeof action !== 'string' && !pairs) return setNotice(m.study_transfer_account());
      const current = await comparisonNotes(reader, signal);
      if (signal.aborted) return;
      if (current.state !== 'ready') return setNotice(m.library_comparison_storage());
      refresh(current.rows);
      if (action === 'download') {
        const versions = new Map(current.rows.map(({ pair, version }) => [pairId(pair), version]));
        const notes = rows.filter(({ pair }) => selected.has(pairId(pair)));
        if (notes.every(({ pair, version }) => versions.get(pairId(pair)) === version)) {
          downloadLocalBlob(comparisonFile(reader, notes), 'rezics-reading-pairs.json');
          return setNotice(m.library_export_check_downloads());
        }
      } else if (typeof action !== 'string' && pairs) {
        const diff = comparePairs(current.rows, pairs);
        setSelected(new Set(diff.rows.filter(({ local }) => !local).map(({ key }) => key)));
        return setPreview({ ...diff, name: action.name });
      }
      reset();
      setNotice(m.library_pair_transfer_changed());
    } catch {
      if (!signal.aborted)
        setNotice(action === 'download' ? m.library_export_save_failed() : m.library_pair_transfer_invalid());
    } finally {
      if (!signal.aborted) setWorking(false);
    }
  }

  if (
    typeof File === 'undefined' ||
    typeof File.prototype.arrayBuffer !== 'function' ||
    typeof URL.createObjectURL !== 'function' ||
    !('download' in document.createElement('a'))
  )
    return <p className="text-sm">{m.library_pair_transfer_browser()}</p>;

  if (saved)
    return (
      <div className="grid gap-3 text-sm wrap-anywhere">
        <div tabIndex={-1} ref={summary} role="status" className="font-semibold">
          {m.library_pair_transfer_saved({ count: saved.length })}
        </div>
        {saved.map(({ pair, text }) => (
          <div key={pairId(pair)} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <div className="grid min-w-0 flex-1 basis-56 gap-1">
              <bdi>{text || m.library_annotation_no_note()}</bdi>
              <References pair={pair} peers={peers} />
            </div>
            <Button className={control} variant="outline" size="sm" onClick={() => change(pair)}>
              {m.library_passage_parallel_title()}
            </Button>
          </div>
        ))}
      </div>
    );

  return (
    <div className="space-y-3 text-sm wrap-anywhere">
      <div ref={summary} tabIndex={-1} className="space-y-3">
        {(notice || working) && <p role="status">{working ? m.library_passage_loading() : notice}</p>}
        {preview ? (
          <>
            <p>
              <bdi className="font-semibold">{preview.name}</bdi> ·{' '}
              {m.study_transfer_compare({
                added: preview.added,
                different: preview.different,
                identical: preview.identical,
              })}
            </p>
            <p>
              {m.library_pair_transfer_scope()} {sync?.changes}
            </p>
            <Button variant="outline" size="sm" className={control} disabled={busy} onClick={reset}>
              {m.study_transfer_another()}
            </Button>
          </>
        ) : (
          <ImportFileField
            label={m.library_pair_transfer_file()}
            accept=".json,application/json"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void run(file);
            }}
          />
        )}
        {!!choices.length && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            {preview ? (
              <p role="status">{m.study_transfer_plan({ add, replace, kept: rows.length - replace })}</p>
            ) : (
              <h3 className="font-semibold">
                {m.library_comparison_notes()} · {rows.length}
              </h3>
            )}
            {preview && excess > 0 && <p role="alert">{m.library_pair_transfer_limit({ excess, limit: noteLimit })}</p>}
            <Button
              className={control}
              disabled={busy || !chosen.length || (!!preview && excess > 0)}
              onClick={() => void run(preview ? 'import' : 'download')}
            >
              {!preview && <DownloadIcon aria-hidden />}
              {preview
                ? m.library_pair_transfer_apply({ count: chosen.length })
                : m.library_pair_transfer_download({ count: chosen.length })}
            </Button>
          </div>
        )}
      </div>
      {choices.length > 3 && (selected.size > 0 || !preview || preview.added > 0) && (
        <Button
          variant="outline"
          size="sm"
          className={control}
          disabled={busy}
          onClick={() => {
            setSelected(new Set(selected.size ? [] : choices.filter(({ local }) => !local).map(({ key }) => key)));
            setNotice('');
          }}
        >
          {selected.size
            ? m.library_selection_clear()
            : preview
              ? m.library_pair_transfer_new()
              : m.library_pair_transfer_all()}
        </Button>
      )}
      <div className="divide-y">
        {choices.map(({ key, incoming, local }) => (
          <label key={key} className="flex cursor-pointer items-start gap-3 py-3">
            <Checkbox
              className="mt-1 ms-1"
              checked={selected.has(key)}
              disabled={busy}
              onCheckedChange={(checked) => {
                const next = new Set(selected);
                if (checked) next.add(key);
                else next.delete(key);
                setSelected(next);
                setNotice('');
              }}
            />
            <span className="grid min-w-0 flex-1 gap-1">
              {preview && (
                <span className="font-semibold">
                  {local
                    ? incoming.text
                      ? m.study_transfer_replace()
                      : m.library_pair_transfer_clear()
                    : m.library_pair_transfer_add()}
                </span>
              )}
              {local ? (
                <span className="grid gap-2 sm:grid-cols-2">
                  {[local.text, incoming.text].map((text, i) => (
                    <span key={i} className="grid content-start gap-1">
                      <span className="text-xs text-muted-foreground">
                        {i ? m.study_transfer_incoming() : m.study_transfer_local()}
                      </span>
                      <bdi className="whitespace-pre-wrap">{text || m.library_annotation_no_note()}</bdi>
                    </span>
                  ))}
                </span>
              ) : (
                <bdi className="whitespace-pre-wrap">{incoming.text || m.library_annotation_no_note()}</bdi>
              )}
              <References pair={incoming.pair} peers={peers} />
            </span>
          </label>
        ))}
      </div>
      {choices.length > 3 && (
        <Button
          variant="outline"
          className={control}
          onClick={() => {
            summary.current?.focus();
            summary.current?.scrollIntoView({ block: 'start' });
          }}
        >
          {m.study_transfer_summary()}
        </Button>
      )}
    </div>
  );
}
