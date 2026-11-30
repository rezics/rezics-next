import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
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
  cursor,
  gate,
  disabled,
  unban,
}: {
  realmId: string;
  inspect: InspectRealmBanCurrent;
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
  const [draft, setDraft] = useState('');
  const [selection, setSelection] = useState<RealmBanCurrentInput | null>(null);
  const [result, setResult] = useState<RealmBanCurrentResult | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState<Extract<RealmBanCurrentObservation, { state: 'current' }> | null>(
    null,
  );
  const trigger = useRef<HTMLButtonElement | null>(null);
  const sequence = useRef(0);
  const draftNow = useRef('');
  const selectedNow = useRef<RealmBanCurrentInput | null>(null);
  const active = useRef(false);
  const working = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      sequence.current++;
    };
  }, []);
  useAuthoringDeparture(
    () => gate.current() && (draftNow.current.length > 0 || selectedNow.current !== null),
    () => false,
    JSON.stringify([gate.id, draft, selection]),
    undefined,
    () => {
      sequence.current++;
    },
    'realm-ban',
  );

  async function review(accountId: string, source: HTMLButtonElement) {
    if (!gate.current() || disabled || working.current || active.current === false) return;
    working.current = true;
    const current = ++sequence.current;
    const ticket = gate.ticket();
    const owns = () => active.current && gate.owns(ticket) && sequence.current === current;
    const input = selectedNow.current ?? Object.freeze({ realmId, accountId, ...(cursor ? { cursor } : {}) });
    selectedNow.current = input;
    setSelection(input);
    setResult(null);
    setConfirmation(null);
    setPending(true);
    let next: RealmBanCurrentResult;
    try {
      await Promise.resolve();
      if (!owns()) return;
      next = admitRealmBanCurrent(input, await inspect(input));
    } catch {
      next = { state: 'unavailable' };
    }
    if (!owns()) return;
    setResult(next);
    working.current = false;
    setPending(false);
    // Keep keyboard position when the submitted action is replaced by retry.
    if (document.activeElement === source) {
      queueMicrotask(() => {
        if (owns() && (document.activeElement === source || document.activeElement === document.body))
          status.current?.focus();
      });
    }
  }

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="min-w-0 space-y-3 rounded-xl border bg-muted/20 p-4 wrap-anywhere"
    >
      <h3 id={`${id}-heading`} className="font-semibold">
        {m.realm_bans_inspect_heading()}
      </h3>
      <Field>
        <FieldLabel htmlFor={`${id}-account`}>{m.realm_bans_inspect_account()}</FieldLabel>
        <Input
          ref={field}
          id={`${id}-account`}
          autoComplete="off"
          spellCheck={false}
          maxLength={36}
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
          disabled={disabled || pending || !currentBanAccountKey(draft)}
          onClick={(event) => {
            const key = currentBanAccountKey(draft);
            if (key) void review(key, event.currentTarget);
          }}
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
      {selection ? (
        <p className="text-sm [overflow-wrap:anywhere]">
          <bdi>{selection.accountId}</bdi>
        </p>
      ) : null}
      {pending || result ? (
        <div ref={status} role="status" tabIndex={-1} className="text-sm text-muted-foreground">
          {pending ? (
            m.realm_bans_loading()
          ) : result?.state === 'current' || result?.state === 'absent' ? (
            <RealmBanCurrentObservationView observation={result} />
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
              <bdi>{confirmation.input.accountId}</bdi>
              <RealmBanCurrentObservationView observation={confirmation} />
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
export function RealmBanCurrentObservationView({ observation }: { observation: RealmBanCurrentObservation }) {
  if (observation.state === 'absent')
    return (
      <div className="space-y-3">
        {observation.account ? (
          <RealmBanIdentity accountId={observation.input.accountId} identity={observation.account} />
        ) : null}
        <p>{m.realm_bans_inspect_absent()}</p>
      </div>
    );
  const { ban } = observation;
  return (
    <div className="space-y-3">
      <div className="font-semibold leading-6">
        <RealmBanEpisodeIdentity ban={ban} />
      </div>
      <RealmBanEpisodeView ban={ban} includeAccount={false} />
      <RealmBanNativeAdvice ban={ban} realmId={observation.input.realmId} />
      <p>{m.realm_bans_active()}</p>
      <p>{m.realm_bans_help()}</p>
    </div>
  );
}
