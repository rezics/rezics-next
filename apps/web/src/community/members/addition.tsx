import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useMemberRefreshBlock } from './selected-account';
import { m } from '../../paraglide/messages.js';
import { ManagementField, ManagementReference, ManagementReview } from './management-ui';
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
  | { kind: 'idle' | 'rejected' | 'complete' }
  | { kind: 'review'; intent: MemberAdditionIntent }
  | { kind: 'submitting' | 'uncertain' | 'pending' | 'checking'; intent: MemberAdditionIntent };

/** Selected-account addition uses the native membership command and requires explicit readback. */
export function MemberAddition({
  realmLabel,
  selected,
  disclosed,
  address,
  current,
  sameSelection,
  addMember,
  refreshSelected,
}: {
  realmLabel: string;
  selected: Selected;
  disclosed: boolean;
  address: MemberSelectionAddress;
  current: () => boolean;
  sameSelection: () => boolean;
  addMember?: RealmMembersSource['addMember'];
  refreshSelected: (intent: MemberAdditionIntent) => Promise<MemberSelectionRead | null>;
}) {
  const id = useId();
  const [state, setState] = useState<State>({ kind: 'idle' });
  useMemberRefreshBlock('intent' in state);
  const stateNow = useRef<State>(state);
  stateNow.current = state;
  const intentNow = useRef<MemberAdditionIntent | null>(null);
  const sequence = useRef(0);
  const working = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const focusResult = useRef(false);

  useLayoutEffect(() => {
    if (state.kind === 'review') confirm.current?.focus();
    else if (focusResult.current && ['uncertain', 'pending', 'rejected', 'complete'].includes(state.kind)) {
      focusResult.current = false;
      status.current?.focus();
    }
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
      working.current = false;
      intentNow.current = null;
    },
    undefined,
  );

  function startReview() {
    if (!current() || selected.membership !== 'none' || selected.advice.add !== 'available' || !addMember) return;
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
    if (!current() || !addMember || working.current || intentNow.current !== intent) return;
    const operation = ++sequence.current;
    working.current = true;
    setState({ kind: 'submitting', intent });
    let result: MemberAdditionResult;
    try {
      result = await addMember(intent);
    } catch {
      result = { kind: 'unknown' };
    }
    if (!current() || sequence.current !== operation || intentNow.current !== intent) return;
    working.current = false;
    focusResult.current = true;
    setState(
      result.kind === 'accepted'
        ? { kind: 'pending', intent }
        : result.kind === 'unknown'
          ? { kind: 'uncertain', intent }
          : { kind: 'rejected' },
    );
  }

  async function checkStatus(intent: MemberAdditionIntent) {
    if (!current() || working.current || intentNow.current !== intent) return;
    const operation = ++sequence.current;
    working.current = true;
    setState({ kind: 'checking', intent });
    try {
      const read = await refreshSelected(intent);
      if (!sameSelection() || sequence.current !== operation || intentNow.current !== intent) return;
      if (!current()) {
        working.current = false;
        if (read?.kind === 'ready' && read.membership === 'current') return;
        focusResult.current = true;
        setState({ kind: 'pending', intent });
        return;
      }
      const complete =
        read?.kind === 'ready' &&
        read.realmId === intent.realmId &&
        read.authority === intent.authority &&
        read.identity.accountId === intent.accountId &&
        read.membership === 'current' &&
        typeof read.membershipInterval === 'string' &&
        read.membershipInterval.length > 0;
      working.current = false;
      focusResult.current = true;
      setState(complete ? { kind: 'complete' } : { kind: 'pending', intent });
    } catch {
      if (!sameSelection() || sequence.current !== operation || intentNow.current !== intent) return;
      working.current = false;
      focusResult.current = true;
      setState({ kind: 'pending', intent });
    }
  }

  function cancelReview() {
    if (state.kind !== 'review' || !current()) return;
    intentNow.current = null;
    setState({ kind: 'idle' });
    queueMicrotask(() => {
      if (current() && trigger.current?.isConnected) trigger.current.focus();
    });
  }

  const workPending = state.kind === 'pending' || state.kind === 'checking';
  if (!disclosed)
    return workPending ? (
      <p ref={status} role="status" tabIndex={-1} className="font-medium">
        {m.realm_members_add_pending()}
      </p>
    ) : null;
  if (selected.membership === 'current') return null;
  if (selected.membership !== 'none' && !workPending) return null;
  if (selected.membership === 'none' && selected.advice.add === 'unavailable' && !workPending) return null;
  if (selected.membership === 'none' && selected.advice.add === 'unknown' && !workPending)
    return (
      <p role="status" className="text-sm">
        {m.realm_members_actions_unavailable()}
      </p>
    );
  if (!addMember && !workPending) return null;

  const intent = 'intent' in state ? state.intent : null;
  return (
    <ManagementReview
      title={m.realm_members_add_member()}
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
                className="h-auto min-h-7 max-w-full whitespace-normal text-start"
                disabled={!current()}
                onClick={() => {
                  focusResult.current = true;
                  void submit(intent);
                }}
              >
                {m.realm_members_add_member()}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-auto min-h-7 max-w-full whitespace-normal text-start"
                disabled={!current()}
                onClick={cancelReview}
              >
                {m.realm_bans_cancel()}
              </Button>
            </>
          ) : null}
          {state.kind === 'idle' || state.kind === 'rejected' ? (
            <Button
              ref={trigger}
              type="button"
              variant="outline"
              className="h-auto min-h-7 max-w-full whitespace-normal text-start"
              disabled={!current()}
              onClick={startReview}
            >
              {m.realm_members_add_member()}
            </Button>
          ) : null}
          {state.kind === 'uncertain' && intent ? (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-7 max-w-full whitespace-normal text-start"
              disabled={!current()}
              onClick={() => void submit(intent)}
            >
              {m.realm_members_retry_command()}
            </Button>
          ) : null}
          {(state.kind === 'pending' || state.kind === 'checking') && intent ? (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-7 max-w-full whitespace-normal text-start"
              disabled={state.kind === 'checking' || !current()}
              onClick={() => void checkStatus(intent)}
            >
              {m.realm_members_check_status()}
            </Button>
          ) : null}
        </>
      }
    >
      <h3 id={`${id}-add`} className={state.kind === 'idle' ? 'sr-only' : 'text-base font-semibold leading-6'}>
        {m.realm_members_add_member()}
      </h3>
      {state.kind === 'review' && intent ? (
        <>
          <p>{m.realm_members_add_review({ account: selected.identity.label, realm: realmLabel })}</p>
          <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
            <ManagementField label={m.realm_bans_details_account()}>
              <ManagementReference>{selected.identity.accountId}</ManagementReference>
            </ManagementField>
            <ManagementField label={m.realm_review_realm()}>
              <bdi>{realmLabel}</bdi>
              <br />
              <ManagementReference>{intent.realmId}</ManagementReference>
            </ManagementField>
          </dl>
        </>
      ) : null}
      {state.kind === 'submitting' ? <p role="status">{m.realm_members_loading()}</p> : null}
      {state.kind === 'uncertain' && intent ? (
        <p ref={status} role="status" tabIndex={-1} className="font-medium">
          {m.realm_members_unknown_command()}
        </p>
      ) : null}
      {(state.kind === 'pending' || state.kind === 'checking') && intent ? (
        <p ref={status} role="status" tabIndex={-1} className="font-medium">
          {state.kind === 'checking' ? m.realm_members_loading() : m.realm_members_add_pending()}
        </p>
      ) : null}
      {state.kind === 'rejected' ? (
        <p ref={status} role="alert" tabIndex={-1} className="font-medium">
          {m.realm_members_add_rejected()}
        </p>
      ) : null}
      {state.kind === 'complete' ? (
        <p ref={status} role="status" tabIndex={-1}>
          {m.realm_members_add_complete()}
        </p>
      ) : null}
    </ManagementReview>
  );
}
