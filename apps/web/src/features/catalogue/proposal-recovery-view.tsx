import { Button } from '@rezics/ui/shadcn/button';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useSettingsSessionOwner } from '../../settings/settings-session-owner';
import { candidateSession, useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { changeOwnContribution, rereadOwnContribution } from './contribution-lifecycle-actions';
import { ContributionLifecycle } from './contribution-lifecycle-view';
import type { ContributionAddress, ContributionTransport } from './contribution-lifecycle';
import { readOwnWithdrawnProposals } from './proposal-recovery-actions';
import type { ProposalRecoveryRead, ProposalRecoveryRequest, WithdrawnProposal } from './proposal-recovery';

type ListRead =
  | { kind: 'idle' }
  | { kind: 'pending'; request: ProposalRecoveryRequest }
  | { kind: 'observed'; request: ProposalRecoveryRequest; result: ProposalRecoveryRead };

const unavailableContribution = { subject: 'unavailable', candidate: 'unconfirmed', selected: null } as const;
type OwnAccount = { accountId: string; csrfToken: string | null; locale: string };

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

  async function load(request: ProposalRecoveryRequest = {}) {
    const token = credential();
    if (!token || pending.current || selected.current) return;
    pending.current = true;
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
    setSelection(address);
  }

  function clearSelection(address: ContributionAddress) {
    if (selected.current !== address || !credential()) return false;
    selected.current = null;
    setSelection(null);
    heading.current?.focus();
    return true;
  }

  function point(address: ContributionAddress): ContributionTransport {
    const live = () => (selected.current === address ? credential() : null);
    return {
      async read(input) {
        const token = live();
        if (!token) return unavailableContribution;
        const result = await rereadOwnContribution({
          data: { ...input, expectedReader: accountId },
          headers: { 'X-CSRF-Token': token },
        });
        if (live() !== token) return unavailableContribution;
        session.current = result.session ?? session.current;
        return result;
      },
      async change(command) {
        const token = live();
        if (!token || command.operation !== 'restore') return { ok: false, reason: 'denied' };
        const result = await changeOwnContribution({
          data: { ...command, expectedReader: accountId },
          headers: { 'X-CSRF-Token': token },
        });
        if (live() !== token) return { ok: false, reason: 'denied' };
        if (result.ok) session.current = result.session ?? session.current;
        return result;
      },
    };
  }

  if (!credential()) return null;
  const result = read.kind === 'observed' ? read.result : undefined;
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3 border-t border-border pt-4">
      <h2 ref={heading} id={headingId} tabIndex={-1} className="text-lg font-semibold">
        {m.proposal_recovery_title({}, o)}
      </h2>
      {read.kind === 'idle' && (
        <Button type="button" variant="outline" onClick={() => void load()}>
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
              onClick={() => currentRead.current === read && void load(read.request)}
            >
              {m.contribution_retry({}, o)}
            </Button>
          )}
          {result.kind !== 'denied' && read.request.cursor && (
            <Button type="button" variant="outline" onClick={() => currentRead.current === read && void load()}>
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
                return (
                  <li key={proposal.candidate} className="min-w-0 space-y-3 py-3">
                    <dl className="grid gap-x-5 gap-y-1 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
                      <dt>{m.creator_editions_subject({}, o)}</dt>
                      <dd className="min-w-0 wrap-anywhere">
                        {proposal.subjectLabel ? (
                          <>
                            <span className="block font-medium" dir="auto">
                              {proposal.subjectLabel}
                            </span>
                            <span className="block text-xs text-muted-foreground">{proposal.subject}</span>
                          </>
                        ) : (
                          proposal.subject
                        )}
                      </dd>
                      <dt>{m.catalogue_statement_id({}, o)}</dt>
                      <dd className="wrap-anywhere">
                        {proposal.candidate} · {proposal.property}
                      </dd>
                      <dt>{m.proposal_recovery_withdrawn({}, o)}</dt>
                      <dd>
                        <time dateTime={proposal.deletedAt}>{date.format(new Date(proposal.deletedAt))}</time>
                      </dd>
                      <dt>{m.proposal_recovery_deadline({}, o)}</dt>
                      <dd>
                        <time dateTime={proposal.purgeAfter}>{date.format(new Date(proposal.purgeAfter))}</time>
                      </dd>
                    </dl>
                    {address ? (
                      <ContributionLifecycle
                        address={address}
                        locale={locale}
                        restoreOnly
                        transport={point(address)}
                        onClear={() => {
                          if (clearSelection(address)) {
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
                        disabled={selection !== null}
                        onClick={() => open(proposal)}
                      >
                        {m.proposal_recovery_review({}, o)}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {result.next && (
            <Button
              type="button"
              variant="outline"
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
