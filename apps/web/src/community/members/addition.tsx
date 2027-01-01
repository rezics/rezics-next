import { useId, useLayoutEffect, useRef, useState } from 'react';
import { InviteOption, InvitationLink } from '../admissions/invite';
import { Button } from '@rezics/ui/shadcn/button';
import { type SetUncertain, useUncertainMembership } from './standing';
import { memberDepartureMessages, useMemberRefreshBlock } from './selected-account';
import { m } from '../../paraglide/messages.js';
import { MemberReviewTarget, ManagementReview } from './management-ui';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import type {
  MemberAdditionIntent,
  MemberAdditionResult,
  RealmMembersSource,
  MemberSelectionRead,
  MemberSelectionAddress,
} from './source';

type Selected = Extract<MemberSelectionRead, { kind: 'ready' }>;
type State =
  | { kind: 'idle' | 'rejected' | 'invited' }
  | { kind: 'review'; intent: MemberAdditionIntent }
  | { kind: 'submitting' | 'uncertain'; intent: MemberAdditionIntent };

/** Selected-account addition uses the native membership command and checks the exact admitted membership after acceptance. */
export function MemberAddition({
  setUncertain,
  realmLabel,
  selected,
  address,
  current,
  confirmAddition,
  addMember,
  admissions,
  acceptAddition,
}: {
  setUncertain: SetUncertain;
  realmLabel: string;
  selected: Selected;
  address: MemberSelectionAddress;
  current: () => boolean;
  confirmAddition: (intent: MemberAdditionIntent) => Promise<boolean>;
  addMember: NonNullable<RealmMembersSource['addMember']>;
  admissions?: RealmMembersSource['admissions'];
  acceptAddition: (intent: MemberAdditionIntent) => void;
}) {
  const id = useId();
  const [invite, setInvite] = useState(false);
  const [state, setState] = useState<State>({ kind: 'idle' });
  useUncertainMembership(state.kind === 'uncertain' && !invite ? address : null, setUncertain);
  useMemberRefreshBlock('intent' in state);
  const stateNow = useRef<State>(state);
  stateNow.current = state;
  const intentNow = useRef<MemberAdditionIntent | null>(null);
  const sequence = useRef(0);
  const working = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const inviteTrigger = useRef<HTMLButtonElement>(null);
  const invitation = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => invitation.current?.abort(), [admissions]);
  const status = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    if (state.kind === 'review') {
      confirm.current?.focus();
      confirm.current?.scrollIntoView?.({ block: 'nearest' });
    } else if (document.activeElement === document.body) status.current?.focus();
  }, [state.kind]);

  useAuthoringDeparture(
    () => current() && (working.current || stateNow.current.kind === 'review' || stateNow.current.kind === 'uncertain'),
    () => working.current || stateNow.current.kind === 'uncertain',
    JSON.stringify([
      address.realmId,
      address.accountId,
      address.authority,
      address.membershipInterval,
      selected.membershipEpisode,
      state.kind,
    ]),
    undefined,
    () => {
      sequence.current++;
      invitation.current?.abort();
      working.current = false;
      intentNow.current = null;
    },
    undefined,
    memberDepartureMessages(),
  );

  function startReview(invitation: boolean) {
    if (!current() || selected.membership !== 'none' || selected.advice.add !== 'available') return;
    setInvite(invitation);
    const intent = Object.freeze({
      realmId: address.realmId,
      accountId: selected.identity.accountId,
      membershipInterval: selected.membershipInterval,
      membershipEpisode: selected.membershipEpisode,
      authority: address.authority,
      idempotencyKey: crypto.randomUUID(),
    });
    intentNow.current = intent;
    setState({ kind: 'review', intent });
  }

  async function submit(intent: MemberAdditionIntent) {
    if (!current() || working.current || intentNow.current !== intent) return;
    const operation = ++sequence.current;
    working.current = true;
    setState({ kind: 'submitting', intent });
    const active = () => current() && sequence.current === operation && intentNow.current === intent;
    if (state.kind === 'review' && (!(await confirmAddition(intent)) || !active())) return;
    let result: MemberAdditionResult;
    try {
      if (invite) {
        if (!admissions || admissions.reader === intent.accountId) {
          working.current = false;
          setState({ kind: 'rejected' });
          return;
        }
        invitation.current = new AbortController();
        const answer = await admissions.submit(
          {
            realmId: intent.realmId,
            key: intent.idempotencyKey,
            body: { action: 'invite', accountId: intent.accountId },
          },
          invitation.current.signal,
        );
        if (!active()) return;
        working.current = false;
        setState(
          answer.kind === 'saved'
            ? { kind: 'invited' }
            : answer.kind === 'uncertain'
              ? { kind: 'uncertain', intent }
              : { kind: 'rejected' },
        );
        return;
      }
      result = await addMember(intent);
    } catch {
      result = { kind: 'unknown' };
    }
    if (!active()) return;
    working.current = false;
    if (result.kind === 'accepted') {
      acceptAddition(intent);
      return;
    }
    setState(result.kind === 'unknown' ? { kind: 'uncertain', intent } : { kind: 'rejected' });
  }

  function cancelReview() {
    if (state.kind !== 'review' || !current()) return;
    intentNow.current = null;
    setState({ kind: 'idle' });
    queueMicrotask(() => {
      const button = invite ? inviteTrigger.current : trigger.current;
      if (current() && button?.isConnected) button.focus();
    });
  }

  if (selected.membership !== 'none' || selected.advice.add !== 'available') return null;

  const intent = 'intent' in state ? state.intent : null;
  const title =
    state.kind === 'idle' && admissions
      ? m.realm_membership_label()
      : invite
        ? m.realm_entry_invite()
        : m.realm_members_add_member();
  return (
    <ManagementReview
      title={title}
      aria-labelledby={`${id}-add`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && state.kind === 'review') {
          event.preventDefault();
          event.stopPropagation();
          cancelReview();
        }
      }}
      actions={
        <>
          {state.kind === 'review' && intent ? (
            <>
              <Button
                ref={confirm}
                type="button"
                className="ui-control scroll-mt-20 scroll-mb-24 text-start"
                disabled={!current()}
                onClick={() => void submit(intent)}
              >
                {invite ? m.realm_entry_send() : m.realm_members_add_confirm()}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="ui-control text-start"
                disabled={!current()}
                onClick={cancelReview}
              >
                {m.realm_bans_cancel()}
              </Button>
            </>
          ) : null}
          {admissions && (state.kind === 'idle' || state.kind === 'review') && (
            <div className={state.kind === 'idle' ? 'contents' : 'hidden'}>
              <InviteOption
                owner={{ realmId: address.realmId, source: admissions, current }}
                accountId={selected.identity.accountId}
                review={() => startReview(true)}
                trigger={inviteTrigger}
              />
            </div>
          )}
          {state.kind === 'idle' ? (
            <Button
              ref={trigger}
              type="button"
              variant="outline"
              className="ui-control text-start"
              disabled={!current()}
              onClick={() => startReview(false)}
            >
              {m.realm_members_add_member()}
            </Button>
          ) : null}
          {state.kind === 'uncertain' && intent ? (
            <Button
              type="button"
              variant="outline"
              className="ui-control text-start"
              disabled={!current()}
              onClick={() => void submit(intent)}
            >
              {m.realm_members_retry_command()}
            </Button>
          ) : null}
        </>
      }
    >
      <h3 id={`${id}-add`} className={state.kind === 'idle' ? 'sr-only' : 'text-base font-semibold leading-6'}>
        {title}
      </h3>
      {state.kind === 'review' && intent ? (
        <>
          <p>{invite ? m.realm_entry_invite_hint() : m.realm_members_add_review()}</p>
          {!invite && admissions && <p>{m.realm_entry_direct_review()}</p>}
          <MemberReviewTarget account={selected.identity} realmId={intent.realmId} realmLabel={realmLabel} />
        </>
      ) : null}
      {state.kind === 'submitting' ? (
        <p ref={status} tabIndex={-1} role="status">
          {m.realm_members_loading()}
        </p>
      ) : null}
      {state.kind === 'uncertain' && intent ? (
        <p ref={status} role="status" tabIndex={-1} className="font-medium">
          {m.realm_members_unknown_command()}
        </p>
      ) : null}
      {state.kind === 'invited' && (
        <>
          <p ref={status} tabIndex={-1} role="status">
            {m.realm_entry_sent()}
          </p>
          <InvitationLink realmId={address.realmId} />
        </>
      )}
      {state.kind === 'rejected' ? (
        <p ref={status} role="alert" tabIndex={-1} className="font-medium">
          {invite ? m.realm_entry_changed() : m.realm_members_add_rejected()}
        </p>
      ) : null}
    </ManagementReview>
  );
}
