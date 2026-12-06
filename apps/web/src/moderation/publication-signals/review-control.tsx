import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type {
  PublicationSignal,
  PublicationSignalReviewInput,
  PublicationSignalReviewResult,
  SendPublicationSignalReview,
} from './model';

type ReviewProgress =
  | { state: 'idle' | 'sending' }
  | PublicationSignalReviewResult
  | { state: 'uncertain'; refusal: 'forbidden' | 'unavailable' };
type ReviewIntent = { input: PublicationSignalReviewInput; send: SendPublicationSignalReview };
export type PreparePublicationSignalReview = () => SendPublicationSignalReview;

const control = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere';

export function PublicationSignalReview({
  item,
  date,
  canCommand,
  prepareReview,
}: {
  item: PublicationSignal;
  date: Intl.DateTimeFormat;
  canCommand: (() => boolean) | undefined;
  prepareReview: PreparePublicationSignalReview | undefined;
}) {
  const [progress, setProgress] = useState<ReviewProgress>({ state: 'idle' });
  const latest = useRef(progress);
  const intent = useRef<ReviewIntent | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const focus = useRef<{ source: HTMLButtonElement; release: () => void } | null>(null);

  function publish(next: ReviewProgress) {
    latest.current = next;
    setProgress(next);
  }

  async function review(event: MouseEvent<HTMLButtonElement>) {
    if (!prepareReview || !canCommand?.() || (latest.current.state !== 'idle' && latest.current.state !== 'uncertain'))
      return;
    const retrying = latest.current.state === 'uncertain';
    const outgoing = (intent.current ??= {
      input: Object.freeze({ placeId: item.placeId, signalId: item.id, idempotencyKey: crypto.randomUUID() }),
      send: prepareReview(),
    });
    const source = event.currentTarget;
    const document = source.ownerDocument;
    focus.current?.release();
    if (event.detail === 0 && document.activeElement === source) {
      const onFocus = (event: FocusEvent) => {
        if (event.target !== source && event.target !== document.body) release();
      };
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Tab' || event.key === 'Escape') release();
      };
      const release = () => {
        focus.current = null;
        document.removeEventListener('focusin', onFocus, true);
        document.removeEventListener('pointerdown', release, true);
        document.removeEventListener('keydown', onKey, true);
      };
      focus.current = { source, release };
      document.addEventListener('focusin', onFocus, true);
      document.addEventListener('pointerdown', release, true);
      document.addEventListener('keydown', onKey, true);
    }

    publish({ state: 'sending' });
    let result: PublicationSignalReviewResult;
    try {
      result = await outgoing.send(outgoing.input);
    } catch {
      result = { state: 'uncertain' };
    }
    if (intent.current !== outgoing || !canCommand()) {
      focus.current?.release();
      return;
    }
    if (retrying && (result.state === 'forbidden' || result.state === 'unavailable')) {
      publish({ state: 'uncertain', refusal: result.state });
      return;
    }
    if (result.state !== 'uncertain') intent.current = null;
    publish(result);
  }

  useEffect(
    () => () => {
      intent.current = null;
      focus.current?.release();
    },
    [],
  );
  useLayoutEffect(() => {
    const request = focus.current;
    if (!request || progress.state === 'sending' || progress.state === 'idle') return;
    const document = request.source.ownerDocument;
    const target = progress.state === 'uncertain' ? retry.current : status.current;
    const active = document.activeElement;
    request.release();
    if (active === request.source || active === document.body) target?.focus();
  }, [progress]);

  const reviewedAt = progress.state === 'reviewed' ? progress.receipt.reviewedAt : item.reviewedAt;
  if (reviewedAt !== null)
    return (
      <p
        ref={status}
        role={progress.state === 'reviewed' ? 'status' : undefined}
        tabIndex={progress.state === 'reviewed' ? -1 : undefined}
        className="text-sm font-medium wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.moderation_signals_reviewed_at({ time: date.format(new Date(reviewedAt)) })}
      </p>
    );
  if (progress.state === 'forbidden' || progress.state === 'unavailable')
    return (
      <p ref={status} role="alert" tabIndex={-1} className="text-sm wrap-anywhere focus-visible:outline-2">
        {progress.state === 'forbidden' ? m.moderation_queue_denied() : m.moderation_signals_review_unavailable()}
      </p>
    );
  if (progress.state === 'uncertain')
    return (
      <div className="grid justify-items-start gap-2">
        <p role="alert" className="text-sm wrap-anywhere">
          {m.moderation_queue_uncertain()}
          {'refusal' in progress
            ? ` ${progress.refusal === 'forbidden' ? m.moderation_queue_denied() : m.moderation_signals_review_unavailable()}`
            : ''}
        </p>
        <Button ref={retry} className={control} type="button" variant="outline" onClick={(event) => void review(event)}>
          {m.moderation_queue_retry_action()}
        </Button>
      </div>
    );
  if (!prepareReview || !canCommand?.()) return null;
  return (
    <Button
      className={control}
      type="button"
      variant="outline"
      aria-label={m.moderation_signals_mark_exact({ id: item.id })}
      aria-busy={progress.state === 'sending'}
      disabled={progress.state === 'sending'}
      onClick={(event) => void review(event)}
    >
      {progress.state === 'sending' ? m.moderation_queue_pending() : m.moderation_signals_mark_reviewed()}
    </Button>
  );
}
