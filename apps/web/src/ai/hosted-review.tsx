import type { InferenceQuote, InferenceReceipt } from '@rezics/client/inference';
import { inferencePrompt, inferencePromptFingerprint, type InferenceTask } from '@rezics/operations/inference';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { economyHref } from '../economy/address';
import { assetAmount, formatEconomyAmount } from '../economy/amount';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import type { HostedCommand, HostedResult } from './hosted-actions';

// Keep the submitted review reachable if another tab hides new offers.
export const HostedReviewActive = createContext<{
  setActive: (active: boolean) => void;
  admitted: boolean;
} | null>(null);

// A changing result window must not replace a request whose settlement is unknown.
export type Payment = { id: string; reveal: () => void };
const PaymentReview = createContext<{
  payment: Payment | null;
  track: (next: Payment | null) => void;
} | null>(null);

export function usePaymentPending() {
  return !!useContext(PaymentReview)?.payment;
}

export function HostedReviewGroup({
  children,
  onPayment,
}: {
  children: ReactNode;
  onPayment?: (payment: Payment | null) => void;
}) {
  const [payment, track] = useState<Payment | null>(null);
  useLayoutEffect(() => {
    if (!onPayment || !payment) return;
    onPayment(payment);
    return () => onPayment(null);
  }, [onPayment, payment]);
  return (
    <PaymentReview value={{ payment, track }}>
      {payment && !onPayment && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 border-b pb-1 text-sm" role="status">
          <p>{m.ai_hosted_keep()}</p>
          <Button type="button" variant="link" onClick={payment.reveal} className="min-h-11 px-0">
            {m.ai_hosted_return()}
          </Button>
        </div>
      )}
      {children}
    </PaymentReview>
  );
}

type Review =
  | { kind: 'ready' | 'unavailable' | 'rejected' | 'stale' }
  | { kind: 'quoted'; quote: InferenceQuote }
  | { kind: 'unconfirmed'; quoteId: string }
  | { kind: 'lost'; quote: InferenceQuote; key: string }
  | { kind: 'receipt'; receipt: InferenceReceipt; accepted: boolean; replayed: boolean };

// A row can keep its last payment reference across a new prompt without retaining any answer or approval.
export type PaymentRecord = {
  ticket: string;
  result: Extract<Review, { kind: 'receipt' | 'unconfirmed' }>;
};
export const RememberPayment = createContext<((payment: PaymentRecord) => void) | null>(null);

export type HostedSession = {
  accountId: string;
  current: () => boolean;
  request: (command: HostedCommand, signal: AbortSignal) => Promise<HostedResult>;
};

type ReviewProps = HostedSession & {
  task: InferenceTask;
  accept: (text: string) => boolean;
  back?: () => void;
  unavailableMessage?: string | undefined;
  retired?: boolean;
};

const reviewButton =
  'h-auto min-h-11 min-w-0 max-w-full shrink px-2 py-2 text-balance whitespace-normal wrap-anywhere sm:px-3';

function QuoteReference({ id }: { id: string }) {
  return (
    <span>
      {m.ai_hosted_reference()} <ResourceIdentifier label={m.ai_hosted_reference()} value={id} />
    </span>
  );
}

function WalletLink() {
  return (
    <a
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1 text-balance underline underline-offset-4"
      href={economyHref(getLocale(), { kind: 'wallet', search: {} }) + '#wallet-inference'}
    >
      {m.ai_hosted_history()}
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only"> {m.catalogue_context_new_tab()}</span>
    </a>
  );
}

function Receipt({ receipt, replayed, accepted }: Extract<Review, { kind: 'receipt' }>) {
  const locale = getLocale();
  const amount = assetAmount(locale, receipt, receipt.maximum);
  const tokens = new Intl.NumberFormat(locale);
  const cost = receipt.status === 'captured' ? receipt.cost : null;
  return (
    <div className="space-y-2">
      <p className="text-base font-semibold tabular-nums">
        {cost !== null
          ? m.ai_hosted_charged({ amount: assetAmount(locale, receipt, cost) })
          : receipt.status === 'released'
            ? m.ai_hosted_released()
            : receipt.status === 'reserved'
              ? m.ai_hosted_pending({ amount })
              : m.ai_hosted_uncertain({ amount })}
      </p>
      {cost !== null && receipt.inputTokens !== null && receipt.outputTokens !== null && (
        <p>
          {m.ai_hosted_usage({
            input: tokens.format(receipt.inputTokens),
            output: tokens.format(receipt.outputTokens),
          })}
        </p>
      )}
      {replayed && <p>{m.ai_hosted_replayed()}</p>}
      {cost !== null && !accepted && <p>{m.ai_hosted_no_answer()}</p>}
      <div className="flex flex-wrap items-baseline gap-x-2 text-muted-foreground">
        <bdi>{receipt.model}</bdi>
        <QuoteReference id={receipt.quoteId} />
      </div>
      <WalletLink />
    </div>
  );
}

export function PaymentResult({ result }: Pick<PaymentRecord, 'result'>) {
  return result.kind === 'receipt' ? (
    <Receipt {...result} />
  ) : (
    <div role="alert" className="grid justify-items-start gap-2">
      <p>{m.ai_hosted_check_wallet()}</p>
      <QuoteReference id={result.quoteId} />
      <WalletLink />
    </div>
  );
}

function QuoteTerms({ quote, accountId }: { quote: InferenceQuote; accountId: string }) {
  const locale = getLocale();
  const tokens = new Intl.NumberFormat(locale);
  const expiry = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' }).format(
    new Date(quote.expiresAt),
  );
  return (
    <div className="space-y-1.5 tabular-nums">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span>{m.ai_hosted_maximum()}</span>
        <strong className="text-lg">
          <bdi>{assetAmount(locale, quote, quote.maximum)}</bdi>
        </strong>
      </p>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        {m.access_account()}
        <ResourceIdentifier full label={m.access_account()} value={accountId} />
      </div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <bdi className="font-medium">{quote.model}</bdi>
        <time className="text-muted-foreground" dateTime={quote.expiresAt}>
          {m.ai_hosted_expires({ expiry })}
        </time>
      </p>
      <table className="w-full border-y text-end [&_th]:whitespace-nowrap [&_td:nth-child(2)]:whitespace-nowrap">
        <caption className="pb-2 text-start">
          <span className="flex flex-wrap items-baseline justify-between gap-x-2">
            {m.ai_hosted_rates({ version: quote.priceVersion })}
            <bdi>{quote.assetId}</bdi>
          </span>
        </caption>
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="pt-1 text-start font-normal">
              {m.ai_hosted_tokens()}
            </th>
            <th scope="col" className="px-2 pt-1 text-end font-normal">
              {m.ai_hosted_limit()}
            </th>
            <th scope="col" className="pt-1 text-end font-normal">
              {m.ai_hosted_rate()}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="text-start font-medium">
              {m.ai_hosted_input()}
            </th>
            <td className="px-2">{tokens.format(quote.maxInputTokens)}</td>
            <td>{formatEconomyAmount(locale, quote.inputPerMillion, quote.scale)}</td>
          </tr>
          <tr>
            <th scope="row" className="pb-1 text-start font-medium">
              {m.ai_hosted_output()}
            </th>
            <td className="px-2 pb-1">{tokens.format(quote.maxOutputTokens)}</td>
            <td className="pb-1">{formatEconomyAmount(locale, quote.outputPerMillion, quote.scale)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function HostedPrompt({ prompt }: { prompt: string }) {
  const promptId = useId();
  const promptRef = useRef<HTMLPreElement>(null);
  useLayoutEffect(() => {
    const section = promptRef.current?.closest('details');
    if (section?.open && section.querySelector('summary') === document.activeElement)
      section.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <div className="space-y-2">
      <p id={promptId} className="font-medium">
        {m.ai_hosted_prompt()}
      </p>
      <pre
        ref={promptRef}
        role="region"
        aria-labelledby={promptId}
        tabIndex={0}
        dir="auto"
        className="max-h-40 overflow-auto rounded-lg bg-muted p-3 font-sans whitespace-pre-wrap"
      >
        {prompt}
      </pre>
    </div>
  );
}

export function HostedReview({
  accountId,
  task,
  request,
  current,
  accept,
  back,
  unavailableMessage,
  retired: taskRetired = false,
}: ReviewProps) {
  const visibility = useContext(HostedReviewActive);
  const retired = taskRetired || visibility?.admitted === false;
  const prompt = inferencePrompt(task);
  const [review, setReview] = useState<Review>({ kind: 'ready' });
  const remember = useContext(RememberPayment);
  useLayoutEffect(() => {
    if (review.kind === 'receipt' || review.kind === 'unconfirmed') remember?.({ ticket: task.ticket, result: review });
  }, [remember, review, task.ticket]);
  const [busy, setBusy] = useState<'run' | 'quote' | null>(null);
  // A retry can be the first delivery. Retire permission to dispatch independently of the
  // reader session, which still has to receive a settlement for an already sent command.
  const retiredTask = useRef(retired);
  useLayoutEffect(() => {
    retiredTask.current = retired;
    if (retired && !busy && review.kind === 'lost') {
      setReview({ kind: 'unconfirmed', quoteId: review.quote.quoteId });
    }
  }, [retired, busy, review]);
  const keepReview = visibility?.setActive;
  const active = busy === 'run' || review.kind === 'receipt' || review.kind === 'lost' || review.kind === 'unconfirmed';
  useLayoutEffect(() => {
    if (!active || !keepReview) return;
    keepReview(true);
    return () => keepReview(false);
  }, [active, keepReview]);
  const [expired, setExpired] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const price = review.kind === 'quoted' || review.kind === 'lost' ? review.quote : undefined;
  const result = useRef<HTMLDivElement>(null);
  const quoteButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const group = useContext(PaymentReview);
  const track = group?.track;
  const another = !!group?.payment && group.payment.id !== id;
  const [noted, note] = useState(false);
  const unsettled =
    review.kind === 'unconfirmed' ||
    (review.kind === 'receipt' && (review.receipt.status === 'reserved' || review.receipt.status === 'uncertain'));
  const protect = busy === 'run' || review.kind === 'lost' || (unsettled && !noted);
  useLayoutEffect(() => {
    if (!protect || !track) return;
    track({
      id,
      reveal() {
        const element = result.current;
        if (!element) return;
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          if (parent instanceof HTMLDetailsElement) parent.open = true;
        }
        element.focus({ preventScroll: true });
        element.scrollIntoView({ block: 'center' });
      },
    });
    return () => track(null);
  }, [id, protect, track]);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (retired || review.kind !== 'quoted') return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(review.quote.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [review, retired]);
  useEffect(() => {
    if (review.kind !== 'ready' && !result.current?.closest('details:not([open])')) result.current?.focus();
  }, [review, retired]);

  async function submit(quote?: InferenceQuote) {
    if (pending.current || another || retiredTask.current || !current()) return;
    if (review.kind === 'quoted' && quote && !(Date.parse(quote.expiresAt) > Date.now())) {
      setExpired(true);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(quote ? 'run' : 'quote');
    try {
      const promptFingerprint = await inferencePromptFingerprint(prompt).catch(() => null);
      if (controller.signal.aborted || retiredTask.current || !current()) return;
      if (!promptFingerprint || (quote && promptFingerprint !== quote.promptFingerprint)) {
        setReview(
          review.kind === 'lost'
            ? { kind: 'unconfirmed', quoteId: review.quote.quoteId }
            : { kind: promptFingerprint ? 'stale' : 'unavailable' },
        );
        return;
      }
      const command: HostedCommand = quote
        ? {
            kind: 'run',
            task,
            promptFingerprint: quote.promptFingerprint,
            quoteId: quote.quoteId,
            authorizedMaximum: quote.maximum,
            idempotencyKey: review.kind === 'lost' ? review.key : crypto.randomUUID(),
          }
        : { kind: 'quote', task, promptFingerprint };
      const reply = await request(command, controller.signal).catch(() => ({ kind: 'lost' as const }));
      if (controller.signal.aborted || !current()) return;
      if (reply.kind === 'receipt' && quote && reply.receipt.quoteId === quote.quoteId) {
        let accepted = false;
        if (!retiredTask.current && reply.receipt.status === 'captured' && !reply.replayed && reply.text !== null) {
          try {
            accepted = accept(reply.text);
          } catch {
            // A malformed answer must never put a settled command back on the payment button.
          }
        }
        setReview({ kind: 'receipt', receipt: reply.receipt, replayed: reply.replayed, accepted });
      } else if (reply.kind === 'quoted' && command.kind === 'quote' && reply.quote.purpose === task.purpose) {
        if (reply.quote.promptFingerprint !== promptFingerprint) {
          setReview({ kind: 'stale' });
          return;
        }
        setExpired(Date.parse(reply.quote.expiresAt) <= Date.now());
        setReview(reply);
      } else if (command.kind === 'run' && quote && (reply.kind === 'lost' || reply.kind === 'receipt')) {
        setReview({ kind: 'lost', quote, key: command.idempotencyKey });
      } else if (review.kind === 'lost') {
        // A refused replay says nothing about the first attempt. Do not offer a replacement charge.
        setReview({ kind: 'unconfirmed', quoteId: review.quote.quoteId });
      } else if (reply.kind === 'stale') {
        setReview({ kind: 'stale' });
      } else {
        setReview({ kind: reply.kind === 'rejected' ? 'rejected' : 'unavailable' });
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        if (current()) setBusy(null);
      }
    }
  }

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setBusy(null);
    if ((busy === 'run' || review.kind === 'lost') && price) {
      // The reservation may already have committed. Stopping the wait cannot undo it.
      setReview({ kind: 'unconfirmed', quoteId: price.quoteId });
      return;
    }
    setReview({ kind: 'ready' });
    requestAnimationFrame(() => quoteButton.current?.focus());
  }

  const retry = review.kind === 'lost';
  const amount = price && assetAmount(getLocale(), price, price.maximum);
  return (
    <div className="min-w-0 space-y-3 text-sm leading-relaxed wrap-anywhere">
      {!retired &&
        review.kind !== 'receipt' &&
        review.kind !== 'unavailable' &&
        review.kind !== 'unconfirmed' &&
        review.kind !== 'stale' &&
        (task.purpose === 'list_order' ? (
          <NativeDisclosure label={m.feeds_ai_preview()}>
            <HostedPrompt prompt={prompt} />
          </NativeDisclosure>
        ) : (
          <HostedPrompt prompt={prompt} />
        ))}
      <div
        ref={result}
        tabIndex={-1}
        className="scroll-my-3 space-y-3 rounded-md leading-5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        aria-busy={!!busy}
      >
        {review.kind === 'receipt' || review.kind === 'unconfirmed' ? (
          <PaymentResult result={review} />
        ) : retired && busy !== 'run' ? (
          <WalletLink />
        ) : review.kind === 'unavailable' || review.kind === 'stale' ? (
          <div>
            <p role="status">
              {review.kind === 'stale' ? m.ai_hosted_stale() : (unavailableMessage ?? m.ai_hosted_unavailable())}
            </p>
            <WalletLink />
          </div>
        ) : price && amount ? (
          <>
            <QuoteTerms accountId={accountId} quote={price} />
            {busy ? (
              <p role="status">{busy === 'quote' ? m.ai_hosted_quoting() : m.ai_hosted_running()}</p>
            ) : retry ? (
              <div role="alert">
                <p>{m.ai_hosted_lost({ amount })}</p>
                <QuoteReference id={price.quoteId} />
              </div>
            ) : expired ? (
              <p role="status">{m.ai_hosted_expired()}</p>
            ) : (
              <p>{m.ai_hosted_hold()}</p>
            )}
            {busy ? (
              <Button type="button" variant="outline" className={reviewButton} onClick={cancel}>
                {busy === 'run' ? m.ai_hosted_stop() : m.action_cancel()}
              </Button>
            ) : (
              <div className="flex min-w-0 flex-wrap items-stretch gap-2">
                {retry && <WalletLink />}
                {expired && !retry ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={reviewButton}
                    disabled={another}
                    onClick={() => submit()}
                  >
                    {m.ai_hosted_quote()}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    className={reviewButton}
                    variant={retry ? 'outline' : 'default'}
                    disabled={another}
                    onClick={() => submit(price)}
                  >
                    {retry ? m.ai_hosted_retry() : m.ai_hosted_send()}
                  </Button>
                )}
                <Button type="button" variant="outline" className={reviewButton} onClick={cancel}>
                  {retry ? m.ai_hosted_stop() : m.ai_hosted_cancel()}
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            {review.kind === 'rejected' && (
              <div role="alert">
                <p>{m.ai_hosted_rejected()}</p>
                <WalletLink />
              </div>
            )}
            <p>{m.ai_hosted_quote_notice()}</p>
            <Button
              ref={quoteButton}
              type="button"
              variant="outline"
              className={reviewButton}
              disabled={!!busy || another}
              onClick={() => submit()}
            >
              {busy ? m.ai_hosted_quoting() : m.ai_hosted_quote()}
            </Button>
            {back && !busy && (
              <Button type="button" variant="ghost" className={reviewButton} onClick={back}>
                {m.ai_shortlist_back()}
              </Button>
            )}
            {busy && (
              <Button type="button" variant="ghost" className={reviewButton} onClick={cancel}>
                {m.action_cancel()}
              </Button>
            )}
          </>
        )}
        {track && unsettled && !noted && (
          <Button
            type="button"
            variant="outline"
            className={reviewButton}
            onClick={() => {
              note(true);
              result.current?.focus();
            }}
          >
            {m.ai_hosted_noted()}
          </Button>
        )}
      </div>
    </div>
  );
}
