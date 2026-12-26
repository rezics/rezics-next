import { ResourceIdentifier } from '../../resource-identifier';
import { AccountReference, InterventionIdentity } from '../intervention-identity';
import { accountStatus } from './status';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { sessionQuery } from '../../session/query';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { parseIntent, type Action, type Intent, type Outcome, type Page } from './data';
import { commandRequest, reviewRequest } from './request';

type DisplayIdentity = Readonly<{ kind: 'actor' | 'organization'; displayName: string | null; handle: string | null }>;
type Confirmation = Readonly<{ intent: Intent; identity: DisplayIdentity }>;

const identityLabel = (identity: DisplayIdentity) =>
  identity.displayName || (identity.handle ? `@${identity.handle}` : m.lifecycle_unnamed_account());

type IO = { read(signal: AbortSignal): Promise<Page>; change(intent: Intent, signal: AbortSignal): Promise<Outcome> };
const actionLabel = (action: Action) => (action === 'suspend' ? m.lifecycle_suspend() : m.lifecycle_reinstate());
const reviewButton = 'ui-control h-auto min-h-11 w-full whitespace-normal wrap-anywhere sm:w-fit';
const focusTarget =
  'scroll-mt-24 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';

function statusText(status: Page['status'] | Outcome['status']) {
  switch (status) {
    case 'denied':
      return m.lifecycle_denied();
    case 'signed-out':
      return m.lifecycle_signed_out();
    case 'missing':
      return m.lifecycle_missing();
    case 'pending':
      return m.lifecycle_pending();
    case 'conflict':
      return m.lifecycle_conflict();
    case 'refused':
      return m.lifecycle_refused();
    case 'recorded':
      return m.lifecycle_recorded();
    case 'uncertain':
      return m.lifecycle_uncertain();
    default:
      return m.lifecycle_unavailable();
  }
}

type ReviewProps = { initial: Page; io: IO; viewerId?: string | null };
export function AccountLifecyclePage({ initial, io, viewerId = null }: ReviewProps) {
  const resource = useRef(initial.status === 'ready' ? initial.account.id : 'unavailable');
  if (initial.status === 'ready') resource.current = initial.account.id;
  // A replacement resource starts a fresh review and retires the previous resource's callbacks.
  // A failed selection refresh does not discard a command whose result is still uncertain.
  return (
    <AuthoringDepartureBoundary sessionBound={false}>
      <LifecycleReview key={resource.current} initial={initial} io={io} viewerId={viewerId} />
    </AuthoringDepartureBoundary>
  );
}

/** Bind even when a containing departure owner does not bind its own children to a session. */
function useReviewCaller() {
  const client = useContext(QueryClientContext);
  const read = useCallback(() => {
    const session = client?.getQueryData(sessionQuery.queryKey);
    return JSON.stringify([session?.state, session?.subject, session?.csrfToken]);
  }, [client]);
  const [owner] = useState(() => ({ client, session: read() }));
  const retired = useRef(false);
  const current = useCallback(() => {
    if (owner.client !== client || owner.session !== read()) retired.current = true;
    return !retired.current;
  }, [client, owner, read]);
  const subscribe = useCallback(
    (listener: () => void) =>
      client?.getQueryCache().subscribe(() => {
        current();
        listener();
      }) ?? (() => {}),
    [client, current],
  );
  const snapshot = useCallback(() => JSON.stringify([current(), read()]), [current, read]);
  const session = useSyncExternalStore(subscribe, snapshot, snapshot);
  return { current, session };
}

const authorityLost = (page: { status: string }): page is { status: 'denied' | 'signed-out' | 'missing' } =>
  ['denied', 'signed-out', 'missing'].includes(page.status);

function LifecycleReview({ initial, io, viewerId }: ReviewProps) {
  const id = useId();
  const actionId = `${id}-action`;
  const reasonId = `${id}-reason`;
  const reasonHelpId = `${id}-reason-help`;
  const titleId = `${id}-confirm-title`;
  const statusId = `${id}-current`;
  const status = useRef<HTMLDivElement>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const resultPanel = useRef<HTMLDivElement>(null);
  const revokedStatus = useRef<HTMLParagraphElement>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const focusAfterReview = useRef<'review' | 'edit' | null>(null);
  const [page, setPage] = useState(initial);
  const currentPage = useRef(initial);
  const accountId = useRef(initial.status === 'ready' ? initial.account.id : null);
  const [defaultAction] = useState(() =>
    initial.status === 'ready' && !initial.offered.includes('suspend') ? (initial.offered[0] ?? 'suspend') : 'suspend',
  );
  const [action, setAction] = useState<Action>(defaultAction);
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  useLayoutEffect(() => {
    if (!outcome) return;
    resultPanel.current?.focus();
    status.current?.scrollIntoView?.({ block: 'start' });
  }, [outcome]);
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  // Synchronous exclusion prevents two clicks from starting two effects before React re-renders.
  const inFlight = useRef(false);
  const unresolved = useRef<Intent | null>(null);
  const lastRead = useRef(false);
  const ambiguous = useRef(false);
  const retryable = useRef(false);
  const active = useRef(true);
  const request = useRef<AbortController | null>(null);
  const currentConfirmation = useRef<Confirmation | null>(null);
  const caller = useReviewCaller();
  const incoming = useRef(initial);
  incoming.current = initial;
  const [retired, setRetired] = useState(false);
  const current = () =>
    active.current && caller.current() && !authorityLost(incoming.current) && !authorityLost(currentPage.current);
  function retire() {
    active.current = false;
    request.current?.abort();
    currentConfirmation.current = null;
    unresolved.current = null;
  }
  useEffect(() => {
    active.current = true;
    return () => {
      retire();
    };
  }, []);

  const reconciled = outcome?.status === 'recorded' && outcome.effects?.state === 'complete';
  const needsDecision = () =>
    current() &&
    !reconciled &&
    (unresolved.current !== null || confirmation !== null || reason !== '' || action !== defaultAction);
  const departure = useAuthoringDeparture(
    needsDecision,
    () => current() && !reconciled && unresolved.current !== null,
    JSON.stringify([action, reason, confirmation?.intent.key, outcome?.status, busy, reconciled, caller.session]),
    undefined,
    () => {
      retire();
      setRetired(true);
    },
    undefined,
    {
      title: m.lifecycle_leave_title(),
      unsaved: m.lifecycle_leave_unsaved(),
      pending: outcome?.status === 'recorded' ? m.lifecycle_locked() : m.container_lifecycle_leave_pending(),
    },
  );
  const authorized = current();
  useLayoutEffect(() => {
    if (!authorized) {
      if (inFlight.current) revokedStatus.current?.focus();
      retire();
      departure.release();
    }
  }, [authorized, departure.release]);

  function replaceConfirmation(value: Confirmation | null) {
    currentConfirmation.current = value;
    setConfirmation(value);
  }
  function updatePage(value: Page) {
    currentPage.current = value;
    if (value.status === 'ready') accountId.current ??= value.account.id;
    if (value.status === 'ready' && value.account.id !== accountId.current) {
      retire();
      setRetired(true);
    }
    if (authorityLost(value)) retire();
    setPage(value);
  }
  const offered = page.status === 'ready' ? page.offered : [];
  const selected = offered.includes(action) ? action : offered[0];
  const canChoose = !busy && !locked && selected !== undefined;

  useLayoutEffect(() => {
    const focus = focusAfterReview.current;
    focusAfterReview.current = null;
    if (!authorized || !focus) return;
    if (focus === 'review') {
      reviewTitle.current?.focus();
      if (!locked) reviewTitle.current?.scrollIntoView?.({ block: 'start' });
    } else if (canChoose && reasonField.current) reasonField.current.focus();
    else status.current?.focus();
  }, [authorized, canChoose, confirmation, locked]);

  function backToDraft(review: Confirmation) {
    if (!current() || inFlight.current || unresolved.current || currentConfirmation.current !== review) return;
    focusAfterReview.current = 'edit';
    replaceConfirmation(null);
  }

  async function read() {
    if (!current() || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      request.current = new AbortController();
      const next = await reviewRequest((signal) => io.read(signal), request.current.signal);
      if (current()) updatePage(next);
    } catch {
      if (current()) updatePage({ status: 'unavailable' });
    } finally {
      // Replaying an uncertain command requires a bounded read attempt first, even if unavailable.
      if (current()) {
        lastRead.current = true;
        inFlight.current = false;
        setBusy(false);
      }
    }
  }
  async function send(review: Confirmation) {
    const intent = review.intent;
    const available = currentPage.current;
    if (
      !current() ||
      currentConfirmation.current !== review ||
      inFlight.current ||
      available.status !== 'ready' ||
      available.account.id !== intent.accountId ||
      !available.offered.includes(intent.action) ||
      (unresolved.current !== null && (unresolved.current !== intent || !retryable.current || !lastRead.current))
    )
      return;
    inFlight.current = true;
    unresolved.current = intent;
    lastRead.current = false;
    if (!locked) focusAfterReview.current = 'review';
    setLocked(true);
    setBusy(true);
    let result: Outcome;
    try {
      request.current = new AbortController();
      result = await commandRequest((signal) => io.change(intent, signal), request.current.signal);
    } catch {
      // A BFF response can be lost after the native commit. Preserve exactly this intent.
      result = { status: 'uncertain', current: { status: 'unavailable' } };
    }
    if (!current()) return;
    if (authorityLost(result)) {
      // Revoking local authority makes no claim about an earlier native effect.
      updatePage({ status: result.status });
      return;
    }
    if (['recorded', 'uncertain', 'pending'].includes(result.status)) ambiguous.current = true;
    // A later denial before receipt access cannot settle an earlier lost response.
    if (ambiguous.current && !['recorded', 'uncertain', 'pending'].includes(result.status))
      result = { status: 'uncertain', current: result.current ?? { status: 'unavailable' } };
    setOutcome(result);
    retryable.current = result.status === 'uncertain';
    updatePage(result.current ?? { status: 'unavailable' });
    if (!ambiguous.current) {
      // An explicit native not_applied result or a pre-command refusal permits editing again.
      unresolved.current = null;
      setLocked(false);
      replaceConfirmation(null);
    }
    inFlight.current = false;
    setBusy(false);
  }

  const contextIdentity =
    page.status === 'ready'
      ? page.account
      : (confirmation?.identity ?? (initial.status === 'ready' ? initial.account : null));

  if (retired || !authorized) {
    const revoked = authorityLost(initial) ? initial : page;
    return (
      <article className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-8 wrap-anywhere">
        <header className="flex flex-col gap-3">
          <PageHeading>{m.lifecycle_title()}</PageHeading>
        </header>
        <ContentSection>
          <ContentSectionHeader>
            <ContentSectionTitle>{m.lifecycle_target()}</ContentSectionTitle>
          </ContentSectionHeader>
          <ContentSectionBody className="flex flex-col gap-4 sm:gap-5">
            <p ref={revokedStatus} role="status" tabIndex={-1} className={focusTarget}>
              {authorityLost(revoked) ? statusText(revoked.status) : m.thread_authoring_session_changed()}
            </p>
            <Button className={reviewButton} variant="outline" onClick={() => window.location.reload()}>
              {m.settings_reload()}
            </Button>
          </ContentSectionBody>
        </ContentSection>
      </article>
    );
  }

  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-8 wrap-anywhere">
      <header className="flex flex-col gap-3">
        <PageHeading>{m.lifecycle_title()}</PageHeading>
        {viewerId && (
          <AccountReference id={viewerId} label={m.lifecycle_acting_account()} otherId={accountId.current} />
        )}
      </header>
      <ContentSection>
        <ContentSectionHeader>
          {contextIdentity && accountId.current ? (
            <InterventionIdentity account={{ ...contextIdentity, id: accountId.current }} viewerId={viewerId} />
          ) : (
            <ContentSectionTitle>
              <h2>{m.lifecycle_target()}</h2>
            </ContentSectionTitle>
          )}
        </ContentSectionHeader>
        <ContentSectionBody>
          <div
            ref={status}
            id={statusId}
            tabIndex={-1}
            role="group"
            aria-label={m.rwaccountstop_current()}
            aria-describedby={`${statusId}-value`}
            className={`${focusTarget} flex flex-wrap items-center gap-x-3 gap-y-2`}
          >
            <h2 className="text-sm font-medium text-muted-foreground">{m.rwaccountstop_current()}</h2>
            <p id={`${statusId}-value`} role="status" aria-busy={busy} className="font-medium">
              {page.status === 'ready' ? accountStatus(page.currentState) : statusText(page.status)}
            </p>
            <Button
              className={`${reviewButton} sm:ml-auto`}
              variant="outline"
              disabled={busy}
              onClick={() => void read()}
            >
              {m.lifecycle_read_current()}
            </Button>
          </div>
          {page.status === 'ready' &&
            !locked &&
            (!offered.length || (confirmation && !offered.includes(confirmation.intent.action))) && (
              <p className="mt-3">{m.lifecycle_capability_unavailable()}</p>
            )}
        </ContentSectionBody>
      </ContentSection>
      {outcome && (
        <div
          ref={resultPanel}
          tabIndex={-1}
          role="status"
          aria-live="polite"
          className={`${focusTarget} flex flex-col gap-2 border-l-2 border-primary pl-4`}
        >
          {!['recorded', 'uncertain', 'pending'].includes(outcome.status) && (
            <h2 className="font-semibold">{m.lifecycle_not_applied()}</h2>
          )}
          <p>{statusText(outcome.status)}</p>
          {outcome.status === 'recorded' && outcome.effects?.state === 'pending' && <p>{m.lifecycle_pending()}</p>}
        </div>
      )}
      {outcome && <p className="text-sm text-muted-foreground">{m.rwaccountstop_check_help()}</p>}
      {page.status === 'ready' && !confirmation && (offered.length > 0 || reason !== '') && (
        <form
          className="min-w-0 border-t border-border pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (
              !current() ||
              page !== currentPage.current ||
              inFlight.current ||
              unresolved.current ||
              currentConfirmation.current ||
              !canChoose ||
              !selected ||
              reason.length > 2000
            )
              return;
            // Only an explicitly unapplied request can return to this form.
            setOutcome(null);
            focusAfterReview.current = 'review';
            replaceConfirmation({
              intent: parseIntent({
                accountId: page.account.id,
                action: selected,
                key: crypto.randomUUID(),
                ...(reason === '' ? {} : { reason }),
              }),
              // Display only: later availability reads must not relabel the confirmed request.
              identity: Object.freeze({
                kind: page.account.kind,
                displayName: page.account.displayName,
                handle: page.account.handle,
              }),
            });
          }}
        >
          <fieldset disabled={!canChoose} className="flex flex-col gap-4 sm:gap-5">
            <legend className={offered.length === 1 ? 'mb-3 text-xl font-semibold' : 'sr-only'}>
              {offered.length === 1 ? actionLabel(offered[0]!) : m.lifecycle_action()}
            </legend>
            <FieldGroup>
              {offered.length !== 1 && (
                <Field>
                  <FieldLabel htmlFor={actionId}>{m.lifecycle_action()}</FieldLabel>
                  <Select
                    disabled={!canChoose}
                    items={
                      offered.length
                        ? offered.map((value) => ({ value, label: actionLabel(value) }))
                        : [{ value: '', label: m.lifecycle_capability_unavailable() }]
                    }
                    value={selected ?? ''}
                    onValueChange={(value) => setAction(value! as Action)}
                  >
                    <SelectTrigger id={actionId} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {offered.length === 0 && (
                          <SelectItem value="">{m.lifecycle_capability_unavailable()}</SelectItem>
                        )}
                        {offered.map((item) => (
                          <SelectItem key={item} value={item}>
                            {actionLabel(item)}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor={reasonId}>{m.lifecycle_reason()}</FieldLabel>
                <Textarea
                  ref={reasonField}
                  id={reasonId}
                  className="min-h-28"
                  maxLength={2000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  aria-describedby={reasonHelpId}
                />
                <FieldDescription id={reasonHelpId}>{m.lifecycle_reason_help()}</FieldDescription>
              </Field>
            </FieldGroup>
            <Button className={reviewButton} type="submit">
              {m.lifecycle_review()}
            </Button>
          </fieldset>
        </form>
      )}
      {confirmation && (
        <section
          aria-labelledby={titleId}
          className="flex max-w-full flex-col gap-4 rounded-lg bg-muted/40 p-4 sm:gap-5 sm:p-6"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || locked || busy) return;
            event.preventDefault();
            backToDraft(confirmation);
          }}
        >
          <h2
            ref={reviewTitle}
            id={titleId}
            tabIndex={-1}
            className={`${focusTarget} text-lg font-semibold sm:text-xl`}
          >
            {locked ? m.rwaccountstop_request() : m.lifecycle_confirmation()}
          </h2>
          <dl className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-y-3 [&_dt:not(:first-child)]:mt-3 sm:[&_dt:not(:first-child)]:mt-0">
            {viewerId && (
              <>
                <dt className="font-semibold">{m.lifecycle_acting_account()}</dt>
                <dd>
                  <ResourceIdentifier
                    value={viewerId}
                    label={m.lifecycle_acting_account()}
                    peers={[confirmation.intent.accountId]}
                  />
                </dd>
              </>
            )}
            <dt className="font-semibold">{m.lifecycle_target()}</dt>
            <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
              <p className="break-words font-semibold [overflow-wrap:anywhere]">
                {identityLabel(confirmation.identity)}
              </p>
              {confirmation.identity.displayName && confirmation.identity.handle && (
                <p className="break-words [overflow-wrap:anywhere]">@{confirmation.identity.handle}</p>
              )}
              <ResourceIdentifier
                value={confirmation.intent.accountId}
                label={m.lifecycle_target()}
                peers={viewerId ? [viewerId] : []}
              />
            </dd>
            <dt className="font-semibold">{m.lifecycle_action()}</dt>
            <dd className="break-words [overflow-wrap:anywhere]">{actionLabel(confirmation.intent.action)}</dd>
            <dt className="font-semibold">{m.lifecycle_reason()}</dt>
            <dd className="min-w-0 whitespace-pre-wrap [unicode-bidi:plaintext] break-words [overflow-wrap:anywhere]">
              {confirmation.intent.reason ?? m.lifecycle_no_reason()}
            </dd>
          </dl>
          <p className="border-t pt-4 leading-relaxed">
            {confirmation.intent.action === 'suspend' ? m.lifecycle_suspend_effect() : m.lifecycle_reinstate_effect()}
          </p>
          {!locked && (
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button
                className={reviewButton}
                variant="outline"
                disabled={busy}
                onClick={() => backToDraft(confirmation)}
              >
                {m.lifecycle_cancel()}
              </Button>
              <Button
                className={reviewButton}
                variant={confirmation.intent.action === 'suspend' ? 'destructive' : 'default'}
                disabled={busy || !offered.includes(confirmation.intent.action)}
                onClick={() => void send(confirmation)}
              >
                {actionLabel(confirmation.intent.action)}
              </Button>
            </div>
          )}
          {locked && !reconciled && <p>{m.lifecycle_locked()}</p>}
          <NativeDisclosure label={m.lifecycle_operation_details()}>
            <div className="mt-2 flex flex-col gap-3 text-sm">
              {outcome?.status !== 'recorded' && <p>{m.lifecycle_operation_help()}</p>}
              <dl className="flex flex-col gap-1">
                <dt>{m.lifecycle_request_key()}</dt>
                <dd className="select-all break-all font-mono">{confirmation.intent.key}</dd>
                {outcome?.status === 'recorded' && (
                  <>
                    <dt>{m.lifecycle_receipt_id()}</dt>
                    <dd className="select-all break-all font-mono">{outcome.receiptId}</dd>
                  </>
                )}
              </dl>
            </div>
          </NativeDisclosure>
        </section>
      )}
      <div className="flex flex-col gap-4 empty:hidden sm:gap-5">
        {(confirmation || outcome || (!selected && reason !== '')) && (
          <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:flex-wrap">
            <Button
              className={reviewButton}
              variant="link"
              aria-controls={statusId}
              onClick={() => status.current?.focus()}
            >
              {m.rwaccountstop_current()}
            </Button>
            {confirmation && outcome?.status === 'uncertain' && (
              <Button
                className={reviewButton}
                variant="outline"
                disabled={busy || !lastRead.current || !offered.includes(confirmation.intent.action)}
                onClick={() => void send(confirmation)}
              >
                {m.lifecycle_retry_same()}
              </Button>
            )}
          </div>
        )}
      </div>
      <NativeDisclosure label={m.lifecycle_technical_details()}>
        <div className="mt-2 flex flex-col gap-3 text-sm text-muted-foreground">
          <p>{m.lifecycle_protocol_help()}</p>
          {(page.status !== 'ready' || page.currentState === 'unavailable') && <p>{m.lifecycle_availability_help()}</p>}
        </div>
      </NativeDisclosure>
    </article>
  );
}
