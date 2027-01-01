import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { usePublicationChecks } from '../use-publication-checks';
import type { RealmMembersVisit } from '../members/visit';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../../search/visited-pages';
import { ManagementNotice, ManagementReview, ManagementRow, MemberReviewTarget } from '../members/management-ui';
import { InvitationLink } from './invite';
import {
  AdmissionExpiry,
  DecisionFeedback,
  useAdmissionCommand,
  useAdmissionRead,
  type AdmissionOwner,
} from './operation';
import type { AdmissionItem } from './source';

type Props = { owner: AdmissionOwner; checkMembership: RealmMembersVisit['checkApproval'] };
type Decision = 'approve' | 'reject' | 'revoke';

export function PendingAdmissions(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <NativeDisclosure label={m.realm_entry_queue()} onToggle={(event) => setOpen(event.currentTarget.open)}>
      {open && <Queue {...props} />}
    </NativeDisclosure>
  );
}

function identity(item: AdmissionItem) {
  const reference = item.identity?.handle ? '@' + item.identity.handle : item.accountId;
  const label = item.identity?.displayName || (item.identity?.handle ? reference : m.realm_bans_details_account());
  return { reference, label, accountId: item.accountId };
}

function ApprovalStatus({ owner, checkMembership, accountId }: Props & { accountId: string }) {
  const [receipt] = useState({});
  const { observed, refresh } = useAdmissionRead(owner, accountId, async (signal) => ({
    kind: 'ready',
    value: await checkMembership(accountId, signal),
  }));
  const status = observed?.kind === 'ready' ? observed.value : null;
  const checking = usePublicationChecks(receipt, status === 'pending', refresh);
  if (!observed || checking) return <p role="status">{m.realm_members_loading()}</p>;
  if (status === 'current') return <p role="status">{m.realm_members_current()}</p>;
  return (
    <>
      <p role="status">{status === 'pending' ? m.realm_members_pending() : m.realm_membership_unavailable()}</p>
      <Button type="button" variant="outline" className="ui-control text-start" onClick={refresh}>
        {m.realm_members_check_status()}
      </Button>
    </>
  );
}

function Queue({ owner, checkMembership }: Props) {
  const { realmId, source } = owner;
  const [cursor, setCursor] = useState<string | undefined>();
  const [trail, setTrail] = useState(() => startTrail(undefined));
  const [review, setReview] = useState<{ item: AdmissionItem; action: Decision } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const { observed, refresh } = useAdmissionRead(owner, cursor ?? null, (signal) =>
    source.queue(realmId, cursor ?? null, signal),
  );
  const page = observed?.kind === 'ready' ? observed.value : null;
  const firstPage = () => {
    setReview(null);
    setCursor(undefined);
    setTrail(startTrail(undefined));
    refresh();
  };
  const command = useAdmissionCommand(
    owner,
    (outcome) => {
      if (outcome.kind !== 'uncertain') return firstPage();
      setReview(null);
      refresh();
    },
    (intent) => {
      if (!observed) return 'waiting';
      if (observed.kind === 'denied') return 'changed';
      // Absence on one page says nothing about the rest of a paged queue.
      if (!page || cursor || page.next || !('id' in intent && 'accountId' in intent)) return 'unknown';
      return page.items.some((item) => item.id === intent.id && item.accountId === intent.accountId)
        ? 'unknown'
        : 'changed';
    },
  );
  const refreshAfterDiscard = () => {
    if (!page) firstPage();
  };
  const saved = command.state?.result.kind === 'saved' ? command.state.intent.body : null;
  const labels = { approve: m.realm_entry_approve(), reject: m.realm_entry_reject(), revoke: m.realm_entry_revoke() };
  const blocked = !!review || command.locked;
  const { pending, cycle } = useSparseNavigation({
    cursor: cursor ?? null,
    next: !blocked && page && !page.items.length ? page.next : null,
    prior: trail.prior,
    replace: (target) => {
      if (owner.current()) setCursor(target);
    },
  });
  const reviewing = review && page?.items.includes(review.item) ? review : null;
  useEffect(() => {
    if (reviewing && !command.locked) {
      confirm.current?.focus({ preventScroll: true });
      confirm.current?.scrollIntoView({ block: 'nearest' });
    } else if (document.activeElement === document.body && (command.state || cursor)) heading.current?.focus();
  }, [reviewing, command.state, cursor]);
  const cancel = () => {
    if (command.locked) return;
    setReview(null);
    queueMicrotask(() => trigger.current?.focus());
  };
  if (!owner.current()) return null;
  return (
    <section className="space-y-3 py-2 text-sm [overflow-wrap:anywhere]" aria-label={m.realm_entry_queue()}>
      <div
        tabIndex={-1}
        ref={heading}
        hidden={!!reviewing}
        className="flex flex-wrap items-center justify-between gap-2 hidden:hidden"
      >
        <p className="min-w-0 max-w-prose flex-1 basis-60">
          {page?.joinPolicy === 'open'
            ? m.realm_policy_open()
            : page?.joinPolicy === 'closed'
              ? m.realm_policy_closed()
              : m.realm_entry_queue_hint()}
        </p>
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          disabled={blocked || !observed || pending}
          onClick={() => {
            command.clear();
            firstPage();
          }}
        >
          {m.managed_refresh()}
        </Button>
      </div>
      {saved && 'accountId' in saved && observed?.kind !== 'denied' && (
        <ManagementNotice>
          <p>
            {saved.action === 'approve'
              ? m.realm_entry_approved()
              : saved.action === 'reject'
                ? m.realm_entry_rejected()
                : m.realm_entry_revoked()}
          </p>
          <ResourceIdentifier label={m.realm_bans_details_account()} value={saved.accountId} />
          {saved.action === 'approve' && (
            <ApprovalStatus
              key={command.state?.intent.key}
              owner={owner}
              accountId={saved.accountId}
              checkMembership={checkMembership}
            />
          )}
        </ManagementNotice>
      )}
      {!reviewing && <DecisionFeedback command={command} onRefresh={refreshAfterDiscard} />}
      {!observed || pending ? (
        <p role="status">{m.realm_members_loading()}</p>
      ) : !page ? (
        <p role="alert">{observed.kind === 'denied' ? m.realm_members_denied() : m.realm_entry_changed()}</p>
      ) : cycle ? (
        <p role="alert">{m.realm_entry_changed()}</p>
      ) : !page.items.length && !page.next ? (
        <p role="status">{m.realm_entry_empty()}</p>
      ) : (
        <ul className="min-w-0">
          {page.items.map((item) => {
            const account = identity(item);
            const request = item.kind === 'request';
            const active = reviewing?.item === item;
            const choose = (action: Decision, button: HTMLButtonElement) => {
              if (blocked || !owner.current()) return;
              trigger.current = button;
              command.clear();
              setReview({ item, action });
            };
            return (
              <ManagementRow
                key={item.id}
                title={
                  <>
                    <bdi>{account.label}</bdi>{' '}
                    {item.identity?.handle ? (
                      account.reference !== account.label && (
                        <bdi className="font-normal text-muted-foreground">{account.reference}</bdi>
                      )
                    ) : (
                      <ResourceIdentifier label={m.realm_bans_details_account()} value={item.accountId} />
                    )}
                  </>
                }
                metadata={
                  <>
                    <p>
                      {request ? m.realm_entry_application() : m.realm_entry_invitation()} ·{' '}
                      <AdmissionExpiry date={item.expiresAt} />
                    </p>
                    {item.message && (
                      <p dir="auto" className="whitespace-pre-wrap leading-6">
                        {item.message}
                      </p>
                    )}
                  </>
                }
                actions={
                  item.accountId === source.reader ? (
                    <p>{m.realm_entry_other_manager()}</p>
                  ) : (
                    <div className={active ? 'hidden' : 'flex min-w-0 flex-wrap gap-2'}>
                      {request ? (
                        <>
                          <Button
                            type="button"
                            className="ui-control"
                            disabled={blocked}
                            onClick={(event) => choose('approve', event.currentTarget)}
                          >
                            {labels.approve}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="ui-control"
                            disabled={blocked}
                            onClick={(event) => choose('reject', event.currentTarget)}
                          >
                            {labels.reject}
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control text-start"
                          disabled={blocked}
                          onClick={(event) => choose('revoke', event.currentTarget)}
                        >
                          {labels.revoke}
                        </Button>
                      )}
                    </div>
                  )
                }
              >
                {active ? (
                  <ManagementReview
                    title={labels[reviewing.action]}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.stopPropagation();
                        event.preventDefault();
                        cancel();
                      }
                    }}
                    actions={
                      !command.locked && (
                        <>
                          <Button
                            ref={confirm}
                            type="button"
                            className="ui-control scroll-mt-20 scroll-mb-24"
                            onClick={() =>
                              command.send({ action: reviewing.action, id: item.id, accountId: item.accountId })
                            }
                          >
                            {m.container_lifecycle_confirm()}
                          </Button>
                          <Button type="button" variant="ghost" className="ui-control" onClick={cancel}>
                            {m.realm_bans_cancel()}
                          </Button>
                        </>
                      )
                    }
                  >
                    <p>
                      {reviewing.action === 'approve'
                        ? m.realm_members_add_review()
                        : reviewing.action === 'reject'
                          ? m.realm_entry_reject_hint()
                          : m.realm_entry_revoke_hint()}
                    </p>
                    <MemberReviewTarget account={account} realmId={realmId} realmLabel={page.title} />
                    <DecisionFeedback command={command} onRefresh={refreshAfterDiscard} />
                  </ManagementReview>
                ) : !request ? (
                  <InvitationLink realmId={realmId} />
                ) : null}
              </ManagementRow>
            );
          })}
        </ul>
      )}
      {page && !pending && (
        <VisitedPageNavigation
          current={cursor}
          offered={cycle ? null : page.next}
          trail={trail}
          busy={blocked}
          section={m.realm_entry_queue()}
          onSelect={(target, move) => {
            if (blocked || !owner.current()) return;
            setCursor(target);
            setTrail(advanceTrail(trail, cursor, target, move));
          }}
        />
      )}
    </section>
  );
}
