import { identifierPreview } from '@rezics/ui/short-identifier';
import { EmptyState } from '@rezics/ui/empty-state';
import { Item, ItemContent, ItemGroup } from '@rezics/ui/shadcn/item';
import { ArrowLeft, BookOpen, LockKeyhole, Mail, Share2, UserRound } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { AuthActions, authFocusClass, AuthNotice, AuthTask } from './auth-task-view';
import { AuthButton, authLinkClass } from './button';
import { AuthPage } from './frame';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import { sharingMessages } from './sharing-messages';
import { AppMark } from './connected-app-row';
import { ClientIdentifier, PermissionAccount, type PermissionActor } from './permission-identity';
import type { SharingGrant, SharingTransport } from './sharing-request';
import type { ConsentReviewOperation } from './security-inventory';
import { useSharing } from './sharing-session';
import './sharing-view.css';

const login = '/login?return_to=%2Fsharing';
const claimIcons = { profile: UserRound, email: Mail, reading_status: BookOpen };

function sharingExpiryFormat(locale: string) {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'shortOffset',
  });
}

export function Sharing({ transport }: { transport?: SharingTransport }) {
  const locale = useInterfaceLocale();
  const t = sharingMessages(locale);
  const session = useSharing(transport);
  const { view, heading, review, reload, previous, next } = session;
  const time = sharingExpiryFormat(locale);
  const restricted = view.kind === 'signedOut' || view.kind === 'denied';
  return (
    <AuthPage heading={t.heading} headingRef={heading} headingTabIndex={-1}>
      <AuthTask
        onKeyDown={(event) => {
          if (review && !event.defaultPrevented && event.key === 'Escape') {
            event.preventDefault();
            session.cancel();
          }
        }}
        className="auth-sharing [&_h2]:text-lg [&_h2]:font-semibold"
      >
        <nav className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <a href="/" className={authFocusClass + ' inline-flex items-center gap-2 font-medium hover:underline'}>
            <ArrowLeft size={16} aria-hidden="true" />
            {m.auth_security_rezics_account()}
          </a>
          {!restricted ? (
            <AuthButton variant="outline" size="sm" disabled={!!review || view.kind === 'loading'} onClick={reload}>
              {view.kind === 'ready' && view.position.at(-1)
                ? m.auth_connected_first_page()
                : m.auth_inventory_reload()}
            </AuthButton>
          ) : null}
        </nav>
        {session.uncertain && view.kind !== 'unconfirmed' && view.kind !== 'loading' ? (
          <AuthNotice role="status" className="gap-2">
            <p>{t.earlier}</p>
            <AuthButton size="sm" variant="outline" className="justify-self-start" onClick={session.dismiss}>
              {m.auth_security_target_return_dismiss()}
            </AuthButton>
          </AuthNotice>
        ) : null}
        {restricted ? (
          <EmptyState
            title={view.kind === 'signedOut' ? m.auth_account_operation_sign_in_required() : m.auth_inventory_denied()}
            role="alert"
            icon={<LockKeyhole />}
            actions={
              view.kind === 'signedOut' ? (
                <a className={authLinkClass('default')} href={login}>
                  {m.auth_home_sign_in()}
                </a>
              ) : (
                <a className={authLinkClass('default')} href={login + '&prompt=select_account'}>
                  {m.auth_login_switch_account()}
                </a>
              )
            }
          />
        ) : (
          <>
            <div className="grid gap-1 text-sm">
              <p className="text-muted-foreground">{t.about}</p>{' '}
              <a
                href="/security#connections"
                className={
                  authFocusClass + ' inline-flex min-h-11 items-center w-fit underline sm:min-h-8 underline-offset-4'
                }
              >
                {t.disconnect}
              </a>
            </div>
            {!review ? <SharingOutcome view={view} message={t.updated} /> : null}
            {view.kind === 'loading' ? (
              <p role="status">{m.auth_inventory_loading()}</p>
            ) : view.kind === 'ready' ? (
              <>
                <PermissionAccount account={{ accountId: view.account_id, email: null }} />
                {view.grants.length ? (
                  <ItemGroup aria-label={t.heading}>
                    {view.grants.map((grant) => (
                      <Grant key={grant.client_id} grant={grant} time={time} session={session} t={t} />
                    ))}
                  </ItemGroup>
                ) : (
                  <EmptyState title={view.position.at(-1) ? t.emptyPage : t.empty} role="status" icon={<Share2 />} />
                )}
                {previous || next ? (
                  <AuthActions>
                    {previous ? (
                      <AuthButton variant="outline" disabled={!!review} onClick={previous}>
                        {m.auth_inventory_previous()}
                      </AuthButton>
                    ) : null}
                    {next ? (
                      <AuthButton variant="outline" disabled={!!review} onClick={next}>
                        {m.auth_inventory_next()}
                      </AuthButton>
                    ) : null}
                  </AuthActions>
                ) : null}
              </>
            ) : (
              <EmptyState role="alert" tone="attention" title={t[view.kind]} icon={<Share2 />} />
            )}
            {!review ? <AuthNotice>{t.limits}</AuthNotice> : null}
          </>
        )}
      </AuthTask>
    </AuthPage>
  );
}

export function SelectedAppSharing({
  account,
  clientId,
  identity,
  onBack,
  onSessionEnded,
  operation,
}: {
  operation: ConsentReviewOperation | null;
  account: PermissionActor;
  clientId: string;
  identity: ReactNode;
  onBack: () => void;
  onSessionEnded: (() => void) | undefined;
}) {
  const locale = useInterfaceLocale();
  const t = sharingMessages(locale);
  const session = useSharing(undefined, { account_id: account.accountId, client_id: clientId }, operation);
  const { view, heading, review, reload, cancel } = session;
  const grant = view.kind === 'ready' ? view.grants[0] : null;
  const time = sharingExpiryFormat(locale);
  useLayoutEffect(() => {
    if (view.kind === 'signedOut') onSessionEnded?.();
  }, [view.kind, onSessionEnded]);
  useLayoutEffect(() => {
    if (view.kind !== 'loading') return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('#connections')?.scrollIntoView?.({ block: 'start' });
  }, [heading, view.kind]);
  return (
    <div
      className="grid min-w-0 gap-3 wrap-anywhere"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        if (review) cancel();
        else if (view.kind !== 'loading') onBack();
      }}
    >
      <button
        type="button"
        className={authFocusClass + ' inline-flex w-fit items-center gap-2 min-h-11 text-sm font-medium'}
        disabled={view.kind === 'loading' || !!review}
        onClick={onBack}
      >
        <ArrowLeft aria-hidden="true" size={16} />
        {m.auth_security_connections()}
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={heading} tabIndex={-1} className="font-semibold">
          {t.heading}
        </h3>
        {!review && view.kind !== 'loading' ? (
          <AuthButton variant="outline" size="sm" onClick={reload}>
            {m.auth_connected_refresh_sharing()}
          </AuthButton>
        ) : null}
      </div>
      {!grant ? identity : null}
      {session.uncertain && !review && view.kind === 'ready' ? (
        <AuthNotice role="status">{t.earlier}</AuthNotice>
      ) : null}
      {!review ? <SharingOutcome view={view} message={t.updated} selected /> : null}
      {view.kind === 'loading' ? (
        <p role="status">{m.auth_inventory_loading()}</p>
      ) : view.kind === 'ready' ? (
        <>
          {grant ? (
            <ItemGroup className="auth-inventory-rows" aria-label={t.heading}>
              <Grant account={account} grant={grant} time={time} session={session} t={t} />
            </ItemGroup>
          ) : (
            <p role="status">{t.empty}</p>
          )}
          {!review && grant ? <p className="text-sm text-muted-foreground">{t.limits}</p> : null}
        </>
      ) : (
        <p role="alert">
          {view.kind === 'signedOut'
            ? m.auth_account_operation_sign_in_required()
            : view.kind === 'denied'
              ? m.auth_inventory_denied()
              : t[view.kind]}
        </p>
      )}
    </div>
  );
}

function SharingOutcome({
  view,
  message,
  selected = false,
}: {
  view: ReturnType<typeof useSharing>['view'];
  message: string;
  selected?: boolean;
}) {
  if (view.kind === 'unavailable' && view.acknowledged) return <AuthNotice role="status">{message}</AuthNotice>;
  if (view.kind !== 'ready' || !view.updated) return null;
  const { client_id, name } = view.updated;
  return (
    <AuthNotice role="status" className="gap-1">
      <p className="font-medium">{message}</p>
      {!selected ? (
        <div className="flex items-center gap-3">
          <AppMark id={client_id} />
          <div className="grid min-w-0">
            <bdi>{name}</bdi>
            <ClientIdentifier id={client_id} peers={view.grants.map((row) => row.client_id)} />
          </div>
        </div>
      ) : null}
    </AuthNotice>
  );
}

function Grant({
  account,
  grant,
  session,
  time,
  t,
}: {
  account?: PermissionActor;
  grant: SharingGrant;
  session: ReturnType<typeof useSharing>;
  time: Intl.DateTimeFormat;
  t: ReturnType<typeof sharingMessages>;
}) {
  const { select, review, confirm, cancel } = session;
  const stopLabels = { profile: t.stopProfile, email: t.stopEmail, reading_status: t.stopReading };
  const selected = review?.client_id === grant.client_id;
  const trigger = useRef<HTMLElement | null>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const title = 'sharing-' + grant.client_id;
  const reference = identifierPreview(
    grant.client_id,
    session.view.kind === 'ready' ? session.view.grants.map((row) => row.client_id) : [],
  );
  const subject = `${grant.name} · ${reference.text}`;
  const Title = account ? 'h4' : 'h2';
  const Subtitle = account ? 'h5' : 'h3';
  useLayoutEffect(() => {
    if (selected) {
      summary.current?.focus();
      summary.current?.scrollIntoView?.({ block: 'start' });
    } else if (trigger.current) {
      trigger.current.focus();
      trigger.current = null;
    }
  }, [selected]);
  return (
    <Item className="border-border p-4 sm:p-5" role="listitem" aria-labelledby={title}>
      <ItemContent className="min-w-0 gap-3">
        <div className="grid gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2">
            <Title
              id={title}
              aria-label={subject}
              ref={summary}
              tabIndex={-1}
              className={authFocusClass + ' flex items-center gap-3 scroll-mt-8 font-semibold text-lg'}
            >
              <AppMark id={grant.client_id} />
              <bdi dir="auto">{grant.name}</bdi>
            </Title>
            <ClientIdentifier id={grant.client_id} preview={reference} />
          </div>
          <p className="text-sm">
            {t.until} <time dateTime={grant.expires_at}>{time.format(new Date(grant.expires_at))}</time>
          </p>
        </div>
        <div hidden={selected}>
          <ul className="divide-y border-y">
            {grant.claims.map((claim) => {
              const Icon = claimIcons[claim];
              return (
                <li key={claim} className="grid items-center gap-2 py-3 sm:flex sm:justify-between sm:gap-4">
                  <span className="flex items-center gap-2 text-sm">
                    <Icon aria-hidden="true" size={16} className="shrink-0" />
                    {t[claim]}
                  </span>
                  {grant.claims.length > 1 ? (
                    <AuthButton
                      variant="outline"
                      size="sm"
                      aria-label={`${stopLabels[claim]} · ${subject}`}
                      disabled={!!review}
                      onClick={(event) => {
                        trigger.current = event.currentTarget;
                        select(grant, claim);
                      }}
                    >
                      {stopLabels[claim]}
                    </AuthButton>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <AuthButton
            variant="outline"
            aria-label={`${t.stopAll} · ${subject}`}
            className="mt-3 w-full sm:ms-auto sm:flex sm:w-fit"
            disabled={!!review}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              select(grant);
            }}
          >
            {t.stopAll}
          </AuthButton>
        </div>
        {selected && review ? (
          <AuthNotice className="gap-3">
            <div id={title + '-change'}>
              <Subtitle className="font-semibold">{m.auth_inventory_removed()}</Subtitle>
              {grant.claims
                .filter((claim) => !review.retain.includes(claim))
                .map((claim) => (
                  <p key={claim}>{t[claim]}</p>
                ))}
            </div>
            {review.retain.length ? (
              <div>
                <Subtitle className="font-medium">{m.auth_inventory_retained()}</Subtitle>
                {review.retain.map((claim) => (
                  <p key={claim}>{t[claim]}</p>
                ))}
              </div>
            ) : null}
            <PermissionAccount account={account ?? { accountId: review.account_id, email: null }} />
            <p>{t.limits}</p>
            <AuthActions>
              <AuthButton
                onClick={confirm}
                aria-label={`${t.confirm} · ${subject}`}
                aria-describedby={title + '-change'}
              >
                {t.confirm}
              </AuthButton>
              <AuthButton variant="outline" onClick={cancel}>
                {m.auth_inventory_cancel()}
              </AuthButton>
            </AuthActions>
          </AuthNotice>
        ) : null}
      </ItemContent>
    </Item>
  );
}
