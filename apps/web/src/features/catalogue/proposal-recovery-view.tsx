import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { useSettingsSessionOwner } from '../../settings/settings-session-owner';
import { candidateSession, useCatalogueLifetime } from '../../subject/candidate-lifetime';
import type { NativeOperationAvailability } from '../../subject/candidate-contract';
import { subjectHref } from '../../subject/subject-href';
import { changeOwnContribution, rereadOwnContribution } from './contribution-lifecycle-actions';
import { ContributionLifecycle } from './contribution-lifecycle-view';
import type { ContributionAddress, ContributionAvailability, ContributionTransport } from './contribution-lifecycle';
import { factsPublicIntentFits } from './facts-public-visit';
import { loadProfileCorrectionActions } from './profile-correction-actions';
import { correctionInspectionAvailability } from './statement-editor';
import { readOwnWithdrawnProposals } from './proposal-recovery-actions';
import type { ProposalRecoveryRead, ProposalRecoveryRequest, WithdrawnProposal } from './proposal-recovery';

type ListRead =
  | { kind: 'idle' }
  | { kind: 'pending'; request: ProposalRecoveryRequest }
  | { kind: 'observed'; request: ProposalRecoveryRequest; result: ProposalRecoveryRead };

const unavailableContribution = { subject: 'unavailable', candidate: 'unconfirmed', selected: null } as const;
type OwnAccount = { accountId: string; csrfToken: string | null; locale: string };
type LiveProposal = {
  address: ContributionAddress;
  selected: boolean;
  restored: boolean;
  inspection: NativeOperationAvailability | 'pending' | 'concealed';
};
const actionClass = 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere max-md:min-h-11 pointer-coarse:min-h-11';

/** Settings supplies the own-account entry. Every private read stays on that prepared browser observation. */
export const ProposalRecoverySettings = candidateSession(function ProposalRecoverySettings(props: OwnAccount) {
  const { accountId, csrfToken, locale } = props;
  const owner = useSettingsSessionOwner(csrfToken, accountId);
  const work = useCatalogueLifetime(JSON.stringify(['withdrawn-proposals', accountId, locale, csrfToken]));
  return <Recovery key={work.generation} {...props} owner={owner} work={work} />;
});

function Recovery({
  accountId,
  csrfToken,
  locale,
  owner,
  work,
}: OwnAccount & {
  owner: ReturnType<typeof useSettingsSessionOwner>;
  work: ReturnType<typeof useCatalogueLifetime>;
}) {
  const [read, setRead] = useState<ListRead>({ kind: 'idle' });
  const [selection, setSelection] = useState<ContributionAddress | null>(null);
  const [withdrawn, setWithdrawn] = useState(true);
  const [available, setAvailable] = useState<LiveProposal | null>(null);
  const latest = useRef<LiveProposal | null>(null);
  const rowHeading = useRef<HTMLHeadingElement>(null);
  const pending = useRef(false);
  const selected = useRef<ContributionAddress | null>(null);
  const currentRead = useRef(read);
  const session = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const o = { locale: locale as never };
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const credential = () =>
    work.reader === accountId && work.live() && owner?.subject === accountId && owner.credential() === csrfToken
      ? csrfToken
      : null;
  function setList(next: ListRead) {
    currentRead.current = next;
    setRead(next);
  }
  useLayoutEffect(() => {
    if (selection) rowHeading.current?.focus();
  }, [selection]);

  function clearReturn() {
    latest.current = null;
    setAvailable(null);
  }

  // Comparison permission is independent of the restore receipt. Never hold up settlement or retry for it.
  async function inspect(address: ContributionAddress, current: ContributionAvailability, restored: boolean) {
    const token = credential();
    if (
      !token ||
      selected.current !== address ||
      current.subject !== 'available' ||
      current.candidate !== 'available' ||
      typeof current.selected !== 'boolean'
    )
      return;
    const reading: LiveProposal = { address, selected: current.selected, restored, inspection: 'pending' };
    latest.current = reading;
    setAvailable(reading);
    let inspection: LiveProposal['inspection'];
    try {
      const actions = await loadProfileCorrectionActions({
        data: { id: address.id, expectedReader: accountId },
        headers: { 'X-CSRF-Token': token },
      });
      inspection =
        actions.subject.state === 'not-requested' ||
        (actions.subject.state === 'unavailable' && actions.subject.reason === 'not-found')
          ? 'concealed'
          : correctionInspectionAvailability(actions);
    } catch {
      inspection = 'unavailable';
    }
    if (latest.current !== reading || selected.current !== address || credential() !== token) return;
    latest.current = { ...reading, inspection };
    setAvailable(latest.current);
  }

  async function load(request: ProposalRecoveryRequest = {}) {
    const token = credential();
    if (!token || pending.current || selected.current) return;
    pending.current = true;
    heading.current?.focus();
    setList({ kind: 'pending', request });
    try {
      let result: ProposalRecoveryRead;
      try {
        result = await readOwnWithdrawnProposals({
          data: { ...request, expectedReader: accountId },
          headers: { 'X-CSRF-Token': token },
        });
      } catch {
        result = { kind: 'unavailable' };
      }
      if (credential() !== token) return;
      if (result.kind === 'ready') session.current = result.session;
      if (result.kind === 'denied') session.current = undefined;
      setList({ kind: 'observed', request, result });
    } finally {
      pending.current = false;
    }
  }

  function open(proposal: WithdrawnProposal) {
    if (!credential() || pending.current || selected.current || currentRead.current !== read) return;
    const address = {
      id: proposal.subject,
      candidate: proposal.candidate,
      property: proposal.property,
      ...(session.current ? { session: session.current } : {}),
    };
    selected.current = address;
    setWithdrawn(true);
    setSelection(address);
  }

  function clearSelection(address: ContributionAddress) {
    if (selected.current !== address || !credential()) return false;
    clearReturn();
    selected.current = null;
    setSelection(null);
    return true;
  }

  function point(address: ContributionAddress): ContributionTransport {
    const live = () => (selected.current === address ? credential() : null);
    const matches = (input: ContributionAddress) =>
      input.id === address.id && input.candidate === address.candidate && input.property === address.property;
    return {
      async read(input) {
        const token = live();
        if (!token || !matches(input)) return unavailableContribution;
        clearReturn();
        const result = await rereadOwnContribution({
          data: { ...input, expectedReader: accountId },
          headers: { 'X-CSRF-Token': token },
        });
        if (live() !== token) return unavailableContribution;
        session.current = result.session ?? session.current;
        setWithdrawn(result.candidate === 'deleted');
        void inspect(address, result, false);
        return result;
      },
      async change(command) {
        const token = live();
        if (!token || !matches(command) || command.operation !== 'restore') return { ok: false, reason: 'denied' };
        clearReturn();
        const result = await changeOwnContribution({
          data: { ...command, expectedReader: accountId },
          headers: { 'X-CSRF-Token': token },
        });
        if (live() !== token) return { ok: false, reason: 'denied' };
        if (result.ok) {
          session.current = result.session ?? session.current;
          setWithdrawn(result.current.candidate === 'deleted');
          if (result.operation === 'restore') void inspect(address, result.current, true);
        } else if (result.reason === 'expired') setWithdrawn(false);
        return result;
      },
    };
  }

  function returnActions(proposal: WithdrawnProposal, reading: LiveProposal) {
    if (reading.inspection === 'pending') return <p role="status">{m.candidate_loading({}, o)}</p>;
    if (reading.inspection === 'concealed') return <p role="status">{m.rwproposalback_retry({}, o)}</p>;
    const subject = subjectHref({ id: proposal.subject, label: proposal.subjectLabel ?? '' }, locale).href;
    const query = new URLSearchParams({ reviewProperty: proposal.property, candidate: proposal.candidate });
    const review = `${subject}/edit?${query}`;
    const guard = (event: MouseEvent<HTMLAnchorElement>) => {
      if (latest.current !== reading || selected.current !== reading.address || !credential()) event.preventDefault();
    };
    return (
      <div className="min-w-0 space-y-2 text-sm">
        {!reading.selected && !reading.restored && <p>{m.contribution_unselected({}, o)}</p>}
        {reading.inspection === 'unavailable' && <p role="status">{m.rwproposalback_retry({}, o)}</p>}
        {reading.inspection === 'denied' && <p role="status">{m.rwproposalback_denied({}, o)}</p>}
        <div className="flex flex-wrap gap-2">
          {reading.inspection === 'allowed' && factsPublicIntentFits(review) && (
            <a href={review} onClick={guard} className={buttonVariants({ className: actionClass })}>
              {m.correction_review({}, o)}
            </a>
          )}
          <a href={subject} onClick={guard} className={buttonVariants({ variant: 'outline', className: actionClass })}>
            {m.rwproposalback_subject({}, o)}
          </a>
        </div>
      </div>
    );
  }

  if (!credential()) return null;
  const result = read.kind === 'observed' ? read.result : undefined;
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3 border-t border-border pt-4">
      <h2 ref={heading} id={headingId} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
        {m.proposal_recovery_title({}, o)}
      </h2>
      {read.kind === 'idle' && (
        <Button type="button" variant="outline" className={actionClass} onClick={() => void load()}>
          {m.proposal_recovery_find({}, o)}
        </Button>
      )}
      {read.kind === 'pending' && <p role="status">{m.contribution_loading({}, o)}</p>}
      {read.kind === 'observed' && result && result.kind !== 'ready' && (
        <>
          <p role="status">
            {result.kind === 'denied'
              ? m.proposal_recovery_denied({}, o)
              : result.kind === 'invalid'
                ? m.proposal_recovery_invalid({}, o)
                : m.proposal_recovery_unavailable({}, o)}
          </p>
          {result.kind === 'unavailable' && (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              onClick={() => currentRead.current === read && void load(read.request)}
            >
              {m.contribution_retry({}, o)}
            </Button>
          )}
          {result.kind !== 'denied' && read.request.cursor && (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              onClick={() => currentRead.current === read && void load()}
            >
              {m.settings_managed_first_page({}, o)}
            </Button>
          )}
        </>
      )}
      {read.kind === 'observed' && result?.kind === 'ready' && (
        <>
          {result.proposals.length === 0 && (
            <p role="status">
              {result.next ? m.proposal_recovery_empty_page({}, o) : m.proposal_recovery_empty({}, o)}
            </p>
          )}
          {result.proposals.length > 0 && (
            <ul className="min-w-0 divide-y">
              {result.proposals.map((proposal) => {
                const address = selection?.candidate === proposal.candidate ? selection : null;
                const live = available?.address === address ? available : null;
                const rowId = `${headingId}-${proposal.candidate}`;
                return (
                  <li key={proposal.candidate} className="min-w-0 space-y-3 py-3">
                    <h3
                      id={rowId}
                      ref={address ? rowHeading : undefined}
                      tabIndex={-1}
                      aria-describedby={`${rowId}-identity`}
                      className="scroll-mt-24 font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <bdi>{proposal.subjectLabel ?? proposal.subject}</bdi>
                    </h3>
                    <dl
                      id={`${rowId}-identity`}
                      className="grid min-w-0 grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm wrap-anywhere [&>dt]:text-muted-foreground"
                    >
                      <dt>{m.candidate_field({}, o)}</dt>
                      <dd className="font-medium" dir="auto">
                        {proposal.property}
                      </dd>
                      {proposal.subjectLabel && (
                        <>
                          <dt>{m.creator_editions_subject({}, o)}</dt>
                          <dd dir="ltr">{proposal.subject}</dd>
                        </>
                      )}
                      <dt>{m.rwproposalback_id({}, o)}</dt>
                      <dd dir="ltr">{proposal.candidate}</dd>
                      {(!address || withdrawn) && (
                        <>
                          <dt>{m.proposal_recovery_withdrawn({}, o)}</dt>
                          <dd>
                            <time dateTime={proposal.deletedAt}>{date.format(new Date(proposal.deletedAt))}</time>
                          </dd>
                          <dt>{m.proposal_recovery_deadline({}, o)}</dt>
                          <dd>
                            <time dateTime={proposal.purgeAfter}>{date.format(new Date(proposal.purgeAfter))}</time>
                          </dd>
                        </>
                      )}
                    </dl>
                    {address ? (
                      <ContributionLifecycle
                        address={address}
                        locale={locale}
                        restoreOnly
                        transport={point(address)}
                        onClear={() => {
                          if (clearSelection(address)) {
                            heading.current?.focus();
                            session.current = undefined;
                            setList({ kind: 'observed', request: read.request, result: { kind: 'denied' } });
                          }
                        }}
                        onClose={() => {
                          if (clearSelection(address))
                            void load({
                              ...(read.request.cursor ? { cursor: read.request.cursor } : {}),
                              ...(session.current ? { session: session.current } : {}),
                            });
                        }}
                      />
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        className={actionClass}
                        aria-describedby={`${rowId} ${rowId}-identity`}
                        disabled={selection !== null}
                        onClick={() => open(proposal)}
                      >
                        {m.proposal_recovery_review({}, o)}
                      </Button>
                    )}
                    {live && returnActions(proposal, live)}
                  </li>
                );
              })}
            </ul>
          )}
          {result.next && (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              disabled={selection !== null}
              onClick={() => {
                if (currentRead.current === read && result.next)
                  void load({ cursor: result.next, ...(result.session ? { session: result.session } : {}) });
              }}
            >
              {m.proposal_recovery_next({}, o)}
            </Button>
          )}
          {read.request.cursor && (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              disabled={selection !== null}
              onClick={() => {
                if (currentRead.current === read) void load(result.session ? { session: result.session } : {});
              }}
            >
              {m.settings_managed_first_page({}, o)}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
