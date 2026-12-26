import type { ReactNode } from 'react';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import type { TransferAttempt } from './operator-transfer';
import type { TransferRecoveryKind } from './operator-transfer-recovery';

const descriptions: Record<Exclude<TransferRecoveryKind, 'none'>, () => string> = {
  'saved-step': () => m.auth_transfer_recovery_saved(),
  'source-unknown': () => m.auth_transfer_recovery_source_unknown(),
  'source-acknowledged': () => m.auth_transfer_recovery_acknowledged(),
  'source-acknowledged-conflict': () => m.auth_transfer_recovery_readback_changed(),
  'destination-accepted': () => m.auth_transfer_recovery_destination(),
  unreadable: () => m.auth_transfer_recovery_unreadable(),
};

function conflictAdvice(kind: TransferRecoveryKind, side: TransferAttempt['side']) {
  switch (kind) {
    case 'saved-step':
      return side === 'source'
        ? m.auth_transfer_recovery_source_conflict()
        : m.auth_transfer_recovery_destination_conflict();
    case 'destination-accepted':
      return m.auth_transfer_recovery_accepted_conflict();
    case 'source-unknown':
      return m.auth_transfer_conflict();
  }
}

export function OperatorTransferRecoveryView({
  kind,
  conflict,
  pending,
  authorityRetired,
  readUnavailable,
  observed,
  canReview,
  onReview,
  children,
}: {
  kind: TransferRecoveryKind;
  conflict: TransferAttempt['side'] | undefined;
  pending: boolean;
  authorityRetired: boolean;
  readUnavailable: boolean;
  observed: boolean;
  canReview: boolean;
  onReview: () => void;
  children?: ReactNode;
}) {
  if (kind === 'none') return null;
  const advice = conflict && conflictAdvice(kind, conflict);
  return (
    <section
      aria-labelledby="transfer-recovery-heading"
      className="space-y-2 rounded-xl bg-muted/60 p-4 text-sm leading-relaxed"
      role="status"
    >
      <h2 id="transfer-recovery-heading">{m.auth_transfer_recovery_heading()}</h2>
      {kind !== 'saved-step' || !advice ? (
        <p role={kind === 'source-unknown' ? 'alert' : undefined}>{descriptions[kind]()}</p>
      ) : null}
      {advice ? <p role="alert">{advice}</p> : null}
      {children}
      {authorityRetired ? <p>{m.auth_transfer_recovery_authority()}</p> : null}
      {pending ? <p role="status">{m.auth_transfer_recovery_pending()}</p> : null}
      {readUnavailable ? <p role="alert">{m.auth_transfer_recovery_unavailable()}</p> : null}
      {observed ? <p>{m.auth_transfer_recovery_observed()}</p> : null}
      <div className="flex flex-wrap items-center gap-x-4">
        {canReview ? (
          <Button
            variant={readUnavailable || (!observed && !children) ? 'default' : 'outline'}
            disabled={pending}
            aria-busy={pending}
            onClick={onReview}
          >
            {readUnavailable ? m.auth_transfer_recovery_retry() : m.auth_transfer_recovery_review()}
          </Button>
        ) : null}
        <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="/security">
          {m.auth_transfer_recovery_return()}
        </a>
      </div>
    </section>
  );
}
