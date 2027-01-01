import { type Ref, useImperativeHandle, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { parseRealmBanTarget, type ResolveBanTarget } from './realm-ban-target';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import {
  realmBanActionClass,
  RealmBanEpisodeIdentity,
  RealmBanEpisodeView,
  RealmBanIdentity,
  RealmBanNativeAdvice,
} from './realm-ban-current-view';
import { ManagementReview } from './members/management-ui';
import type { RealmBanLifetime } from './realm-ban-lifetime';
import {
  admitRealmBanCurrent,
  currentBanAccountKey,
  realmBanEpisodeForUnban,
  type InspectRealmBanCurrent,
  type RealmBanCurrentInput,
  type RealmBanCurrentObservation,
  type RealmBanCurrentResult,
} from './realm-ban-current';

/** Selection leaves the frontier unchanged; explicit unban uses the existing writer. */
export function RealmBanCurrentControl({
  realmId,
  inspect,
  resolve,
  inspectAccount,
  draftOwner,
  onObservation,
  peers = [],
  cursor,
  gate,
  disabled,
  unban,
}: {
  realmId: string;
  inspect: InspectRealmBanCurrent;
  resolve?: ResolveBanTarget;
  inspectAccount?: Ref<(accountId: string) => void>;
  /** Preserve entered text across receipt reads. Selections and confirmation always expire. */
  draftOwner?: { current: string };
  onObservation?: (observation: RealmBanCurrentObservation) => void;
  peers?: readonly string[];
  cursor?: string | undefined;
  gate: RealmBanLifetime;
  disabled: boolean;
  unban?: (
    observation: Extract<RealmBanCurrentObservation, { state: 'current' }>,
    trigger: HTMLButtonElement,
    source: HTMLButtonElement,
  ) => void;
}) {
  const id = useId();
  const localDraft = useRef('');
  const draftNow = draftOwner ?? localDraft;
  const [draft, setDraft] = useState(() => draftNow.current);
  const [selection, setSelection] = useState<RealmBanCurrentInput | null>(null);
  const [result, setResult] = useState<RealmBanCurrentResult | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState<Extract<RealmBanCurrentObservation, { state: 'current' }> | null>(
    null,
  );
  const trigger = useRef<HTMLButtonElement | null>(null);
  const sequence = useRef(0);
  const lookup = useRef<AbortController | null>(null);
  const valid = Boolean(
    currentBanAccountKey(draft) ||
    (resolve && draft && typeof window !== 'undefined' && parseRealmBanTarget(draft, window.location.origin)),
  );
  const selectedNow = useRef<RealmBanCurrentInput | null>(null);
  const active = useRef(false);
  const working = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      lookup.current?.abort();
      sequence.current++;
    };
  }, []);
  useAuthoringDeparture(
    () => gate.current() && (draftNow.current.length > 0 || selectedNow.current !== null),
    () => false,
    JSON.stringify([gate.id, draft, selection]),
    undefined,
    () => {
      lookup.current?.abort();
      sequence.current++;
    },
    'realm-ban',
  );

  useImperativeHandle(inspectAccount, () => (accountId) => {
    if (!gate.current() || disabled || working.current || !active.current) return;
    const disclosure = field.current?.closest('details');
    const key = currentBanAccountKey(accountId);
    if (!disclosure || !key) return;
    disclosure.open = true;
    draftNow.current = '';
    setDraft('');
    selectedNow.current = null;
    void review(key);
  });

  async function review(value: string) {
    if (!gate.current() || disabled || working.current || active.current === false) return;
    working.current = true;
    const current = ++sequence.current;
    const ticket = gate.ticket();
    const owns = () => active.current && gate.owns(ticket) && sequence.current === current;
    setResult(null);
    setConfirmation(null);
    setPending(true);
    let next: RealmBanCurrentResult;
    try {
      await Promise.resolve();
      if (!owns()) return;
      let accountId = selectedNow.current?.accountId ?? currentBanAccountKey(value);
      if (!accountId && resolve) {
        const handle = parseRealmBanTarget(value, window.location.origin);
        if (!handle) throw new Error('Invalid account');
        const request = new AbortController();
        lookup.current = request;
        const resolved = await resolve(handle, request.signal);
        if (!owns() || request.signal.aborted) return;
        if (resolved.state === 'ready' && resolved.target.lookupHandle === handle)
          accountId = currentBanAccountKey(resolved.target.account.id);
      }
      if (!accountId) throw new Error('Account unavailable');
      const input = selectedNow.current ?? Object.freeze({ realmId, accountId, ...(cursor ? { cursor } : {}) });
      selectedNow.current = input;
      setSelection(input);
      next = admitRealmBanCurrent(input, await inspect(input));
    } catch {
      next = { state: 'unavailable' };
    }
    if (!owns()) return;
    if (next.state === 'current' || next.state === 'absent') onObservation?.(next);
    setResult(next);
    working.current = false;
    setPending(false);
  }

  // Hand off at dispatch so a late observation cannot steal focus after the operator moves on.
  useLayoutEffect(() => {
    if (pending && gate.current()) status.current?.focus();
  }, [gate, pending]);

  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0 space-y-3 rounded-xl bg-muted/40 p-4 wrap-anywhere">
      <h3 id={`${id}-heading`} className="sr-only">
        {m.realm_bans_inspect_heading()}
      </h3>
      <Field>
        <FieldLabel htmlFor={`${id}-account`}>{m.realm_bans_inspect_account()}</FieldLabel>
        <Input
          ref={field}
          name="inspect-account"
          dir="ltr"
          className="text-sm"
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if ((valid || selection) && !event.repeat) void review(draft);
          }}
          id={`${id}-account`}
          autoComplete="off"
          spellCheck={false}
          maxLength={2048}
          value={draft}
          disabled={disabled || pending}
          onChange={(event) => {
            if (!gate.current() || disabled || working.current) return;
            sequence.current++;
            draftNow.current = event.target.value;
            setDraft(event.target.value);
            selectedNow.current = null;
            setSelection(null);
            setResult(null);
            setConfirmation(null);
          }}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className={realmBanActionClass}
          disabled={disabled || pending || (!selection && !valid)}
          onClick={() => void review(draft)}
        >
          {selection ? m.realm_bans_inspect_retry() : m.realm_bans_inspect_action()}
        </Button>
        {draft.length > 0 || selection ? (
          <Button
            type="button"
            variant="ghost"
            className={realmBanActionClass}
            disabled={disabled || pending}
            onClick={() => {
              if (!gate.current() || disabled || working.current) return;
              sequence.current++;
              draftNow.current = '';
              selectedNow.current = null;
              setDraft('');
              setSelection(null);
              setResult(null);
              setConfirmation(null);
              field.current?.focus();
            }}
          >
            {m.realm_bans_cancel()}
          </Button>
        ) : null}
      </div>
      {selection && result?.state !== 'current' && result?.state !== 'absent' ? (
        <p className="text-sm [overflow-wrap:anywhere]">
          <ResourceIdentifier value={selection.accountId} label={m.realm_bans_details_account()} peers={peers} />
        </p>
      ) : null}
      {pending || result ? (
        <div ref={status} role="status" tabIndex={-1} className="scroll-my-24 text-sm">
          {pending ? (
            m.realm_bans_loading()
          ) : result?.state === 'current' || result?.state === 'absent' ? (
            <RealmBanCurrentObservationView observation={result} peers={peers} />
          ) : result?.state === 'forbidden' ? (
            m.realm_bans_forbidden()
          ) : result?.state === 'signed-out' ? (
            m.realm_bans_signed_out()
          ) : result?.state === 'closed' ? (
            m.realm_bans_closed()
          ) : (
            m.realm_bans_inspect_unavailable()
          )}
        </div>
      ) : null}
      {result?.state === 'current' && unban && realmBanEpisodeForUnban(result.ban, realmId) ? (
        <>
          <Button
            ref={trigger}
            type="button"
            variant="outline"
            className={realmBanActionClass}
            disabled={disabled || pending}
            onClick={() => {
              if (gate.current() && !disabled && !working.current) setConfirmation(result);
            }}
          >
            {m.realm_bans_unban()}
          </Button>
          {confirmation === result ? (
            <ManagementReview title={m.realm_bans_unban_confirm()} aria-labelledby={`${id}-unban`}>
              <h4 id={`${id}-unban`} className="font-medium">
                {m.realm_bans_unban_confirm()}
              </h4>
              <RealmBanEpisodeView ban={confirmation.ban} review />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className={realmBanActionClass}
                  disabled={disabled || pending}
                  onClick={(event) => {
                    if (!gate.current() || disabled || working.current || !trigger.current) return;
                    unban(confirmation, trigger.current, event.currentTarget);
                  }}
                >
                  {m.realm_bans_confirm()}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className={realmBanActionClass}
                  disabled={disabled || pending}
                  onClick={(event) => {
                    if (!gate.current() || disabled || working.current) return;
                    const focused = document.activeElement === event.currentTarget;
                    setConfirmation(null);
                    if (focused) trigger.current?.focus();
                  }}
                >
                  {m.realm_bans_cancel()}
                </Button>
              </div>
            </ManagementReview>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** Operational facts stay separate from the writer's definitive command receipt. */
export function RealmBanCurrentObservationView({
  observation,
  peers = [],
}: {
  observation: RealmBanCurrentObservation;
  peers?: readonly string[];
}) {
  if (observation.state === 'absent')
    return (
      <div className="space-y-3">
        <RealmBanIdentity accountId={observation.input.accountId} identity={observation.account} peers={peers} />
        <p>{m.realm_bans_inspect_absent()}</p>
      </div>
    );
  const { ban } = observation;
  const compared = [...peers, ban.accountId, ...(ban.actor ? [ban.actor] : [])];
  return (
    <div className="space-y-3">
      <div className="font-semibold leading-6">
        <RealmBanEpisodeIdentity ban={ban} peers={compared} />
      </div>
      <RealmBanEpisodeView ban={ban} peers={compared} />
      <RealmBanNativeAdvice ban={ban} realmId={observation.input.realmId} />
      <p>{m.realm_bans_active()}</p>
    </div>
  );
}
