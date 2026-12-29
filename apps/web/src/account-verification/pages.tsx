import { ClaimApplication, ClaimManagement } from './claim-management';
import { claimDescription } from '../settings/verification';
import { ResourceIdentifier } from '../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type RefObject } from 'react';
import { ApplicationEvidence, Evidence } from '../settings/verification-evidence';
import { BadgeCheck, ChevronDown, ChevronLeft } from 'lucide-react';
import { verificationHref, reviewHref } from './links';
import { PageHeading } from '../shell/page-heading';
import { Button } from '@rezics/ui/shadcn/button';
import { Badge } from '@rezics/ui/shadcn/badge';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Tombstone } from '@rezics/ui/tombstone';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { accountHref, subjectHref } from '../subject/subject-href';
import type { AccountPage, AgentVerificationRequest, Identity, Operation, ReadState, ReviewPage } from './transport';
import {
  actionLabel,
  OperationFeedback,
  OperationForm,
  useOperationAttempt,
  type SubmitOperation,
  VerificationDeparture,
  VerificationDecisions,
  VerificationLink,
  verificationButtonClass,
  useVerificationNavigation,
} from './operation';

const linkClass =
  'inline-flex max-w-full ui-control items-center font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto w-full max-w-4xl min-w-0 space-y-5 pb-8 wrap-anywhere">
      <header className="space-y-1 border-b border-border pb-4">
        <VerificationLink className={`${linkClass} gap-1 text-sm`} href={`/${getLocale()}/accounts`}>
          <ChevronLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          {m.av_accounts()}
        </VerificationLink>
        <PageHeading>{title}</PageHeading>
      </header>
      {children}
    </section>
  );
}

export function PageState({
  state,
  retry,
  retryButtonProps,
}: {
  state: 'loading' | 'denied' | 'preparing' | 'unavailable' | 'invalid';
  retry?: () => void;
  retryButtonProps?: Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onKeyDown' | 'onPointerDown'>;
}) {
  const message = {
    loading: m.av_loading,
    denied: m.av_denied,
    preparing: m.av_preparing,
    unavailable: m.av_unavailable,
    invalid: m.av_invalid,
  }[state]();
  return (
    <div className="space-y-3" aria-busy={state === 'loading'}>
      <p role={state === 'unavailable' || state === 'invalid' ? 'alert' : 'status'}>{message}</p>
      {retry && state !== 'loading' && (
        <Button
          className={verificationButtonClass}
          type="button"
          variant="outline"
          onClick={retry}
          {...retryButtonProps}
        >
          {m.av_refresh()}
        </Button>
      )}
    </div>
  );
}

function AccountReference({ account }: { account: Identity | null }) {
  return account ? (
    account.handle ? (
      <VerificationLink className={linkClass} href={`/${getLocale()}/@${encodeURIComponent(account.handle)}`}>
        <span>
          <bdi>{account.name}</bdi> <bdi className="text-sm font-normal text-muted-foreground">@{account.handle}</bdi>
        </span>
      </VerificationLink>
    ) : (
      <span className="break-words">{account.name}</span>
    )
  ) : (
    <Tombstone shape="row" labels={{ unavailable: m.av_profile_unavailable() }} />
  );
}
function requestState(request: AgentVerificationRequest) {
  return {
    pending: m.av_pending,
    approving: m.av_approving,
    approved: m.av_approved,
    rejected: m.av_rejected,
    withdrawn: m.av_withdrawn,
    failed: m.av_failed,
  }[request.state]();
}

function RequestDetails({ request }: { request: AgentVerificationRequest }) {
  return (
    <>
      {request.reason && (
        <p className="whitespace-pre-wrap break-words">
          {m.av_reason()}: {request.reason}
        </p>
      )}
      {request.problem && (
        <p role="alert" className="break-words">
          {request.problem.detail}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {m.av_updated()}{' '}
        <time dateTime={request.updatedAt}>
          {new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(
            new Date(request.updatedAt),
          )}{' '}
          UTC
        </time>
      </p>
    </>
  );
}

function ReviewContent({
  children,
}: {
  children: (navigate: ReturnType<typeof useVerificationNavigation>) => ReactNode;
}) {
  return children(useVerificationNavigation());
}

export function ReviewPageView(props: Parameters<typeof ReviewPageViewContent>[0]) {
  return (
    <VerificationDeparture>
      <ReviewPageViewContent key={props.viewerId} {...props} />
    </VerificationDeparture>
  );
}

function ReviewPageViewContent({
  page,
  operations,
  viewerId,
  submit,
  refresh,
  retry,
  next,
  previous,
  canPrevious = false,
  first,
  queueRegionRef,
  canWrite = true,
}: {
  page: ReadState<ReviewPage> | { state: 'loading' };
  operations: string[];
  viewerId: string | null;
  submit: SubmitOperation;
  refresh: () => void;
  retry?: (origin?: HTMLElement | null) => void;
  next: (cursor: string, origin?: HTMLElement | null) => void;
  previous?: (origin?: HTMLElement | null) => void;
  canPrevious?: boolean;
  first: (origin?: HTMLElement | null) => void;
  queueRegionRef?: RefObject<HTMLDivElement | null>;
  canWrite?: boolean;
}) {
  const actions: Operation['action'][] = [];
  if (operations.includes('verification_request.approve')) actions.push('approve');
  if (operations.includes('verification_request.reject')) actions.push('reject');
  const authorized = !!viewerId && page.state !== 'denied' && page.state !== 'preparing' && actions.length > 0;
  // A replacement query temporarily has no discovery data. Keep the feedback lifetime
  // through readback, but derive all controls from the current response alone.
  const authority = `${authorized}:${actions.join(',')}`;
  const lastObservation = useRef(authority);
  const reading = page.state === 'loading' || page.state === 'unavailable';
  useLayoutEffect(() => {
    if (!reading) lastObservation.current = authority;
  }, [reading, authority]);
  const operation = useOperationAttempt(
    viewerId ? `verification:${viewerId}:review` : null,
    submit,
    refresh,
    canWrite,
    reading ? lastObservation.current : authority,
  );
  const disabled = !viewerId || !canWrite || operation.busy || !!operation.attempt;
  const command = operation.command;
  const keyboardOrigin = useRef<HTMLElement | null>(null);
  const keyboardProps: Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onKeyDown' | 'onPointerDown'> = {
    onKeyDown: (event) => {
      if (event.key === 'Enter' || event.key === ' ') keyboardOrigin.current = event.currentTarget;
    },
    onPointerDown: () => {
      keyboardOrigin.current = null;
    },
  };
  const takeKeyboardOrigin = () => {
    const origin = keyboardOrigin.current;
    keyboardOrigin.current = null;
    return origin;
  };
  return (
    <VerificationDecisions operation={operation} authorized={authorized}>
      <ReviewContent>
        {(navigate) => {
          const move = (action: (origin: HTMLElement | null) => void) => {
            const origin = takeKeyboardOrigin();
            navigate(() => action(origin));
          };
          return (
            <Frame title={m.av_review_title()}>
              <p className="max-w-prose text-muted-foreground">{m.av_review_help()}</p>
              {viewerId &&
                page.state !== 'denied' &&
                page.state !== 'preparing' &&
                (operation.result || operation.attempt) && (
                  <div className="space-y-3">
                    {command && operation.result?.state !== 'accepted' && (
                      <div className="space-y-2 break-words">
                        <p>
                          {m.av_application()}{' '}
                          <ResourceIdentifier value={command.targetId} label={m.av_application()} />
                        </p>
                        <p>
                          {m.av_decision()}: {actionLabel(command.action)}
                        </p>
                        <p className="whitespace-pre-wrap">
                          {m.av_reason()}: {command.reason}
                        </p>
                      </div>
                    )}
                    <OperationFeedback
                      operation={operation}
                      disabled={!canWrite || page.state !== 'ready' || !command || !actions.includes(command.action)}
                    />
                    {page.state === 'ready' && operation.result?.state === 'accepted' && operation.result.request && (
                      <VerificationLink
                        className={linkClass}
                        href={verificationHref(operation.result.request.accountId)}
                      >
                        {m.av_status_title()}
                      </VerificationLink>
                    )}
                  </div>
                )}
              <div
                ref={queueRegionRef}
                role="region"
                aria-label={m.av_review_title()}
                aria-busy={page.state === 'loading'}
                tabIndex={-1}
                className="space-y-5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-solid focus-visible:outline-ring"
              >
                {page.state !== 'ready' ? (
                  <div className="space-y-3">
                    <PageState
                      state={page.state}
                      retry={() => (retry ? retry(takeKeyboardOrigin()) : refresh())}
                      retryButtonProps={keyboardProps}
                    />
                    {page.state !== 'loading' && (
                      <Button
                        className={verificationButtonClass}
                        type="button"
                        variant="ghost"
                        onClick={() => move((origin) => first(origin))}
                        {...keyboardProps}
                      >
                        {m.av_first_page()}
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-3">
                      {canPrevious && previous && (
                        <Button
                          className={verificationButtonClass}
                          type="button"
                          variant="outline"
                          onClick={() => move((origin) => previous(origin))}
                          {...keyboardProps}
                        >
                          {m.av_previous_page()}
                        </Button>
                      )}
                      <Button className={verificationButtonClass} type="button" variant="outline" onClick={refresh}>
                        {m.av_refresh()}
                      </Button>
                      <Button
                        className={verificationButtonClass}
                        type="button"
                        variant="ghost"
                        onClick={() => move((origin) => first(origin))}
                        {...keyboardProps}
                      >
                        {m.av_first_page()}
                      </Button>
                    </div>
                    {page.value.requests.length === 0 && <p role="status">{m.av_empty()}</p>}
                    <div className="space-y-5">
                      {page.value.requests.map(({ request, account, subject }) => (
                        <ContentSection key={request.id}>
                          <ContentSectionHeader>
                            <ContentSectionTitle className="flex flex-wrap items-baseline justify-between gap-2">
                              {account ? (
                                <h2 className="text-xl">
                                  <AccountReference account={account} />
                                </h2>
                              ) : (
                                <AccountReference account={null} />
                              )}
                              <Badge variant="secondary">{requestState(request)}</Badge>
                            </ContentSectionTitle>
                            <p className="text-sm">{claimDescription(request)}</p>
                            {subject ? (
                              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                                <span className="text-sm text-muted-foreground">
                                  {m.settings_verification_subject()}
                                </span>
                                <VerificationLink
                                  className={linkClass}
                                  href={subjectHref({ id: subject.id, label: subject.name }, getLocale()).href}
                                >
                                  {subject.name}
                                </VerificationLink>
                              </div>
                            ) : (
                              <Tombstone shape="row" labels={{ unavailable: m.av_subject_unavailable() }} />
                            )}
                            <VerificationLink className={linkClass} href={verificationHref(request.accountId)}>
                              {m.av_status_title()}
                            </VerificationLink>
                          </ContentSectionHeader>
                          <ContentSectionBody className="space-y-5">
                            <details className="group space-y-4">
                              <NativeDisclosureSummary className="ui-control flex cursor-pointer items-center gap-2 py-2.5 font-medium text-primary">
                                <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
                                {m.av_evidence()}
                              </NativeDisclosureSummary>
                              <RequestDetails request={request} />
                              <Evidence request={request} />
                              {request.state === 'pending' && actions.length > 0 && (
                                <OperationForm
                                  key={`${viewerId}:${request.id}:${actions.join(',')}`}
                                  reconciled={
                                    command?.targetId === request.id && operation.result?.state === 'accepted'
                                  }
                                  actions={actions}
                                  targetId={request.id}
                                  draft={command?.targetId === request.id ? command : null}
                                  disabled={
                                    disabled ||
                                    (command?.targetId === request.id && operation.result?.state === 'accepted')
                                  }
                                  onSubmit={(input) => void operation.run(input)}
                                />
                              )}
                            </details>
                          </ContentSectionBody>
                        </ContentSection>
                      ))}
                    </div>
                    {page.value.next && (
                      <Button
                        className={verificationButtonClass}
                        type="button"
                        variant="outline"
                        onClick={() => move((origin) => next(page.value.next!, origin))}
                        {...keyboardProps}
                      >
                        {m.av_next_page()}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </Frame>
          );
        }}
      </ReviewContent>
    </VerificationDecisions>
  );
}

function subjectKind(type?: string | null) {
  if (type === 'schema:Person') return m.settings_verification_person();
  if (type === 'schema:Organization') return m.settings_verification_organization();
  return null;
}

export function AccountVerificationPageView(props: Parameters<typeof AccountVerificationPageViewContent>[0]) {
  return (
    <VerificationDeparture>
      <AccountVerificationPageViewContent key={props.viewerId} {...props} />
    </VerificationDeparture>
  );
}

function AccountVerificationPageViewContent({
  initialSubject,
  requestPenName = false,
  page,
  accountId,
  viewerId,
  submit,
  refresh,
  canWrite = true,
}: {
  initialSubject?: string | undefined;
  requestPenName?: boolean;
  page: ReadState<AccountPage> | { state: 'loading' };
  accountId: string;
  viewerId: string | null;
  submit: SubmitOperation;
  refresh: () => void;
  canWrite?: boolean;
}) {
  const [applying, setApplying] = useState(!!initialSubject || (requestPenName && accountId === viewerId));
  const [managing, setManaging] = useState(false);
  const [editingClaim, setEditingClaim] = useState(false);
  const value = page.state === 'ready' ? page.value : null;
  const {
    account = null,
    latest = { state: 'denied' } as const,
    publication = { state: 'unverified' } as const,
    reviewer = false,
    operations = [],
  } = value ?? {};
  const request = latest.state === 'ready' ? latest.value : null;
  const publicSubject = publication.state === 'verified' ? publication.subject : null;
  const publishedSubject =
    request?.relationship === 'self' && publicSubject?.id === request?.catalogueSubjectId ? publicSubject : null;
  const actions: Operation['action'][] = [];
  // These controls express native results, never a role name or an inferred public profile grant.
  if (request?.state === 'pending' && operations.includes('account.withdraw_verification')) actions.push('withdraw');
  if (publication.state === 'verified') {
    if (operations.includes('account.release_verification') && (viewerId === accountId || latest.state === 'ready'))
      actions.push('release');
    if (reviewer && operations.includes('account.revoke_verification')) actions.push('revoke');
  }
  const requestedLabel = value?.requestedLabel ?? publishedSubject?.label;
  const different = request?.relationship === 'self' && !!publicSubject && !publishedSubject;
  const publicKind = subjectKind(publicSubject?.type);
  const requestedKind = subjectKind(value?.requestedType) ?? subjectKind(publishedSubject?.type);
  const ambiguous =
    different && (!requestedLabel || (requestedLabel === publicSubject.label && requestedKind === publicKind));
  const currentId = ambiguous ? (
    <ResourceIdentifier value={publicSubject.id} peers={[request.catalogueSubjectId]} />
  ) : null;
  const detailedState = request?.state === 'approving' || request?.state === 'failed';
  const authorized = !!viewerId && actions.length > 0;
  const operation = useOperationAttempt(
    viewerId ? `verification:${viewerId}:account:${accountId}` : null,
    submit,
    refresh,
    canWrite,
    `${authorized}:${actions.join(',')}`,
  );
  if (page.state !== 'ready')
    return (
      <Frame title={m.agentclaim_title()}>
        <PageState state={page.state} retry={refresh} />
      </Frame>
    );
  const reviewClaims =
    reviewer && viewerId !== accountId && operations.includes('verification_request.list_agent_claims');
  const editing = viewerId && applying && value?.canRequest;
  const manageAvailable =
    viewerId &&
    (reviewClaims ||
      ((viewerId === accountId || latest.state === 'ready') && operations.includes('account.list_agent_claims')));
  const showClaims = !!manageAvailable && managing && !editing;
  const privateVisible = latest.state === 'ready' || reviewer;
  return (
    <VerificationDecisions operation={operation} authorized={authorized}>
      <Frame title={m.agentclaim_title()}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {account ? (
            <h2 className="text-xl">
              <bdi>{account.name}</bdi>{' '}
              {account.handle && <bdi className="text-sm font-normal text-muted-foreground">@{account.handle}</bdi>}
            </h2>
          ) : (
            <AccountReference account={null} />
          )}
          {!editing && (
            <Button
              className={verificationButtonClass}
              type="button"
              variant="outline"
              disabled={editingClaim}
              onClick={showClaims ? () => setManaging(false) : refresh}
            >
              {showClaims ? m.av_status_title() : m.av_refresh()}
            </Button>
          )}
        </div>
        {editing && viewerId ? (
          <ClaimApplication
            accountId={accountId}
            initialSubject={initialSubject}
            requestPenName={requestPenName && viewerId === accountId}
            viewerId={viewerId}
            selfVerified={!!publicSubject}
            onClose={() => {
              setApplying(false);
              refresh();
            }}
          />
        ) : showClaims && viewerId ? (
          <ClaimManagement
            onEditing={setEditingClaim}
            review={reviewClaims}
            key={'links:' + accountId + reviewClaims}
            accountId={accountId}
            viewerId={viewerId}
            operations={operations}
          />
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {viewerId && value?.canRequest && (
                <Button
                  className="ui-control"
                  variant="outline"
                  disabled={editingClaim}
                  onClick={() => setApplying(true)}
                >
                  {m.settings_verification_submit()}
                </Button>
              )}
              {manageAvailable && (
                <Button
                  className="ui-control"
                  variant="outline"
                  disabled={operation.busy || !!operation.attempt}
                  onClick={() => setManaging(true)}
                >
                  {m.agentclaim_links()}
                </Button>
              )}
            </div>
            {privateVisible && (operation.result || operation.attempt) && (
              <OperationFeedback
                operation={operation}
                disabled={!canWrite || !operation.command || !actions.includes(operation.command.action)}
              />
            )}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(21rem,100%),1fr))] items-start gap-6">
              <ContentSection>
                <ContentSectionHeader>
                  <ContentSectionTitle>
                    <h2>{m.av_public_identity()}</h2>
                  </ContentSectionTitle>
                </ContentSectionHeader>
                <ContentSectionBody className="space-y-3">
                  {publication.state === 'verified' ? (
                    <>
                      <div className="flex flex-wrap items-center gap-x-2">
                        <VerificationLink
                          className={linkClass}
                          href={
                            subjectHref({ id: publication.subject.id, label: publication.subject.label }, getLocale())
                              .href
                          }
                        >
                          <BadgeCheck aria-hidden="true" className="me-1.5 size-4 shrink-0" />
                          {m.av_verified({ subject: publication.subject.label })}
                        </VerificationLink>
                        {publicKind && <span className="text-sm text-muted-foreground">{publicKind}</span>}
                      </div>
                      {currentId}
                      {different ? (
                        <p role="status">{m.av_public_different()}</p>
                      ) : (
                        <p className="text-sm text-muted-foreground">{m.av_not_endorsement()}</p>
                      )}
                    </>
                  ) : (
                    <p role="status">
                      {publication.state === 'unverified' ? m.av_not_verified() : m.av_public_unavailable()}
                    </p>
                  )}
                  {request?.relationship === 'self' &&
                    request.state === 'approved' &&
                    publication.state === 'unverified' && <p role="status">{m.av_publication_pending()}</p>}
                  {account?.handle && publication.state !== 'unavailable' && (
                    <VerificationLink className={linkClass} href={accountHref(getLocale(), account.handle)}>
                      {m.rwprofileview_open()}
                    </VerificationLink>
                  )}
                </ContentSectionBody>
              </ContentSection>
              <ContentSection>
                <ContentSectionHeader>
                  <ContentSectionTitle className="flex flex-wrap items-center justify-between gap-2">
                    <h2>{m.av_application()}</h2>
                    {request && !detailedState && (
                      <Badge variant="secondary" className="h-auto max-w-full whitespace-normal text-sm">
                        {requestState(request)}
                      </Badge>
                    )}
                  </ContentSectionTitle>
                </ContentSectionHeader>
                <ContentSectionBody className="space-y-2">
                  {latest.state !== 'ready' ? (
                    <PageState state={latest.state} />
                  ) : request ? (
                    <>
                      {detailedState && <p role="status">{requestState(request)}</p>}
                      <div className="flex flex-wrap items-center gap-x-2">
                        <VerificationLink
                          className={linkClass}
                          href={
                            subjectHref(
                              { id: request.catalogueSubjectId, label: requestedLabel ?? request.catalogueSubjectId },
                              getLocale(),
                            ).href
                          }
                        >
                          {requestedLabel ?? m.av_requested_subject()}
                        </VerificationLink>
                        {requestedKind && <span className="text-sm text-muted-foreground">{requestedKind}</span>}
                        {(!requestedLabel || ambiguous) && (
                          <ResourceIdentifier
                            value={request.catalogueSubjectId}
                            peers={ambiguous ? [publicSubject.id] : undefined}
                          />
                        )}
                      </div>
                      <p className="text-sm">{claimDescription(request)}</p>
                      <RequestDetails request={request} />
                      <ApplicationEvidence request={request} />
                    </>
                  ) : (
                    <p>{m.av_no_application()}</p>
                  )}
                  {latest.state === 'ready' && viewerId === accountId && (
                    <VerificationLink className={linkClass} href={`/${getLocale()}/settings`} hash="verification">
                      {m.av_applicant_settings()}
                    </VerificationLink>
                  )}
                </ContentSectionBody>
              </ContentSection>
            </div>
            {actions.length > 0 && (
              <ContentSection>
                <ContentSectionBody>
                  <OperationForm
                    key={`${accountId}:${request?.id}:${publicSubject?.id}:${actions.join(',')}`}
                    draft={operation.command}
                    reconciled={operation.result?.state === 'accepted'}
                    actions={actions}
                    targetId={accountId}
                    publicIdentity={
                      publication.state === 'verified' && (
                        <div>
                          <p>
                            {m.av_public_identity()} · <bdi>{publication.subject.label}</bdi>
                            {publicKind && ` · ${publicKind}`}
                          </p>
                          {currentId}
                        </div>
                      )
                    }
                    disabled={
                      !canWrite || operation.busy || !!operation.attempt || operation.result?.state === 'accepted'
                    }
                    onSubmit={(input) =>
                      void operation.run(
                        input.action === 'withdraw' && request ? { ...input, requestId: request.id } : input,
                      )
                    }
                  />
                </ContentSectionBody>
              </ContentSection>
            )}
            {reviewer && (
              <VerificationLink className={linkClass} href={reviewHref()}>
                {m.av_review_title()}
              </VerificationLink>
            )}
          </>
        )}
      </Frame>
    </VerificationDecisions>
  );
}
