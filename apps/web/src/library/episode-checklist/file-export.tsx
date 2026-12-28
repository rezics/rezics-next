import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import type { ChecklistViewerBinding, EpisodePageRequest } from './contract';
import { episodeFileBlob } from './episode-file';
import { episodeNames, EpisodeTitle } from './episode-return';
import {
  exportPageLimit,
  readEpisodeRange,
  sameRange,
  type EpisodeRange,
  type ExportBlock,
  type ExportFailure,
} from './file-pages';
import type { ChecklistLoad } from './visit';

function episodeCount(count: number) {
  return count === 1 ? m.work_overview_episode({ count }) : m.work_overview_episodes({ count });
}

type Review =
  | { kind: 'loading' | 'checking' }
  | { kind: 'error'; failure: ExportFailure; count: number }
  | { kind: 'ready'; range: EpisodeRange; notice?: string };

export function EpisodeFileExport({
  load,
  binding,
  start,
  number,
  current,
  close,
  blocked,
}: {
  load: ChecklistLoad;
  binding: ChecklistViewerBinding;
  start: EpisodePageRequest;
  number: number;
  current: () => boolean;
  close: () => void;
  blocked: (reason: ExportBlock) => void;
}) {
  const [review, setReview] = useState<Review>({ kind: 'loading' });
  const status = useRef<HTMLDivElement>(null);
  const operation = useRef<object | null>(null);

  async function read(count: number, extend?: EpisodeRange, save?: EpisodeRange) {
    if (!current() || operation.current) return;
    const token = {};
    operation.current = token;
    const active = () => operation.current === token && current();
    setReview({ kind: save ? 'checking' : 'loading' });
    try {
      const result = await readEpisodeRange(load, binding, start, count, active, extend).catch(
        () => 'unavailable' as const,
      );
      if (!result || !active()) return;
      if (result === 'denied' || result === 'retired' || result === 'stale') {
        blocked(result);
        return;
      }
      if (typeof result === 'string') {
        setReview({ kind: 'error', failure: result, count });
        return;
      }
      if (!save) {
        setReview({ kind: 'ready', range: result });
        return;
      }
      if (!sameRange(save, result)) {
        setReview({ kind: 'error', failure: 'changed', count });
        return;
      }
      try {
        const blob = episodeFileBlob(
          result.pages.flatMap((page) => page.rows),
          binding.subjectId,
        );
        downloadLocalBlob(blob, 'rezics-episodes.json');
        setReview({ kind: 'ready', range: result, notice: m.library_export_check_downloads() });
      } catch {
        setReview({ kind: 'ready', range: result, notice: m.library_export_save_failed() });
      }
    } finally {
      if (operation.current === token) operation.current = null;
    }
  }

  useLayoutEffect(() => {
    void read(2);
    return () => {
      operation.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    status.current?.focus();
  }, [review.kind]);

  const range = review.kind === 'ready' ? review.range : null;
  const rows = range?.pages.flatMap((page) => page.rows) ?? [];
  const names = episodeNames(rows);
  return (
    <section className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold">{m.library_episode_pages_heading()}</h4>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={() => {
            operation.current = null;
            close();
          }}
        >
          {m.library_episode_file_close()}
        </Button>
      </div>
      <div role="status" tabIndex={-1} ref={status} className="scroll-mt-40 space-y-1">
        {review.kind === 'loading' && m.library_progress_episodes_preparing()}
        {review.kind === 'checking' && m.library_episode_pages_checking()}
        {review.kind === 'error' &&
          (review.failure === 'changed'
            ? m.library_episode_pages_changed()
            : review.failure === 'large'
              ? m.library_episode_pages_large()
              : m.library_progress_episodes_unavailable())}
        {review.kind === 'ready' && (
          <>
            <p className="font-medium">
              {m.library_episode_pages_summary({
                from: number,
                to: number + review.range.pages.length - 1,
                episodes: episodeCount(rows.length),
                marked: rows.filter((row) => row.completed).length,
              })}
            </p>
            {review.range.next && (
              <p>
                {review.range.pages.length < exportPageLimit
                  ? m.library_episode_pages_more()
                  : m.library_episode_pages_limit({ limit: exportPageLimit })}
              </p>
            )}
            {review.notice && <p>{review.notice}</p>}
          </>
        )}
      </div>
      {review.kind === 'error' && review.failure !== 'large' && (
        <Button type="button" variant="outline" className="ui-control" onClick={() => void read(review.count)}>
          {m.library_progress_retry()}
        </Button>
      )}
      {range && (
        <>
          <div className="divide-y divide-border">
            {range.pages.map((page, index) =>
              page.rows.length === 0 ? (
                <p key={index} className="py-3 text-muted-foreground">
                  {m.search_window_current({ number: String(number + index) })} · {episodeCount(0)}
                </p>
              ) : (
                <details key={index}>
                  <LibraryDisclosureSummary className="min-h-11">
                    {m.search_window_current({ number: String(number + index) })} · {episodeCount(page.rows.length)}
                  </LibraryDisclosureSummary>
                  <ul className="divide-y divide-border">
                    {page.rows.map((row) => (
                      <li
                        className="flex flex-wrap items-baseline justify-between gap-x-2 py-2"
                        key={row.episodeSubjectId}
                      >
                        <EpisodeTitle name={names.get(row.episodeSubjectId!)} />
                        <span className="text-muted-foreground">
                          {row.completed ? m.library_episode_file_marked() : m.library_progress_episodes_unmarked()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ),
            )}
          </div>
          {range.pages.some((page) => page.skipped) && (
            <p>{m.library_episode_pages_skipped({ count: range.pages.reduce((n, page) => n + page.skipped, 0) })}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              className="ui-control"
              type="button"
              onClick={() => void read(range.pages.length, undefined, range)}
            >
              {m.library_episode_pages_save()}
            </Button>
            {range.next && range.pages.length < exportPageLimit && (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                onClick={() => void read(range.pages.length + 1, range)}
              >
                {m.library_episode_pages_extend()}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
