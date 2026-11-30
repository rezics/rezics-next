import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { threadLocation } from './thread-href';
import { readOwnRatingReviews } from './review-vote-read';

export function OwnRatingReviews({
  subjectId,
  questionId,
  locale,
}: {
  subjectId: string;
  questionId: string;
  locale: string;
}) {
  const [page, setPage] = useState<{ rows: { id: string; title: string | null }[]; next: string | null }>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), [subjectId, questionId]);
  async function check() {
    if (pending.current) return;
    const abort = new AbortController();
    pending.current = abort;
    setFailed(false);
    setBusy(true);
    try {
      const next = await readOwnRatingReviews({
        data: { subjectId, questionId, ...(page?.next ? { cursor: page.next } : {}) },
        signal: abort.signal,
      });
      if (!abort.signal.aborted)
        setPage({
          rows: [...new Map([...(page?.rows ?? []), ...next.rows].map((row) => [row.id, row])).values()],
          next: next.next,
        });
    } catch {
      if (!abort.signal.aborted) setFailed(true);
    } finally {
      if (!abort.signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <div className="mt-4 space-y-2">
      {page?.rows.map((thread) => (
        <a className="block text-sm underline underline-offset-4" key={thread.id} href={threadLocation(locale, thread)}>
          {thread.title ?? m.thread_review_existing()}
        </a>
      ))}
      {page?.next === null && !page.rows.length ? (
        <p className="text-sm text-muted-foreground">{m.review_rating_no_links()}</p>
      ) : null}
      {failed ? <p role="alert">{m.thread_review_vote_read_failed()}</p> : null}
      {!page || page.next ? (
        <Button variant="outline" type="button" disabled={busy} onClick={() => void check()}>
          {page?.next ? m.review_rating_more() : m.review_rating_find_links()}
        </Button>
      ) : null}
    </div>
  );
}
