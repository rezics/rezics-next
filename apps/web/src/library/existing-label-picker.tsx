import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useSession } from './application';
import { readSubjectLabelPage } from './labels-actions';
import { normalizeShelfLabelPrefix } from './shelf/shelf-label-input';
import type { LibraryLabelSummary } from './subject-labels.ts';

/** A label and its revision come from the same viewer-bound result. Never match a name implicitly. */
export function ExistingLabelPicker({
  selectedId,
  selectedLabel,
  onChange,
}: {
  selectedId: string;
  /** When the caller keeps its own versioned choice, null explicitly retires the last local result. */
  selectedLabel?: Pick<LibraryLabelSummary, 'id' | 'name'> | null;
  onChange: (item: LibraryLabelSummary | null) => void;
}) {
  const id = useId();
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<LibraryLabelSummary | null>(null);
  const [page, setPage] = useState<Awaited<ReturnType<typeof readSubjectLabelPage>>>();
  const [pages, setPages] = useState(() => firstCursorPage());
  const [loading, setLoading] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), [viewer, session.csrfToken]);
  const prefix = normalizeShelfLabelPrefix(query);
  const known = page?.provenance?.viewer === viewer && page?.provenance?.csrfToken === session.csrfToken;
  const ready = known && page?.state === 'loaded';
  function reset() {
    pending.current?.abort();
    setPage(undefined);
    setLoading(false);
  }
  async function search(target: CursorPage[] = firstCursorPage()) {
    const cursor = target.at(-1)?.cursor;
    if (!prefix.ok) return;
    reset();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    try {
      const result = await readSubjectLabelPage({
        data: { query: prefix.query, ...(cursor ? { cursor } : {}) },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const origin = result.provenance;
      if (
        !origin ||
        origin.viewer !== viewer ||
        origin.csrfToken !== session.csrfToken ||
        origin.query !== prefix.query ||
        origin.cursor !== cursor
      )
        throw new Error('Label result does not belong to this search');
      setPages(target);
      setPage(result);
    } catch {
      if (!controller.signal.aborted) setPage({ state: 'unavailable', labels: [] });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  const picked = selectedLabel === undefined ? (known ? selection : null) : selectedLabel;
  if (selectedId)
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="wrap-anywhere">
          {picked?.id === selectedId && picked.name ? picked.name : <ResourceIdentifier value={selectedId} />}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setSelection(null);
            onChange(null);
          }}
        >
          {m.collection_workbench_clear_selection()}
        </Button>
      </div>
    );
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id}>{m.library_anilist_labels_search()}</label>
      <div className="flex min-w-0 items-center gap-2">
        <Input
          id={id}
          value={query}
          autoComplete="off"
          className="min-w-0"
          onChange={(event) => {
            reset();
            setQuery(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void search();
            }
          }}
        />
        <Button type="button" variant="outline" disabled={loading || !prefix.ok} onClick={() => void search()}>
          {m.search_submit()}
        </Button>
      </div>
      {!prefix.ok && <p role="alert">{m.library_label_invalid()}</p>}
      {loading && <p role="status">{m.library_copy_lookup_loading()}</p>}
      {page && !ready && <p role="alert">{m.library_labels_unavailable()}</p>}
      {ready && page && (
        <>
          {!page.labels.length && <p role="status">{m.library_bangumi_label_no_owned_labels()}</p>}
          <ul className="divide-y">
            {page.labels.map((label) => (
              <li key={label.id}>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto min-h-10 w-full justify-start text-start whitespace-normal wrap-anywhere"
                  onClick={() => {
                    setSelection(label);
                    onChange(label);
                  }}
                >
                  {label.name}
                </Button>
              </li>
            ))}
          </ul>
          <VisitedPageNavigation
            section={m.library_anilist_labels_search()}
            busy={loading}
            {...cursorPageNavigation(pages, page.next, (target) => void search(target))}
          />
        </>
      )}
    </div>
  );
}
