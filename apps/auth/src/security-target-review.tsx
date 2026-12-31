import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { AuthButton as Button } from './button';
import { Badge } from '@rezics/ui/shadcn/badge';
import { identifierPreview, identityPeers } from '@rezics/ui/short-identifier';
import { AuthIdentifier } from './auth-identifier';
import { m } from './paraglide/messages.js';
import {
  DEVICE_AUTHORIZATION_CLIENT_ID,
  PERSONAL_AGENT_CLIENT_ID,
  personalAgentLifetimeSeconds,
} from '@rezics/auth-contract';
import { agentLifetimeLabel } from './agent-lifetime';
import { formatSecurityDate, securityDevice, type SecuritySession, type SecurityPasskey } from './security';
import type { SecurityTarget } from './security-reconciliation';

// The action names have less room than the list. Compare the label both expose,
// including a saved name that happens to match the localized unnamed fallback.
export function describePasskeys(rows: SecurityPasskey[]) {
  const name = (row: SecurityPasskey) => row.name.trim() || m.auth_security_passkey_unnamed();
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [name(row)],
  );
  return rows.map((row) => {
    const displayName = name(row);
    const namesakes = peers.get(row.id);
    const reference = namesakes && identifierPreview(row.id, namesakes);
    const subject = reference ? `${displayName} · ${reference.text}` : displayName;
    return { ...row, displayName, reference, subject };
  });
}

// The permissions and sign-out controls name the host alone. Keep the same
// reference there and in confirmation, including when dates and names match.
export function describeSessions(rows: SecuritySession[]) {
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [sessionIdentity(row).device],
  );
  return rows.map((row) => {
    const { device } = sessionIdentity(row);
    const namesakes = peers.get(row.id);
    const reference =
      row.device && (namesakes || row.client_id === PERSONAL_AGENT_CLIENT_ID)
        ? identifierPreview(row.id, namesakes ?? [])
        : undefined;
    return { ...row, reference, subject: reference ? `${device} · ${reference.text}` : device };
  });
}

type SessionRow = ReturnType<typeof describeSessions>[number];
type PasskeyRow = ReturnType<typeof describePasskeys>[number];
export type TargetRow = { kind: 'session'; row: SessionRow } | { kind: 'passkey'; row: PasskeyRow };
export function securityTargetRow(
  target: SecurityTarget,
  sessions: SessionRow[],
  passkeys: PasskeyRow[],
): TargetRow | null {
  if (target.kind === 'session') {
    const row = sessions.find((row) => row.id === target.id);
    return row ? { kind: 'session', row } : null;
  }
  const row = passkeys.find((row) => row.id === target.id);
  return row ? { kind: 'passkey', row } : null;
}
export function targetAdvice(selected: TargetRow | null) {
  return selected?.kind === 'session' ? selected.row.revoke : selected?.row.remove;
}

function sessionIdentity(row: SecuritySession) {
  const parsedDevice = securityDevice(row.user_agent);
  const clientName =
    row.client_display_name?.trim() ||
    (row.client_id === 'login'
      ? m.auth_security_rezics_account()
      : row.client_id === 'rezics-website'
        ? m.auth_security_rezics()
        : row.client_id);
  const device =
    row.device?.name ?? (parsedDevice ? m.auth_security_device(parsedDevice) : m.auth_security_unknown_device());
  const rawClientId = !row.client_display_name?.trim() && !['login', 'rezics-website'].includes(row.client_id);
  return { device, clientName, rawClientId, knownDevice: !!(row.device?.name || parsedDevice) };
}

export function PasskeySummary({ row, locale, historical }: { row: PasskeyRow; locale: string; historical?: boolean }) {
  return (
    <div className="grid min-w-0 gap-1 wrap-anywhere">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <h3 className="text-base font-semibold">
          <bdi>{row.displayName}</bdi>
        </h3>
        {row.reference && <AuthIdentifier value={row.id} preview={row.reference} label={row.displayName} />}
      </div>
      {historical && <span className="text-sm">{m.auth_security_target_historical()}</span>}
      <p className="text-sm text-muted-foreground">
        {m.auth_security_created_at()}{' '}
        <time dateTime={row.created_at}>{formatSecurityDate(row.created_at, locale)}</time>
        {' · '}
        {row.last_used_at ? (
          <>
            {m.auth_security_passkey_last_used()}{' '}
            <time dateTime={row.last_used_at}>{formatSecurityDate(row.last_used_at, locale)}</time>
          </>
        ) : (
          m.auth_security_passkey_never_used()
        )}
      </p>
    </div>
  );
}

function TargetDescription({ selected, locale }: { selected: TargetRow; locale: string }) {
  if (selected.kind === 'passkey') {
    return <PasskeySummary row={selected.row} locale={locale} />;
  }
  return <SessionSummary session={selected.row} locale={locale} />;
}

export function SessionSummary({
  session,
  locale,
  historical,
  id,
}: {
  session: SessionRow;
  locale: string;
  historical?: boolean;
  id?: string;
}) {
  const { device, clientName, rawClientId, knownDevice } = sessionIdentity(session);
  const client = <bdi className={rawClientId ? 'font-mono text-xs' : undefined}>{clientName}</bdi>;
  const equipment = <bdi>{device}</bdi>;
  const lifetime = session.device?.lifetime;
  return (
    <div id={id} className="grid min-w-0 gap-1 text-sm wrap-anywhere">
      <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
        {knownDevice ? equipment : client}
        {session.reference && <AuthIdentifier value={session.id} preview={session.reference} label={device} />}
        {session.current && <Badge variant="secondary">{m.auth_security_this_device()}</Badge>}
      </h3>
      {historical && <span>{m.auth_security_target_historical()}</span>}
      <span>
        {knownDevice ? client : equipment}
        {lifetime && <> · {agentLifetimeLabel(lifetime)}</>}
      </span>
      <span className="flex flex-wrap gap-x-4 text-muted-foreground">
        <span>
          {m.auth_security_created_at()}{' '}
          <time dateTime={session.created_at}>{formatSecurityDate(session.created_at, locale)}</time>
        </span>
        <span>
          {m.auth_security_expires_at()}{' '}
          <time dateTime={session.expires_at}>{formatSecurityDate(session.expires_at, locale)}</time>
        </span>
        {lifetime === 'extended' ? (
          <span>
            {m.auth_agent_extended_limit({
              date: formatSecurityDate(
                new Date(Date.parse(session.created_at) + personalAgentLifetimeSeconds(lifetime) * 1000).toISOString(),
                locale,
              ),
            })}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** Nonmodal review: surrounding writes share the page's synchronous boundary. */
export function SecurityTargetReview({
  selected,
  locale,
  retry,
  confirm,
  cancel,
}: {
  selected: TargetRow;
  locale: string;
  retry: boolean;
  confirm: () => void;
  cancel: () => void;
}) {
  const isSession = selected.kind === 'session';
  return (
    <SecurityActionReview
      title={isSession ? m.auth_security_review_session() : m.auth_security_review_passkey()}
      subject={selected.row.reference ? selected.row.subject : undefined}
      confirmLabel={isSession ? m.auth_security_confirm_session() : m.auth_security_confirm_passkey()}
      consequence={
        <>
          <p>
            {!isSession
              ? m.auth_security_passkey_remove_confirmation()
              : selected.row.client_id === PERSONAL_AGENT_CLIENT_ID
                ? m.auth_agent_end()
                : selected.row.client_id === DEVICE_AUTHORIZATION_CLIENT_ID
                  ? m.auth_security_launcher_session_consequence()
                  : selected.row.current
                    ? m.auth_security_current_consequence()
                    : m.auth_security_session_consequence()}
          </p>
          {!isSession ? <p>{m.auth_security_passkey_removal_rule()}</p> : null}
          {retry ? <p>{m.auth_security_retry_explanation()}</p> : null}
        </>
      }
      confirm={confirm}
      cancel={cancel}
    >
      <TargetDescription selected={selected} locale={locale} />
    </SecurityActionReview>
  );
}

export function SecurityActionReview({
  title,
  subject,
  confirmLabel,
  consequence,
  children,
  confirm,
  cancel,
}: {
  title: string;
  subject?: string | undefined;
  confirmLabel: string;
  consequence: ReactNode;
  children?: ReactNode;
  confirm: () => void;
  cancel: () => void;
}) {
  const review = useRef<HTMLElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    cancelButton.current?.focus();
    // Collapsing a long list can leave Cancel visible with the target above the viewport.
    review.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  return (
    <section
      ref={review}
      role="dialog"
      aria-labelledby="security-target-review-title"
      aria-describedby="security-target-consequence"
      className="auth-login-form rounded-lg bg-muted/40 p-4"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
    >
      <h2 id="security-target-review-title">
        {title}
        {subject && <span className="sr-only"> · {subject}</span>}
      </h2>
      {children}
      <div id="security-target-consequence">{consequence}</div>
      <div className="flex flex-wrap gap-2">
        <Button ref={cancelButton} type="button" variant="outline" onClick={cancel}>
          {m.auth_inventory_cancel()}
        </Button>
        <Button type="button" onClick={confirm} aria-label={subject ? `${confirmLabel} · ${subject}` : undefined}>
          {confirmLabel}
        </Button>
      </div>
    </section>
  );
}

export type TargetRecoveryPhase = 'accepted' | 'unknown' | 'present' | 'truncated' | 'unavailable';
export function SecurityTargetRecovery({
  target,
  phase,
  reading,
  selected,
  locale,
  retryAllowed,
  statusRef,
  check,
  review,
}: {
  target: SecurityTarget;
  phase: TargetRecoveryPhase;
  reading: boolean;
  selected: TargetRow | null;
  locale: string;
  retryAllowed: boolean;
  statusRef: RefObject<HTMLDivElement | null>;
  check: () => void;
  review: () => void;
}) {
  const session = target.kind === 'session';
  const message = reading
    ? m.auth_security_target_checking()
    : phase === 'accepted'
      ? m.auth_security_action_accepted()
      : phase === 'present'
        ? session
          ? m.auth_security_session_present()
          : m.auth_security_passkey_present()
        : phase === 'truncated'
          ? m.auth_security_target_incomplete()
          : phase === 'unavailable'
            ? m.auth_security_readback_unavailable()
            : session
              ? m.auth_security_session_unknown()
              : m.auth_security_passkey_unknown();
  return (
    <section className="auth-login-form rounded-lg bg-muted/40 p-4" aria-busy={reading}>
      <h2>{session ? m.auth_security_review_session() : m.auth_security_review_passkey()}</h2>
      <div ref={statusRef} tabIndex={-1} role="status">
        {message}
      </div>
      {phase === 'present' && !reading && selected ? <TargetDescription selected={selected} locale={locale} /> : null}
      <Button type="button" variant="outline" onClick={check} disabled={reading} aria-busy={reading}>
        {m.auth_security_check_current()}
      </Button>
      {phase === 'present' && !reading ? (
        <>
          {retryAllowed ? (
            <Button type="button" variant="outline" onClick={review}>
              {m.auth_security_retry_action()}
            </Button>
          ) : (
            <p>
              {targetAdvice(selected) === 'last-credential'
                ? m.auth_security_passkey_last_credential()
                : m.auth_inventory_unavailable()}
            </p>
          )}
        </>
      ) : null}
    </section>
  );
}
