import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { readSubjectLabelPage } from './labels-actions';
import { m } from '../paraglide/messages.js';

export type SubjectLabelNoticeCode =
  | 'label-conflict'
  | 'label-unassign-conflict'
  | 'label-capacity'
  | 'label-restore-stale'
  | 'label-restore-expired'
  | 'label-restore-occupied'
  | 'label-restore-capacity'
  | 'closed'
  | 'unavailable'
  | 'label-removed';

const noticeMessages: Record<SubjectLabelNoticeCode, () => string> = {
  'label-conflict': m.library_subject_label_steps_conflict,
  'label-unassign-conflict': m.library_subject_label_unassign_conflict,
  'label-capacity': m.library_subject_label_capacity,
  'label-restore-stale': m.library_subject_label_restore_stale,
  'label-restore-expired': m.library_subject_label_restore_expired,
  'label-restore-occupied': m.library_subject_label_restore_occupied,
  'label-restore-capacity': m.library_subject_label_restore_capacity,
  closed: m.library_subject_label_closed,
  unavailable: m.library_subject_label_unavailable,
  'label-removed': m.library_subject_label_removed_status,
};

/** Keep capacity, each restore refusal, and stale-slot feedback visible as distinct page outcomes. */
export function SubjectLabelNotice({ result }: { result?: string }) {
  if (!result || !Object.hasOwn(noticeMessages, result)) return null;
  const code = result as SubjectLabelNoticeCode;
  return (
    <p role={code === 'label-removed' ? 'status' : 'alert'} className="text-sm text-muted-foreground">
      {noticeMessages[code]()}
    </p>
  );
}

/** Continues the existing picker with one signed page, without accumulating the owner's catalogue. */
export function SubjectLabelMore({
  query,
  pages,
  next,
  onPage,
  isCurrent,
  acceptPage,
}: {
  query: string;
  pages: CursorPage[];
  next: string | null;
  onPage: (page: Awaited<ReturnType<typeof readSubjectLabelPage>>, pages: CursorPage[]) => void;
  /** Optional owning Subject workflow fences; existing shelf callers retain their page behavior. */
  isCurrent?: () => boolean;
  acceptPage?: (
    page: Awaited<ReturnType<typeof readSubjectLabelPage>>,
    request: { query: string; cursor?: string },
  ) => boolean;
}) {
  const requestId = useRef(0);
  const inFlight = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  useEffect(() => {
    requestId.current++;
    inFlight.current = null;
    setBusy(false);
    setFailure(undefined);
    return () => {
      requestId.current++;
      inFlight.current = null;
    };
  }, [query, next, pages]);
  if (!next && !pages.at(-1)?.cursor) return null;
  const restart = failure === 'stale_cursor' || failure === 'invalid_cursor';
  async function load(target: CursorPage[]) {
    if (inFlight.current !== null) return;
    const id = ++requestId.current;
    inFlight.current = id;
    const cursor = target.at(-1)?.cursor;
    const request = { query, ...(cursor ? { cursor } : {}) };
    try {
      if (isCurrent && !isCurrent()) return;
      setBusy(true);
      const page = await readSubjectLabelPage({
        data: request,
      });
      if (id !== requestId.current || (isCurrent && !isCurrent())) return;
      if (acceptPage && !acceptPage(page, request)) {
        setFailure('unavailable');
        return;
      }
      if (page.state === 'loaded') onPage(page, target);
      else setFailure(page.reason ?? page.state);
    } catch {
      if (id === requestId.current && (!isCurrent || isCurrent())) setFailure('unavailable');
    } finally {
      if (id === requestId.current) {
        const current = !isCurrent || isCurrent();
        inFlight.current = null;
        if (current) setBusy(false);
      }
    }
  }
  return (
    <div className="space-y-2">
      {failure ? <p role="alert">{labelReadMessage(failure) ?? m.library_subject_label_unavailable()}</p> : null}
      {restart ? (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void load(firstCursorPage())}
        >
          {m.library_label_first_page()}
        </Button>
      ) : (
        <VisitedPageNavigation
          section={m.library_labels_heading()}
          busy={busy}
          {...cursorPageNavigation(pages, next, (target) => void load(target))}
        />
      )}
    </div>
  );
}

export function labelReadMessage(reason?: string): string | undefined {
  if (reason === 'stale_cursor') return m.library_labels_stale_cursor();
  if (reason === 'invalid_cursor') return m.library_labels_invalid_cursor();
  if (reason === 'index_not_ready' || reason === 'semantic_not_ready') return m.library_labels_preparing();
  if (
    reason === 'forbidden' ||
    reason === 'unauthorized' ||
    reason === 'authentication_required' ||
    reason === 'invalid_credentials' ||
    reason === 'not_found'
  )
    return m.library_labels_denied();
  return undefined;
}

export function SubjectLabelReadNotice({ reason }: { reason?: string }) {
  const text = labelReadMessage(reason);
  return text ? (
    <p role="status" className="text-sm text-muted-foreground">
      {text}
    </p>
  ) : null;
}
