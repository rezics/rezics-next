import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { FormActions, FormFields } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { walletFundingSectionId, walletStatementEntryHref } from './address';
import { economyAmountInput, formatEconomyAmount, parseEconomyAmount } from './amount';
import { pendingCommand, type CommandOutcome, type FundingCommand } from './commands';
import { EconomyFacts, EconomyLink, EconomyNotice } from './frame';
import type { FundingReadOutcome } from './wallet-actions';

type FundingDirection = FundingCommand['direction'];
type FundingIntent = Extract<FundingReadOutcome, { kind: 'found' }>['intent'];
type FundingPhase = FundingIntent['phase'];
type FundingAsset = { id: string; scale: number; available: string };

type WalletFundingProps = {
  subject: string;
  locale: string;
  asset: FundingAsset;
  intentId?: string | undefined;
  canSubmit: boolean;
  submit: (command: FundingCommand) => Promise<CommandOutcome>;
  readIntent: (intentId: string, signal: AbortSignal) => Promise<FundingReadOutcome>;
  openIntent: (intentId: string) => void;
  newIntentHref: string;
  onSettled: () => void;
};

const directionLabels = { deposit: m.economy_deposit, withdrawal: m.economy_withdrawal };
const phaseLabels: Record<FundingPhase, () => string> = {
  awaiting_hold: m.economy_funding_awaiting_hold,
  ready: m.economy_funding_ready,
  submitted: m.economy_funding_submitted,
  unknown: m.economy_funding_unknown,
  refused: m.economy_funding_refused,
  confirmed: m.economy_funding_confirmed,
  reversed: m.economy_funding_reversed,
};
const requestMessages = {
  denied: m.economy_denied,
  conflict: m.economy_funding_conflict,
  rejected: m.economy_command_rejected,
  uncertain: m.economy_command_uncertain,
  'storage-unavailable': m.economy_command_storage,
};

function settled(phase: FundingPhase) {
  return phase === 'confirmed' || phase === 'refused' || phase === 'reversed';
}

const followDelays = [5_000, 10_000, 15_000, 30_000, 60_000];

function FundingProgress({
  asset,
  subject,
  locale,
  intentId,
  canSubmit,
  readIntent,
  newIntentHref,
  onSettled,
}: Omit<WalletFundingProps, 'submit' | 'openIntent' | 'intentId'> & { intentId: string }) {
  const visit = useId();
  const previousPhase = useRef<FundingPhase | null>(null);
  const observed = useRef<FundingIntent | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { data, isError, isPending, isFetching, refetch } = useQuery({
    queryKey: ['economy-test-funding', visit, subject, intentId],
    queryFn: async ({ signal }): Promise<FundingReadOutcome> => {
      const response = await readIntent(intentId, AbortSignal.any([signal, AbortSignal.timeout(15_000)]));
      if (response.kind !== 'found') return response;
      const { intent } = response;
      const prior = observed.current;
      if (
        signal.aborted ||
        intent.intentId !== intentId ||
        intent.assetId !== asset.id ||
        (prior &&
          (intent.direction !== prior.direction ||
            intent.amount !== prior.amount ||
            (prior.transactionId && intent.transactionId !== prior.transactionId)))
      )
        return { kind: 'unavailable' };
      observed.current = intent;
      return response;
    },
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const phase = !isError && data?.kind === 'found' ? data.intent.phase : null;
  const following = !!phase && !settled(phase) && attempt < followDelays.length;
  useVisibleRead(attempt, following && !isFetching ? (followDelays[attempt] ?? null) : null, () => {
    setAttempt((n) => n + 1);
    void refetch({ cancelRefetch: false });
  });
  function check() {
    setAttempt(0);
    void refetch({ cancelRefetch: false });
  }

  useEffect(() => {
    if (!phase) return;
    const prior = previousPhase.current;
    previousPhase.current = phase;
    if (settled(phase) && prior && phase !== prior) onSettled();
  }, [onSettled, phase]);

  if (isPending) return <p role="status">{m.economy_funding_loading()}</p>;
  if (isError || !data || data.kind !== 'found') {
    const failure = data?.kind === 'found' ? 'unavailable' : (data?.kind ?? 'unavailable');
    return (
      <div className="space-y-3">
        <EconomyNotice kind={isError ? 'unavailable' : failure} retry={check} />
        {canSubmit && <EconomyLink href={newIntentHref}>{m.economy_funding_new()}</EconomyLink>}
      </div>
    );
  }

  const { intent } = data;
  return (
    <>
      <EconomyFacts
        entries={[
          [
            m.economy_status(),
            <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2">
              <span role="status">{phaseLabels[intent.phase]()}</span>
              <ResourceIdentifier value={intent.intentId} locale={locale} label={m.economy_funding_reference()} />
            </span>,
          ],
          [m.economy_funding_direction(), directionLabels[intent.direction]()],
          [
            m.economy_wallet_transfer_amount({ asset: intent.assetId }),
            formatEconomyAmount(locale, intent.amount, asset.scale),
          ],
          ...(intent.reversedAmount === '0'
            ? []
            : ([
                [
                  m.economy_funding_reversed_amount(),
                  `${formatEconomyAmount(locale, intent.reversedAmount, asset.scale)} ${asset.id}`,
                ],
              ] as const)),
        ]}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {intent.transactionId && (
          <EconomyLink href={walletStatementEntryHref(locale, intent.assetId, intent.transactionId)}>
            {m.economy_funding_receipt()}
          </EconomyLink>
        )}
        {((!following && !settled(intent.phase)) || intent.phase === 'confirmed') && (
          <Button className="ui-control-sm" size="sm" variant="outline" disabled={isFetching} onClick={check}>
            {intent.phase === 'confirmed' ? m.economy_funding_check_reversal() : m.economy_funding_check()}
          </Button>
        )}
        {canSubmit && <EconomyLink href={newIntentHref}>{m.economy_funding_new()}</EconomyLink>}
      </div>
    </>
  );
}

function FundingForm({
  subject,
  locale,
  asset,
  submit,
  openIntent,
}: Pick<WalletFundingProps, 'subject' | 'locale' | 'submit' | 'openIntent'>) {
  const storageSubject = `${subject}:${asset.id}`;
  const [retained, setRetained] = useState<FundingCommand | null>(() => {
    const saved = pendingCommand(storageSubject, 'test-funding').read();
    return saved?.assetId === asset.id ? saved : null;
  });
  const [direction, setDirection] = useState<FundingDirection>(retained?.direction ?? 'deposit');
  const [draft, setDraft] = useState(retained ? economyAmountInput(locale, retained.amount, asset.scale) : '');
  const amount = retained?.amount ?? parseEconomyAmount(locale, draft, asset.scale);
  const example = economyAmountInput(locale, '1', asset.scale);
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<keyof typeof requestMessages | null>(retained ? 'uncertain' : null);
  const id = useId();
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const focusAmount = useRef(false);
  const inFlight = useRef(false);
  const validAmount = amount !== null;
  const withinBalance = direction === 'deposit' || !validAmount || BigInt(amount) <= BigInt(asset.available);
  const issue =
    draft && !validAmount
      ? m.economy_amount_invalid({ example })
      : !withinBalance
        ? m.economy_funding_insufficient()
        : null;

  useEffect(() => {
    if (reviewing) reviewHeading.current?.focus();
    else if (focusAmount.current) {
      amountInput.current?.focus();
      focusAmount.current = false;
    }
  }, [reviewing]);

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validAmount || !withinBalance) return;
    setStatus(null);
    setReviewing(true);
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !amount || (!retained && (!reviewing || !validAmount || !withinBalance))) return;
    const command: FundingCommand = retained ?? {
      kind: 'test-funding',
      assetId: asset.id,
      direction,
      amount,
      key: crypto.randomUUID(),
    };
    const storage = pendingCommand(storageSubject, 'test-funding');
    if (!storage.retain(command)) {
      setStatus('storage-unavailable');
      return;
    }

    inFlight.current = true;
    setRetained(command);
    setSending(true);
    const result = await submit(command).catch(() => ({ kind: 'uncertain' }) as const);
    inFlight.current = false;
    setSending(false);
    if (result.kind === 'accepted') {
      storage.accept(command);
      setRetained(null);
      setReviewing(false);
      setDraft('');
      setStatus(null);
      openIntent(result.id);
      return;
    }
    setStatus(result.kind);
    if (result.kind === 'uncertain' || result.kind === 'denied') return;
    storage.accept(command);
    setRetained(null);
  }

  const feedback = status && (
    <p role="alert" className="text-sm">
      {requestMessages[status]()}
    </p>
  );
  if (reviewing || retained) {
    return (
      <form className="space-y-3" onSubmit={(event) => void confirm(event)}>
        <h3 ref={reviewHeading} tabIndex={-1} className="font-semibold">
          {m.economy_funding_review()}
        </h3>
        <EconomyFacts
          entries={[
            [m.economy_funding_direction(), directionLabels[direction]()],
            [m.economy_wallet_transfer_amount({ asset: asset.id }), formatEconomyAmount(locale, amount!, asset.scale)],
            ...(direction === 'withdrawal'
              ? ([
                  [m.economy_available(), `${formatEconomyAmount(locale, asset.available, asset.scale)} ${asset.id}`],
                ] as const)
              : []),
          ]}
        />
        <FormActions>
          <Button className="ui-control-sm" size="sm" type="submit" disabled={sending || (!retained && !withinBalance)}>
            {sending ? m.economy_sending() : retained ? m.economy_retry() : m.economy_funding_confirm()}
          </Button>
          {!retained && (
            <Button
              className="ui-control-sm"
              size="sm"
              variant="outline"
              type="button"
              onClick={() => {
                focusAmount.current = true;
                setReviewing(false);
                setStatus(null);
              }}
            >
              {m.economy_funding_edit()}
            </Button>
          )}
        </FormActions>
        {issue && !retained && <p role="alert">{issue}</p>}
        {feedback}
      </form>
    );
  }

  const directions = (['deposit', 'withdrawal'] as const).map((value) => ({ value, label: directionLabels[value]() }));
  return (
    <form className="space-y-3" onSubmit={review}>
      <p className="text-sm text-muted-foreground">{m.economy_funding_details()}</p>
      <FormFields>
        <Field>
          <FieldLabel htmlFor={`${id}-direction`}>{m.economy_funding_direction()}</FieldLabel>
          <Select
            name="direction"
            required
            items={directions}
            value={direction}
            onValueChange={(value) => {
              if (value === 'deposit' || value === 'withdrawal') setDirection(value);
            }}
          >
            <SelectTrigger id={`${id}-direction`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {directions.map(({ value, label }) => (
                  <SelectItem value={value} key={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field data-invalid={!!issue}>
          <FieldLabel htmlFor={`${id}-amount`}>{m.economy_wallet_transfer_amount({ asset: asset.id })}</FieldLabel>
          <Input
            ref={amountInput}
            id={`${id}-amount`}
            name="amount"
            inputMode={asset.scale ? 'decimal' : 'numeric'}
            placeholder={example}
            required
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            aria-invalid={!!issue}
            aria-describedby={issue ? `${id}-issue` : undefined}
          />
          {issue && <FieldDescription id={`${id}-issue`}>{issue}</FieldDescription>}
        </Field>
      </FormFields>
      <FormActions>
        <Button className="ui-control-sm" size="sm" type="submit" disabled={!validAmount || !withinBalance}>
          {m.economy_funding_review()}
        </Button>
      </FormActions>
    </form>
  );
}

export function WalletFunding(props: WalletFundingProps) {
  if (!props.intentId && !props.canSubmit) return null;
  return (
    <section
      aria-labelledby={walletFundingSectionId}
      className="min-w-0 max-w-xl scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-4 border-t pt-4"
    >
      <h2 id={walletFundingSectionId} tabIndex={-1} className="text-lg font-semibold">
        {props.intentId ? m.economy_funding_progress() : m.economy_funding_heading()}
      </h2>
      {props.intentId ? (
        <FundingProgress key={`${props.subject}/${props.intentId}`} {...props} intentId={props.intentId} />
      ) : (
        <FundingForm key={`${props.subject}/${props.asset.id}`} {...props} />
      )}
    </section>
  );
}
