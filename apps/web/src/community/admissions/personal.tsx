import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { usePublicationChecks } from '../use-publication-checks';
import { useMemo, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import type { MyAdmission } from './source';
import {
  AdmissionExpiry,
  DecisionFeedback,
  useAdmissionCommand,
  useAdmissionRead,
  type AdmissionOwner,
} from './operation';

function ownStatus({ entry, settlement, member, joinPolicy }: MyAdmission) {
  if (member) return m.realm_state_member();
  if (settlement === 'processing') return m.realm_entry_processing();
  if (settlement === 'failed') return m.realm_entry_failed();
  switch (entry?.state) {
    case 'pending':
      return entry.kind === 'request' ? m.realm_entry_pending() : m.realm_entry_invited();
    case 'withdrawn':
      return m.realm_entry_withdrawn();
    case 'rejected':
      return m.realm_entry_rejected();
    case 'declined':
      return m.realm_entry_declined();
    case 'revoked':
      return m.realm_entry_revoked();
    case 'expired':
      return m.realm_entry_expired();
  }
  if (joinPolicy === 'closed') return m.realm_policy_closed();
  if (joinPolicy === 'invite_only') return m.realm_policy_invite();
  if (joinPolicy === 'open') return m.realm_policy_open();
  return null;
}

function RequestForm({
  send,
  disabled,
  message,
  setMessage,
}: {
  send: (message: string) => void;
  disabled: boolean;
  message: string;
  setMessage: (text: string) => void;
}) {
  const id = useId();
  const count = [...message].length;
  return (
    <form
      className="max-w-xl space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && count <= 500) send(message.trim());
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>{m.realm_entry_message()}</FieldLabel>
        <Textarea
          id={id}
          aria-describedby={id + '-help'}
          aria-invalid={count > 500}
          value={message}
          disabled={disabled}
          onChange={(event) => setMessage(event.target.value)}
        />
        <FieldDescription id={id + '-help'} className="flex items-start justify-between gap-3">
          <span>{m.realm_entry_submit_hint()}</span>
          <span className="shrink-0 whitespace-nowrap tabular-nums">{count}/500</span>
        </FieldDescription>
      </Field>
      <Button type="submit" className="ui-control text-start" disabled={disabled || count > 500}>
        {m.realm_entry_apply()}
      </Button>
    </form>
  );
}

/** Accessible homes and invite-only UUIDs share this exact-account status. Participation uses separate advice. */
export function MyAdmissionPanel({
  owner,
  openRealm,
  compact,
  hidden,
  privateHome,
}: {
  owner: AdmissionOwner;
  openRealm: () => void;
  compact?: boolean;
  privateHome?: boolean;
  hidden?: { heading: (title: string) => ReactNode; missing: ReactNode };
}) {
  const { source, realmId } = owner;
  const { observed, refresh } = useAdmissionRead(owner, null, (signal) => source.mine(realmId, signal));
  const [draft, setDraft] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const action = useAdmissionCommand(
    owner,
    (decision) => {
      if (decision.kind === 'saved') {
        setDraft('');
        setRequestOpen(false);
      }
      refresh();
    },
    (intent) => {
      if (!observed) return 'waiting';
      if (observed.kind === 'denied') return 'changed';
      if (observed.kind !== 'ready') return 'unknown';
      const { entry, member, settlement, joinPolicy } = observed.value;
      if (member || settlement === 'processing') return 'changed';
      if ('id' in intent) return entry?.id === intent.id && entry.state === 'pending' ? 'unknown' : 'changed';
      return entry?.state === 'pending' || joinPolicy !== 'approval_required' ? 'changed' : 'unknown';
    },
  );
  const focus = useRef<HTMLDivElement>(null);
  const result = action.state?.result.kind;
  useEffect(() => {
    if (action.state && observed && document.activeElement === document.body && owner.current())
      focus.current?.focus({ preventScroll: true });
  }, [action.state, observed]);
  const current = observed?.kind === 'ready' ? observed.value : null;
  const pending = current?.entry?.state === 'pending' ? current.entry : null;
  const processing = current?.settlement === 'processing';
  const receipt = useMemo(() => ({}), [realmId, source, action.state]);
  const checking = usePublicationChecks(receipt, processing && !current?.member && !action.locked, refresh);
  // Both entry points already own this Realm URL. Revalidate it once on a
  // transition to membership, never on a mount with inconsistent standing.
  const [waiting, setWaiting] = useState<AdmissionOwner>();
  useEffect(() => {
    if (current && !current.member && owner.current()) setWaiting(owner);
  }, [current, realmId, source]);
  const joined = !!current?.member && waiting?.source === source && waiting.realmId === realmId;
  useVisibleRead(waiting, joined ? 0 : null, () => {
    if (!waiting?.current() || !owner.current()) return;
    setWaiting(undefined);
    openRealm();
  });
  const status = current && ownStatus(current);
  const refreshStatus = () => {
    action.clear();
    refresh();
  };
  if (!owner.current()) return null;
  if (hidden && result === 'saved' && action.state?.intent.body.action === 'decline')
    return <p role="status">{m.realm_entry_declined()}</p>;
  if (
    hidden &&
    (observed?.kind === 'denied' ||
      (current &&
        !current.member &&
        (!current.entry || current.entry.kind !== 'invitation' || (!pending && !processing))))
  )
    return hidden.missing;
  const unavailable = observed && !current;
  const message = !observed
    ? m.realm_membership_loading()
    : privateHome && observed.kind === 'denied'
      ? m.realm_protected_admission()
      : unavailable
        ? m.realm_membership_unavailable()
        : status;
  const allowRequest =
    current && !current.member && !pending && !processing && current.joinPolicy === 'approval_required';
  const locked = action.locked || checking || joined;
  const form = allowRequest ? (
    <RequestForm
      message={draft}
      setMessage={setDraft}
      disabled={locked}
      send={(message) => action.send({ action: 'request', ...(message ? { message } : {}) })}
    />
  ) : null;
  return (
    <div
      ref={focus}
      tabIndex={-1}
      className="scroll-mb-24 min-w-0 max-w-xl space-y-3 text-sm leading-6 [overflow-wrap:anywhere]"
    >
      {hidden && current && hidden.heading(current.title)}
      {message && (
        <p role="status" className="font-medium">
          {message}
        </p>
      )}
      {pending && (
        <>
          {pending.message && (
            <p dir="auto" className="whitespace-pre-wrap">
              {pending.message}
            </p>
          )}
          <AdmissionExpiry date={pending.expiresAt} />
        </>
      )}
      {form && compact ? (
        <NativeDisclosure
          label={m.realm_entry_apply()}
          open={requestOpen}
          onToggle={(event) => setRequestOpen(event.currentTarget.open)}
        >
          {form}
        </NativeDisclosure>
      ) : (
        form
      )}
      {observed && !locked && (
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {pending?.kind === 'invitation' && (
            <>
              <Button
                type="button"
                className="ui-control text-start"
                onClick={() => action.send({ action: 'accept', id: pending.id })}
              >
                {m.realm_entry_accept()}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="ui-control text-start"
                onClick={() => action.send({ action: 'decline', id: pending.id })}
              >
                {m.realm_entry_decline()}
              </Button>
            </>
          )}
          {current?.member || current?.joinPolicy === 'open' || unavailable ? (
            <Button type="button" className="ui-control text-start" variant="outline" onClick={openRealm}>
              {current?.member ? m.realm_entry_open() : m.realm_membership_retry()}
            </Button>
          ) : !pending || pending.kind === 'request' ? (
            !allowRequest && (
              <Button type="button" className="ui-control text-start" variant="outline" onClick={refreshStatus}>
                {m.realm_membership_retry()}
              </Button>
            )
          ) : null}
          {pending?.kind === 'request' && (
            <Button
              type="button"
              className="ui-control text-start"
              variant="ghost"
              onClick={() => action.send({ action: 'withdraw', id: pending.id })}
            >
              {m.realm_claim_withdraw()}
            </Button>
          )}
        </div>
      )}
      <DecisionFeedback
        command={action}
        onRefresh={() => {
          if (!current) refresh();
        }}
      />
    </div>
  );
}
