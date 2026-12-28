import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLayoutEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { m } from '../paraglide/messages.js';
import type { IssueQuery } from './issue-find';
import { compactPassage, type PassagePlace } from './issue-passage';
import type { QueueRow } from './issue-queue';
import { useUpdateRead } from './update-read';

type Request = { accountId: string; key: string; place: PassagePlace };

export function usePassageStep(
  search: IssueQuery | undefined,
  remember: (place: PassagePlace) => void,
  setItems: Dispatch<SetStateAction<QueueRow[]>>,
) {
  const [request, send] = useState<Request>();
  const [failed, fail] = useState<string>();
  const query = useUpdateRead(['passage', search, request], !!request, async (options) => {
    if (!request || !search || search.titleWords) return null;
    const { accountId, place } = request;
    const { loadAuthorUpdates, updateAuthors } = await import('./actions');
    const writers = await updateAuthors({ ...options, data: { ...options.data, lookup: { ids: [accountId] } } });
    if (!writers.some((writer) => writer.id === accountId)) return null;
    const data = { ...options.data, accountId };
    // As for Starred, an exact discussion alone cannot establish current author-list access.
    const latest = await loadAuthorUpdates({
      ...options,
      data: { ...data, selection: { order: 'newest', cursor: null } },
    });
    if (!latest || latest === 'expired') return null;
    const exact = await loadAuthorUpdates({
      ...options,
      data: { ...data, selection: { threadId: place.threadId }, search: { phrase: search.phrase, places: [place] } },
    });
    return { issue: exact && exact !== 'expired' ? exact.items[0] : undefined };
  });

  useLayoutEffect(() => {
    if (!request || query.isFetching || query.isPaused || query.isPending) return;
    const row = query.data?.issue;
    if (!row?.matches || row.threadId !== request.place.threadId) {
      // An inaccessible row must also leave the bulk mark selection.
      setItems((items) =>
        items.filter((item) => (query.data ? item.key !== request.key : item.accountId !== request.accountId)),
      );
      fail(request.key);
    } else {
      setItems((items) => items.map((item) => (item.key === request.key ? { ...item, ...row } : item)));
      remember({ threadId: row.threadId, revisionId: row.revisionId, position: row.excerpt?.position ?? 1 });
    }
    send(undefined);
  }, [query.data, query.isFetching, query.isPaused, query.isPending, request, remember, setItems]);

  return {
    failed,
    active: request?.key,
    paused: query.isPaused,
    move: ({ accountId, key, threadId, revisionId }: QueueRow, position: number) =>
      send({ accountId, key, place: { threadId, revisionId, position } }),
  };
}

export function IssueContext({
  item,
  label,
  active,
  paused,
  disabled,
  move,
}: {
  item: QueueRow;
  label: string;
  active: boolean;
  paused: boolean;
  disabled: boolean;
  move: (position: number) => void;
}) {
  const { excerpt, detail } = item;
  if (!excerpt)
    return detail ? (
      <p dir="auto" className="mt-1 text-sm leading-relaxed">
        {detail}
      </p>
    ) : null;
  const compact = compactPassage(excerpt);
  function passage({ before, match, after }: typeof compact) {
    return (
      <p dir="auto" className="mt-1 text-sm leading-relaxed">
        {before}
        <mark className="rounded-xs bg-primary/15 font-semibold text-foreground">{match}</mark>
        {after}
      </p>
    );
  }
  const { position, count } = excerpt;
  const full = excerpt.before === compact.before && excerpt.after === compact.after;
  return (
    <div className="mt-1">
      {item.changed && (
        <p role="status" className="text-sm">
          {m.feeds_passage_changed()}
        </p>
      )}
      {count > 1 && (
        <div role="group" aria-label={label} className="flex w-fit max-w-full items-center gap-1 text-sm">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="ui-touch-target aria-disabled:cursor-default aria-disabled:opacity-50"
            focusableWhenDisabled
            disabled={disabled || position <= 1}
            aria-label={m.editor_workbench_previous_match() + ' · ' + label}
            title={m.editor_workbench_previous_match()}
            onClick={() => move(position - 1)}
          >
            <ChevronLeft aria-hidden className="rtl:rotate-180" />
          </Button>
          <span aria-live="polite" aria-atomic="true" className="tabular-nums">
            {active
              ? paused
                ? m.feeds_issuefind_offline()
                : m.candidate_loading()
              : m.editor_workbench_match_count({ current: String(position), total: String(count) })}
          </span>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="ui-touch-target aria-disabled:cursor-default aria-disabled:opacity-50"
            focusableWhenDisabled
            disabled={disabled || position >= count}
            aria-label={m.editor_workbench_next_match() + ' · ' + label}
            title={m.editor_workbench_next_match()}
            onClick={() => move(position + 1)}
          >
            <ChevronRight aria-hidden className="rtl:rotate-180" />
          </Button>
        </div>
      )}
      {full ? (
        passage(excerpt)
      ) : (
        <NativeTextDisclosure
          preview={passage(compact)}
          moreLabel={m.feeds_queue_context()}
          lessLabel={m.disclosure_show_less()}
        >
          {passage(excerpt)}
        </NativeTextDisclosure>
      )}
    </div>
  );
}
