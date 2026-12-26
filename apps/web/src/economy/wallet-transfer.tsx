import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { economyHref, isWalletRecipientHandle, walletStatementEntryHref } from './address';
import { economyAmountInput, formatEconomyAmount, parseEconomyAmount } from './amount';
import { pendingCommand, type CommandOutcome, type WalletTransferCommand } from './commands';
import { EconomyFacts, EconomyLink } from './frame';
import type { WalletViewData } from './native';

type WalletRecipient = { id: string; handle: string; displayName?: string | null };
export type WalletRecipientResult =
  | { kind: 'found'; recipient: WalletRecipient }
  | { kind: 'missing' | 'denied' | 'unavailable' };

const lookupMessages = {
  invalid: m.economy_wallet_recipient_invalid,
  missing: m.economy_wallet_recipient_missing,
  denied: m.economy_denied,
  unavailable: m.economy_unavailable,
};
const transferMessages = {
  denied: m.economy_denied,
  recipient: m.economy_wallet_recipient_missing,
  conflict: m.economy_wallet_transfer_conflict,
  rejected: m.economy_command_rejected,
  uncertain: m.economy_command_uncertain,
  storage: m.economy_command_storage,
};

function RecipientIdentity({ recipient }: { recipient: WalletRecipient }) {
  return (
    <span className="wrap-anywhere">
      {recipient.displayName && <span className="font-medium">{recipient.displayName} </span>}
      <span>@{recipient.handle}</span>
    </span>
  );
}

export function WalletTransferForm({
  balance,
  subject,
  locale,
  after,
  lookupRecipient,
  submit,
}: {
  balance: NonNullable<WalletViewData['balance']>;
  subject: string;
  locale: string;
  after?: string | undefined;
  lookupRecipient: (handle: string) => Promise<WalletRecipientResult>;
  submit: (command: WalletTransferCommand) => Promise<CommandOutcome>;
}) {
  const asset = balance.asset.id;
  const storage = pendingCommand(subject, 'transfer');
  const [retained, setRetained] = useState(() => storage.read());
  const [handle, setHandle] = useState('');
  const [candidate, setCandidate] = useState<WalletRecipient | null>(null);
  const [recipient, setRecipient] = useState<WalletRecipient | null>(null);
  const [draft, setDraft] = useState(
    retained?.asset === asset ? economyAmountInput(locale, retained.amount, balance.asset.scale) : '',
  );
  const amount = parseEconomyAmount(locale, draft, balance.asset.scale);
  const example = economyAmountInput(locale, '1', balance.asset.scale);
  const [reviewing, setReviewing] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lookupError, setLookupError] = useState<keyof typeof lookupMessages | null>(null);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<keyof typeof transferMessages | null>(
    retained ? 'uncertain' : null,
  );
  const inFlight = useRef(false);
  const [focus, setFocus] = useState<'handle' | 'candidate' | 'amount' | 'heading' | null>(null);
  const handleControl = useRef<HTMLInputElement>(null);
  const candidateControl = useRef<HTMLButtonElement>(null);
  const amountControl = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const handleId = useId();
  const lookupErrorId = useId();
  const amountId = useId();
  const amountErrorId = useId();
  const headingId = 'wallet-transfer';

  useEffect(() => {
    if (!focus) return;
    const control = { handle: handleControl, candidate: candidateControl, amount: amountControl, heading }[focus];
    control.current?.focus();
    setFocus(null);
  }, [focus]);

  async function findRecipient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const query = handle.trim().replace(/^@/, '');
    setCandidate(null);
    if (!isWalletRecipientHandle(query)) {
      setLookupError('invalid');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setLookupError(null);
    try {
      const result = await lookupRecipient(query);
      if (result.kind !== 'found') setLookupError(result.kind);
      else if (result.recipient.id === subject) setLookupError('missing');
      else {
        setCandidate(result.recipient);
        setFocus('candidate');
      }
    } catch {
      setLookupError('unavailable');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function openReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!recipient) return;
    if (!amount) {
      setAmountError(m.economy_amount_invalid({ example }));
      return;
    }
    if (BigInt(amount) > BigInt(balance.available)) {
      setAmountError(m.economy_wallet_transfer_available());
      return;
    }
    setTransferError(null);
    setReviewing(true);
    setFocus('heading');
  }

  const insufficient = reviewing && !retained && amount !== null && BigInt(amount) > BigInt(balance.available);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || (retained && retained.asset !== asset)) return;
    const replaying = !!retained;
    let command = retained;
    if (!command) {
      if (!reviewing || !recipient || !amount || insufficient) return;
      command = {
        kind: 'transfer',
        asset,
        recipientId: recipient.id,
        recipientHandle: recipient.handle,
        amount,
        key: crypto.randomUUID(),
      };
    }
    if (!storage.retain(command)) {
      setTransferError('storage');
      return;
    }
    inFlight.current = true;
    setRetained(command);
    setBusy(true);
    setTransferError(null);
    try {
      const result = await submit(command);
      const transferUnavailable = result.kind === 'denied' && result.transferUnavailable;
      if (result.kind !== 'accepted') setTransferError(transferUnavailable ? 'recipient' : result.kind);
      if (result.kind === 'uncertain' || (result.kind === 'denied' && (replaying || !transferUnavailable))) return;
      storage.accept(command);
      setRetained(null);
      setReviewing(false);
      if (result.kind === 'accepted') {
        setReceipt(result.id);
        setFocus('heading');
      } else if (transferUnavailable) {
        setRecipient(null);
        setCandidate(null);
        setFocus('handle');
      } else {
        setFocus(recipient ? 'amount' : 'handle');
      }
    } catch {
      setTransferError('uncertain');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const title = receipt
    ? m.economy_wallet_transfer_completed()
    : reviewing || retained?.asset === asset
      ? m.economy_wallet_review_transfer()
      : m.economy_wallet_send();
  const recipientLabel = recipient ? (
    <RecipientIdentity recipient={recipient} />
  ) : retained?.recipientHandle ? (
    <span>@{retained.recipientHandle}</span>
  ) : retained ? (
    <ResourceIdentifier value={retained.recipientId} locale={locale} />
  ) : null;
  const transferFeedback = transferError ? <p role="alert">{transferMessages[transferError]()}</p> : null;
  const display = (value: string) => formatEconomyAmount(locale, value, balance.asset.scale);

  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 max-w-xl scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-4 border-t pt-4 text-sm"
    >
      <h2 id={headingId} ref={heading} tabIndex={-1} className="text-lg font-semibold">
        {title}
      </h2>
      {receipt ? (
        <EconomyLink href={walletStatementEntryHref(locale, asset, receipt, after)}>
          {m.economy_wallet_view_receipt()}
        </EconomyLink>
      ) : retained && retained.asset !== asset ? (
        <EconomyLink
          href={economyHref(locale, {
            kind: 'wallet',
            search: { asset: retained.asset, ...(after ? { after } : {}) },
          })}
        >
          {m.economy_wallet_resume_transfer()}
        </EconomyLink>
      ) : reviewing || retained ? (
        <>
          <EconomyFacts
            entries={[
              [m.economy_wallet_recipient(), recipientLabel],
              [m.economy_wallet_transfer_amount({ asset }), display(retained?.amount ?? amount!)],
            ]}
          />
          <form className="flex flex-wrap gap-2" onSubmit={(event) => void confirm(event)}>
            <Button className="ui-control-sm" size="sm" disabled={busy || insufficient} type="submit">
              {busy
                ? m.economy_sending()
                : retained
                  ? m.economy_wallet_retry_transfer()
                  : m.economy_wallet_confirm_transfer()}
            </Button>
            {!retained && (
              <Button
                className="ui-control-sm"
                size="sm"
                variant="outline"
                type="button"
                onClick={() => {
                  setReviewing(false);
                  setTransferError(null);
                  setFocus('amount');
                }}
              >
                {m.economy_wallet_edit_transfer()}
              </Button>
            )}
          </form>
          {insufficient && <p role="alert">{m.economy_wallet_transfer_available()}</p>}
          {transferFeedback}
        </>
      ) : recipient ? (
        <>
          <EconomyFacts entries={[[m.economy_wallet_recipient(), recipientLabel]]} />
          <form className="space-y-3" onSubmit={openReview} noValidate>
            <Field className="gap-1.5">
              <FieldLabel htmlFor={amountId}>{m.economy_wallet_transfer_amount({ asset })}</FieldLabel>
              <Input
                id={amountId}
                ref={amountControl}
                inputMode={balance.asset.scale ? 'decimal' : 'numeric'}
                placeholder={example}
                required
                aria-invalid={!!amountError}
                aria-describedby={amountError ? amountErrorId : undefined}
                value={draft}
                onChange={(event) => {
                  setDraft(event.currentTarget.value);
                  setAmountError(null);
                }}
              />
              {amountError && <FieldError id={amountErrorId}>{amountError}</FieldError>}
            </Field>
            <EconomyFacts entries={[[m.economy_available(), `${display(balance.available)} ${asset}`]]} />
            <div className="flex flex-wrap gap-2">
              <Button className="ui-control-sm" size="sm" type="submit">
                {m.economy_wallet_review_transfer()}
              </Button>
              <Button
                className="ui-control-sm"
                size="sm"
                variant="outline"
                type="button"
                onClick={() => {
                  setRecipient(null);
                  setCandidate(null);
                  setTransferError(null);
                  setAmountError(null);
                  setFocus('handle');
                }}
              >
                {m.economy_wallet_change_recipient()}
              </Button>
            </div>
          </form>
          {transferFeedback}
        </>
      ) : (
        <>
          <form className="space-y-3" onSubmit={(event) => void findRecipient(event)} noValidate>
            <Field className="gap-1.5">
              <FieldLabel htmlFor={handleId}>{m.economy_wallet_recipient_handle()}</FieldLabel>
              <Input
                id={handleId}
                ref={handleControl}
                disabled={busy}
                required
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={lookupError === 'invalid' || lookupError === 'missing'}
                aria-describedby={lookupError ? lookupErrorId : undefined}
                value={handle}
                onChange={(event) => {
                  setHandle(event.currentTarget.value);
                  setCandidate(null);
                  setLookupError(null);
                  setTransferError(null);
                }}
              />
              {lookupError && <FieldError id={lookupErrorId}>{lookupMessages[lookupError]()}</FieldError>}
            </Field>
            <Button className="ui-control-sm" size="sm" disabled={busy} type="submit">
              {busy ? m.economy_wallet_finding_recipient() : m.economy_wallet_find_recipient()}
            </Button>
          </form>
          {candidate && (
            <div className="flex flex-wrap items-center gap-3">
              <RecipientIdentity recipient={candidate} />
              <Button
                className="ui-control-sm"
                ref={candidateControl}
                size="sm"
                variant="outline"
                type="button"
                onClick={() => {
                  setRecipient(candidate);
                  setFocus('amount');
                }}
              >
                {m.economy_wallet_choose_recipient()}
              </Button>
            </div>
          )}
          {transferFeedback}
        </>
      )}
    </section>
  );
}
