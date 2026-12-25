import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { useCreatorIntent } from './creator-current-origin';
import type { CreatorOfferGuard } from './creator-offers';
import type { CreatorStatement } from './creator-statements';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResourceIdentifier } from '../resource-identifier';
import { StatementPayment } from './creator-statements-page';
import { attestCreatorPayment } from './creator-payment-attestation';
import {
  CreatorPaymentAttempt,
  confirmsPayment,
  validPaymentReference,
  type PaymentAttestationInput,
  type PaymentAttestationResult,
} from './creator-payment-attestation-state';
import { hasUnsentPaymentReference, PaymentReferenceDraftNavigation } from './payment-reference-draft-navigation';

function terminalPaymentResult(result: PaymentAttestationResult | null) {
  return result?.kind === 'saved' || result?.kind === 'conflict';
}

/** The shared form projection lets stories exercise the real attempt state without a fake server. */
export function CreatorPaymentAttestationFormView({
  statement,
  locale,
  attempt,
  reference,
  onReferenceChange,
  admitted,
  isCurrent,
  draftIsCurrent = isCurrent,
  onSubmit,
  onRefresh,
  refreshing,
  refreshFailed,
}: {
  statement: CreatorStatement;
  locale: string;
  attempt: CreatorPaymentAttempt;
  reference: string;
  onReferenceChange(value: string): void;
  admitted: boolean;
  isCurrent(): boolean;
  draftIsCurrent?(): boolean;
  onSubmit(): void | Promise<void>;
  onRefresh(): void | Promise<void>;
  refreshing: boolean;
  refreshFailed: boolean;
}) {
  useSyncExternalStore(attempt.subscribe, attempt.snapshot, attempt.snapshot);
  const fieldId = useId();
  const referenceField = useRef<HTMLInputElement>(null);
  const result = attempt.result;
  const previous = useRef(result);
  useEffect(() => {
    if (result?.kind === 'saved' && previous.current?.kind !== 'saved' && result.statement.id === statement.id)
      document.getElementById('statement-payment')?.focus();
    previous.current = result;
  }, [result, statement.id]);
  const locked = !!attempt.request && !attempt.correctionEditing;
  const canRetry = attempt.canRetry;
  const request = attempt.request;
  const requestDetails = request && (
    <NativeDisclosure label={m.payment_attestation_request()}>
      <dl className="space-y-2 text-sm">
        <div>
          <dt>{m.payment_attestation_statement()}</dt>
          <dd>
            <ResourceIdentifier value={request.statementId} />
          </dd>
        </div>
        <div>
          <dt>{m.payment_attestation_request()}</dt>
          <dd>
            <ResourceIdentifier value={request.idempotencyKey} />
          </dd>
        </div>
      </dl>
    </NativeDisclosure>
  );
  const refreshControl = (
    <>
      {result && !attempt.busy && (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={!isCurrent() || refreshing}
          onClick={() => void onRefresh()}
        >
          {m.statements_refresh()}
        </Button>
      )}
      {refreshFailed && <p role="alert">{m.payment_attestation_refresh_failed()}</p>}
    </>
  );
  if (attempt.statementId !== statement.id || attempt.subject !== statement.creatorAccountId)
    return <StatementPayment statement={statement} locale={locale} />;
  if (result?.kind === 'saved') {
    const receipt = result.statement;
    if (receipt.id !== statement.id) return <StatementPayment statement={statement} locale={locale} />;
    const confirmed = confirmsPayment(statement, receipt);
    return (
      <div className="space-y-4">
        <StatementPayment statement={confirmed ? statement : receipt} locale={locale} saved={!confirmed} />
        {refreshing && <p role="status">{m.statements_preparing()}</p>}
        {refreshControl}
        {requestDetails}
        <PaymentReferenceDraftNavigation active={false} isCurrent={isCurrent} focus={() => null} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <StatementPayment
        statement={statement}
        locale={locale}
        unresolved={result?.kind === 'uncertain' || result?.kind === 'conflict'}
      />
      {(statement.state === 'open' || attempt.request) && (
        <form
          className="space-y-4 border-t border-border pt-4"
          aria-labelledby={`${fieldId}-heading`}
          onSubmit={(event) => {
            event.preventDefault();
            void onSubmit();
          }}
        >
          <p role="status" className="text-sm whitespace-pre-wrap" aria-live="polite">
            {attempt.busy
              ? m.payment_attestation_submitting()
              : result?.kind === 'uncertain'
                ? m.payment_attestation_uncertain()
                : result?.kind === 'conflict'
                  ? m.payment_attestation_conflict()
                  : result?.kind === 'denied'
                    ? m.creator_denied()
                    : result?.kind === 'rejected'
                      ? attempt.correctionAvailable
                        ? m.payment_attestation_correction_available()
                        : m.payment_attestation_correction_rejected()
                      : ''}
          </p>
          <h3 id={`${fieldId}-heading`} className="font-semibold">
            {m.payment_attestation_heading()}
          </h3>
          <p hidden={locked} className="max-w-prose text-sm text-muted-foreground" id={`${fieldId}-help`}>
            {m.payment_attestation_help()}
          </p>
          <Field>
            <FieldLabel htmlFor={fieldId}>{m.statements_paid_reference()}</FieldLabel>
            <Input
              ref={referenceField}
              id={fieldId}
              name="paidReference"
              value={reference}
              required
              maxLength={256}
              autoComplete="off"
              disabled={locked || !admitted}
              aria-describedby={`${fieldId}-help ${fieldId}-validation`}
              aria-invalid={!!reference && !validPaymentReference(reference)}
              onChange={(event) => onReferenceChange(event.target.value)}
            />
            <p hidden={locked} id={`${fieldId}-validation`} className="text-sm text-muted-foreground">
              {m.payment_attestation_validation()}
            </p>
          </Field>
          {requestDetails}
          {attempt.correctionAvailable && !attempt.correctionEditing && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={!admitted || attempt.busy}
              onClick={() => {
                if (!isCurrent() || !attempt.beginCorrection()) return;
                onReferenceChange(attempt.correctionDraft);
                referenceField.current?.focus();
              }}
            >
              {m.payment_attestation_correction_edit()}
            </Button>
          )}
          {attempt.correctionEditing ? (
            <Button
              className="ui-control"
              type="submit"
              disabled={!admitted || attempt.busy || !attempt.canSubmitCorrection(reference)}
            >
              {m.payment_attestation_correction_submit()}
            </Button>
          ) : (
            (!locked || canRetry) && (
              <Button
                className="ui-control"
                type="submit"
                disabled={!admitted || attempt.busy || (!locked && !validPaymentReference(reference))}
              >
                {locked ? m.payment_attestation_retry() : m.payment_attestation_submit()}
              </Button>
            )
          )}
          {refreshControl}
        </form>
      )}
      {(statement.state === 'open' || attempt.request) && (
        <PaymentReferenceDraftNavigation
          active={
            attempt.correctionEditing
              ? reference !== attempt.request?.paidReference && hasUnsentPaymentReference(reference, false)
              : hasUnsentPaymentReference(reference, !!attempt.request)
          }
          isCurrent={isCurrent}
          focus={() => referenceField.current}
          draftIsCurrent={draftIsCurrent}
        />
      )}
    </div>
  );
}

/** This region shares the statement reader's current origin; it starts no parallel reader. */
export function CreatorPaymentAttestation({
  statement,
  subject,
  locale,
  guard,
  refresh,
}: {
  statement: CreatorStatement;
  subject: string;
  locale: string;
  guard: CreatorOfferGuard;
  refresh(): Promise<boolean>;
}) {
  const memory = useCreatorIntent<CreatorPaymentAttempt>(guard, 'payment-attestation');
  const sender = useCreatorIntent<(data: PaymentAttestationInput) => Promise<PaymentAttestationResult>>(
    guard,
    'payment-attestation-sender',
  );
  const [attempt] = useState(() => memory.value ?? new CreatorPaymentAttempt(statement.id, subject));
  memory.value = attempt;
  const [reference, setReference] = useState(attempt.request?.paidReference ?? '');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const current = () => active.current && guard.isCurrent();
  const admitted = guard.isCurrent() && !!guard.csrfToken();

  async function refreshEvidence() {
    if (!current() || refreshing) return;
    setRefreshing(true);
    let accepted = false;
    try {
      accepted = await refresh();
    } catch {
      /* Keep the confirmed command result. */
    }
    if (!current()) return;
    setRefreshFailed(!accepted);
    setRefreshing(false);
  }

  async function submit() {
    if (terminalPaymentResult(attempt.result)) return;
    const csrfToken = guard.csrfToken();
    if (!current() || !csrfToken || (!attempt.request && statement.state !== 'open')) return;
    const startsFreshRequest = !attempt.request || attempt.correctionEditing;
    if (startsFreshRequest) {
      if (!validPaymentReference(reference) || (attempt.correctionEditing && !attempt.canSubmitCorrection(reference)))
        return;
      const execute = attestCreatorPayment;
      sender.value = (data) => execute({ data, headers: { 'X-CSRF-Token': csrfToken } });
    }
    const pending = attempt.submit(reference, sender.value!, current);
    await pending;
    if (!current()) return;
    if (attempt.result?.kind === 'saved') await refreshEvidence();
  }

  return (
    <CreatorPaymentAttestationFormView
      statement={statement}
      locale={locale}
      attempt={attempt}
      reference={reference}
      onReferenceChange={(value) => {
        setReference(value);
        attempt.setCorrectionDraft(value);
      }}
      admitted={admitted}
      isCurrent={guard.isCurrent}
      draftIsCurrent={() => current() && !!guard.csrfToken()}
      onSubmit={submit}
      onRefresh={refreshEvidence}
      refreshing={refreshing}
      refreshFailed={refreshFailed}
    />
  );
}
