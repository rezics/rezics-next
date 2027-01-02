import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { type SetUncertain, useUncertainMembership } from './standing';
import { memberDepartureMessages, useMemberRefreshBlock } from './selected-account';
import { m } from '../../paraglide/messages.js';
import { MemberReviewTarget, ManagementReview } from './management-ui';
import type { MemberRemovalIntent, MemberRemovalResult, MemberSelectionAddress, MemberSelectionRead } from './source';

type Selected = Extract<MemberSelectionRead, { kind: 'ready' }>;
type State = { kind: 'idle' | 'rejected' } | { kind: 'review' | 'submitting' | 'unknown'; intent: MemberRemovalIntent };

export function MemberRemoval({
  setUncertain,
  address,
  selected,
  realmLabel,
  submit,
}: {
  setUncertain: SetUncertain;
  address: MemberSelectionAddress;
  selected: Selected;
  realmLabel: string;
  submit: (intent: MemberRemovalIntent) => Promise<MemberRemovalResult | null>;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const review = state.kind === 'review' || state.kind === 'submitting' || state.kind === 'unknown';
  useUncertainMembership(state.kind === 'unknown' ? address : null, setUncertain);
  useMemberRefreshBlock(review);
  const unresolved = state.kind === 'submitting' || state.kind === 'unknown';
  useAuthoringDeparture(
    unresolved,
    unresolved,
    JSON.stringify([address, state.kind]),
    undefined,
    undefined,
    undefined,
    memberDepartureMessages(),
  );
  useLayoutEffect(() => {
    if (state.kind === 'review') heading.current?.focus();
    if (state.kind === 'idle' && restoreFocus.current) {
      restoreFocus.current = false;
      opener.current?.focus();
    }
  }, [state.kind]);

  function begin() {
    if (selected.membership !== 'current' || selected.advice.remove !== 'available') return;
    const intent = Object.freeze({
      realmId: address.realmId,
      accountId: address.accountId,
      episode: selected.membershipEpisode,
      authority: address.authority,
      idempotencyKey: crypto.randomUUID(),
    });
    setState({ kind: 'review', intent });
  }

  function cancel() {
    restoreFocus.current = true;
    setState({ kind: 'idle' });
  }

  async function confirm(intent: MemberRemovalIntent) {
    setState({ kind: 'submitting', intent });
    const result = await submit(intent);
    if (result?.kind === 'unknown') setState({ kind: 'unknown', intent });
    if (result?.kind === 'rejected') setState({ kind: 'rejected' });
    if (result === null) setState({ kind: 'idle' });
  }

  if (!review)
    return (
      <div className="space-y-3">
        <Button className="ui-control" ref={opener} variant="outline" onClick={begin}>
          {m.realm_members_remove()}
        </Button>
        {state.kind === 'rejected' ? <p role="alert">{m.realm_members_remove_rejected()}</p> : null}
      </div>
    );

  return (
    <ManagementReview
      title={m.realm_members_remove()}
      destructive
      aria-labelledby={headingId}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && state.kind === 'review') {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
      actions={
        state.kind === 'review' ? (
          <>
            <Button className="ui-control" variant="destructive" onClick={() => void confirm(state.intent)}>
              {m.realm_members_remove()}
            </Button>
            <Button className="ui-control" variant="outline" onClick={cancel}>
              {m.realm_bans_cancel()}
            </Button>
          </>
        ) : state.kind === 'unknown' ? (
          <Button className="ui-control" variant="outline" onClick={() => void confirm(state.intent)}>
            {m.realm_members_retry_command()}
          </Button>
        ) : null
      }
    >
      <h3 id={headingId} ref={heading} tabIndex={-1} className="text-base font-semibold">
        {m.realm_members_remove()}
      </h3>
      <p>{m.realm_members_remove_review()}</p>
      <MemberReviewTarget account={selected.identity} realmId={address.realmId} realmLabel={realmLabel} />
      {state.kind === 'submitting' ? <p role="status">{m.realm_members_loading()}</p> : null}
      {state.kind === 'unknown' ? <p role="alert">{m.realm_members_remove_uncertain()}</p> : null}
    </ManagementReview>
  );
}
