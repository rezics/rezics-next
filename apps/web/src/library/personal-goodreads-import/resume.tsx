import { type RefObject, useEffect, useRef, useState } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ImportAction as Button } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { downloadLocalBlob } from '../../shell/local-download';
import { GOODREADS_PAGE_SIZE } from './limits';
import type { GoodreadsCandidate } from './native';
import type { Decisions } from './decisions';
import { progressFile, type Comparison, type SavedChoice } from './progress-file';

export function SaveProgress({
  reader,
  source,
  total,
  decisions,
  comparison,
  busy,
  current,
}: {
  reader: string;
  source: RefObject<string | null>;
  total: number;
  decisions: Decisions;
  comparison: Comparison | null;
  busy: boolean;
  current: () => boolean;
}) {
  const [notice, setNotice] = useState('');
  useEffect(() => setNotice(''), [decisions]);
  function save() {
    const csv = source.current;
    if (!current() || !csv) return;
    try {
      downloadLocalBlob(progressFile(reader, csv, total, decisions, comparison), 'rezics-goodreads-progress.json');
      setNotice(m.library_export_check_downloads());
    } catch {
      setNotice(m.library_export_save_failed());
    }
  }
  return (
    <NativeDisclosure label={m.library_goodreads_save_progress()}>
      <div className="space-y-2 text-sm">
        <p>{m.library_goodreads_save_help()}</p>
        <Button type="button" variant="outline" disabled={busy} onClick={save}>
          {m.library_goodreads_download()}
        </Button>
        {notice && <p role="status">{notice}</p>}
      </div>
    </NativeDisclosure>
  );
}

export function savedIntent({ action }: SavedChoice, candidate?: GoodreadsCandidate) {
  if (action.kind === 'skip') return m.library_goodreads_skipped();
  const intent = action.kind === 'keep' ? m.library_goodreads_keep_existing() : m.library_goodreads_edition();
  const state = candidate?.states.find((item) => item.id === action.stateId)?.label ?? action.stateId;
  return [intent, state].filter(Boolean).join(' · ');
}

export function SavedRows({
  decisions,
  comparison,
  busy,
  onLocate,
}: {
  decisions: Decisions;
  comparison: Comparison;
  busy: boolean;
  onLocate: (ordinal: number) => void;
}) {
  const [page, setPage] = useState(1);
  const list = useRef<HTMLOListElement>(null);
  const move = useRef(false);
  useEffect(() => {
    if (move.current) {
      list.current?.focus();
      move.current = false;
    }
  }, [page]);
  const { items, mapped } = comparison;
  const next = items.find(({ current }) => current != null && !decisions.has(current))?.current;
  const start = (page - 1) * GOODREADS_PAGE_SIZE;
  return (
    <NativeDisclosure label={m.library_goodreads_saved_summary({ matched: mapped.size, total: items.length })}>
      <p className="text-sm text-muted-foreground">{m.library_goodreads_compare_help()}</p>
      {next != null && (
        <Button type="button" variant="link" className="ui-control px-0" disabled={busy} onClick={() => onLocate(next)}>
          {m.library_goodreads_next_saved({ position: next + 1 })}
        </Button>
      )}
      <ol ref={list} tabIndex={-1} className="divide-y">
        {items.slice(start, start + GOODREADS_PAGE_SIZE).map(({ item, current }) => (
          <li
            key={item.ordinal}
            className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm wrap-anywhere"
          >
            <div className="min-w-0 flex-1 basis-48">
              <p>
                {m.library_goodreads_previous({ position: item.ordinal + 1 })} ·{' '}
                <bdi className="font-medium">{item.title}</bdi>
              </p>
              <p className="text-muted-foreground">
                <bdi>
                  {[item.author, item.isbn, item.isbn13, item.exclusiveShelf, savedIntent(item)]
                    .filter(Boolean)
                    .join(' · ')}
                </bdi>
              </p>
            </div>
            {current == null ? (
              <span className="font-medium">
                {current === null ? m.library_goodreads_duplicate() : m.library_goodreads_missing()}
              </span>
            ) : (
              <Button type="button" variant="outline" disabled={busy} onClick={() => onLocate(current)}>
                {m.rwimportjump_position({ position: current + 1 })}
              </Button>
            )}
          </li>
        ))}
      </ol>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(items.length / GOODREADS_PAGE_SIZE)}
        onPageChange={(next) => {
          if (next !== page) {
            move.current = true;
            setPage(next);
          }
        }}
        disabled={busy}
        labels={{
          navigation: m.library_goodreads_progress_file(),
          previous: m.library_import_previous_page(),
          next: m.library_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
    </NativeDisclosure>
  );
}
