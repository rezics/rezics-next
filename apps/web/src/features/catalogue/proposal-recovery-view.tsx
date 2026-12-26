import { fallbackFieldName } from './field-name';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ListRow } from '@rezics/ui/list-row';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { useSettingsSessionOwner } from '../../settings/settings-session-owner';
import { candidateSession, useCatalogueLifetime } from '../../subject/candidate-lifetime';
import type { NativeOperationAvailability } from '../../subject/candidate-contract';
import { subjectHref } from '../../subject/subject-href';
import { usePageVisitHost } from '../pages/visit-host-port';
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
const actionClass = 'ui-control';

type DirectoryVisit = OwnAccount & {
  owner: ReturnType<typeof useSettingsSessionOwner>;
  opened: RefObject<number | null>;
  region: RefObject<HTMLElement | null>;
};

function ReopenDirectory({ locale }: { locale: string }) {
  const o = { locale: locale as never };
  return (
    <>
      <p role="status">{m.rwdirectoryfix_unavailable({}, o)}</p>
      <a
        className={buttonVariants({ variant: 'outline', className: actionClass })}
        href={`/${encodeURIComponent(locale)}/my/withdrawn-proposals`}
      >
        {m.shell_client_reload({}, o)}
      </a>
    </>
  );
}

/** The visit outlives candidate boundary remounts. A replacement reader must reopen the page. */
export function ProposalRecoveryDirectory(props: OwnAccount) {
  const { accountId, csrfToken, locale } = props;
  const owner = useSettingsSessionOwner(csrfToken, accountId);
  const [entry] = useState(() => ({ accountId, csrfToken, locale, owner }));
  const opened = useRef<number | null>(null);
  const region = useRef<HTMLElement>(null);
  const sameVisit =
    entry.owner === owner && entry.accountId === accountId && entry.csrfToken === csrfToken && entry.locale === locale;
  return (
    <section
      ref={region}
      aria-label={m.proposal_recovery_title({}, { locale: locale as never })}
      tabIndex={-1}
      className="min-w-0 scroll-mt-24 space-y-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {sameVisit ? <DirectoryReader {...entry} opened={opened} region={region} /> : <ReopenDirectory locale={locale} />}
    </section>
  );
}

const DirectoryReader = candidateSession(function DirectoryReader(props: DirectoryVisit) {
  const { accountId, csrfToken, locale, owner, opened } = props;
  const work = useCatalogueLifetime(JSON.stringify(['withdrawn-proposals', accountId, locale, csrfToken]));
  const host = usePageVisitHost();
  const [mounted, setMounted] = useState(false);
  // The first render can see a populated query before either browser subscription is installed.
  useEffect(() => setMounted(true), []);
  if (!mounted) return <p role="status">{m.contribution_loading({}, { locale: locale as never })}</p>;
  if (
    !csrfToken ||
    owner?.subject !== accountId ||
    owner.credential() !== csrfToken ||
    host.captureBrowserObservation().reader !== accountId ||
    work.reader !== accountId ||
    !work.live() ||
    (opened.current !== null && opened.current !== work.generation)
  )
    return <ReopenDirectory locale={locale} />;
  return <Recovery key={work.generation} {...props} work={work} />;
});

function Recovery({
  accountId,
  csrfToken,
  locale,
  owner,
  opened,
  region,
  work,
}: DirectoryVisit & {
  work: ReturnType<typeof useCatalogueLifetime>;
}) {
  const [read, setRead] = useState<ListRead>({ kind: 'idle' });
  const [selection, setSelection] = useState<ContributionAddress | null>(null);
  const [withdrawn, setWithdrawn] = useState(true);
  const [available, setAvailable] = useState<LiveProposal | null>(null);
  const latest = useRef<LiveProposal | null>(null);
  const rowHeading = useRef<HTMLHeadingElement>(null);
  const returnRow = useRef<WithdrawnProposal | null>(null);
  const pending = useRef(false);
  const selected = useRef<ContributionAddress | null>(null);
  const currentRead = useRef(read);
  const session = useRef<string | undefined>(undefined);
  const headingId = useId();
  const o = { locale: locale as never };
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const credential = useCallback(
    () =>
      work.reader === accountId && work.live() && owner?.subject === accountId && owner.credential() === csrfToken
        ? csrfToken
        : null,
    [accountId, csrfToken, owner, work],
  );
  const setList = useCallback((next: ListRead) => {
    currentRead.current = next;
    setRead(next);
  }, []);
  useLayoutEffect(() => {
    if (selection) rowHeading.current?.focus();
  }, [selection]);
  useLayoutEffect(() => {
    const previous = returnRow.current;
    if (!previous || read.kind !== 'observed') return;
    returnRow.current = null;
    const panel = region.current;
    if (!panel || panel.ownerDocument.activeElement !== panel || !credential() || read.result.kind !== 'ready') return;
    const sameRow = read.result.proposals.some(
      (row) =>
        row.candidate === previous.candidate &&
        row.subject === previous.subject &&
        row.property === previous.property &&
        row.deletedAt === previous.deletedAt,
    );
    if (sameRow) panel.ownerDocument.getElementById(`${headingId}-${previous.candidate}-review`)?.focus();
  }, [credential, headingId, read, region]);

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

  const load = useCallback(
    async (request: ProposalRecoveryRequest = {}) => {
      const token = credential();
      if (!token || pending.current || selected.current) return;
      pending.current = true;
      if (currentRead.current.kind !== 'idle') region.current?.focus();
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
    },
    [accountId, credential, region, setList],
  );

  useEffect(() => {
    if (opened.current !== null || !credential()) return;
    opened.current = work.generation;
    void load();
  }, [credential, load, opened, work]);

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

  if (!credential()) return <ReopenDirectory locale={locale} />;
  const result = read.kind === 'observed' ? read.result : undefined;
  const candidates = result?.kind === 'ready' ? result.proposals.map((proposal) => proposal.candidate) : [];
  return (
    <>
      {read.kind !== 'observed' && <p role="status">{m.contribution_loading({}, o)}</p>}
      {read.kind === 'observed' && result && result.kind !== 'ready' && (
        <div className="flex flex-wrap gap-2">
          <p role="status" className="basis-full">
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
          {(result.kind === 'invalid' || (result.kind === 'unavailable' && read.request.cursor)) && (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              onClick={() => currentRead.current === read && void load()}
            >
              {m.settings_managed_first_page({}, o)}
            </Button>
          )}
        </div>
      )}
      {read.kind === 'observed' && result?.kind === 'ready' && (
        <>
          {result.proposals.length === 0 && (
            <p role="status">
              {result.next ? m.proposal_recovery_empty_page({}, o) : m.proposal_recovery_empty({}, o)}
            </p>
          )}
          {result.proposals.length > 0 && (
            <ul className="min-w-0 space-y-3">
              {result.proposals.map((proposal) => {
                const address = selection?.candidate === proposal.candidate ? selection : null;
                const live = available?.address === address ? available : null;
                const rowId = `${headingId}-${proposal.candidate}`;
                const showDates = !address || withdrawn;
                const field = fallbackFieldName(proposal.property, locale);
                const description = [`${rowId}-summary`, showDates && `${rowId}-times`].filter(Boolean).join(' ');
                return (
                  <ListRow
                    key={proposal.candidate}
                    className="grid min-w-0 gap-x-6 gap-y-3 py-3 wrap-anywhere md:grid-cols-[minmax(0,1fr)_minmax(0,40%)]"
                  >
                    <div className="min-w-0 space-y-1">
                      <h2
                        id={rowId}
                        ref={address ? rowHeading : undefined}
                        tabIndex={-1}
                        aria-describedby={description}
                        className="scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <bdi>{proposal.subjectLabel || m.subject_value_unlabelled({}, o)}</bdi>
                      </h2>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
                        <span id={`${rowId}-summary`} className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
                          <bdi>{field}</bdi>
                          <ResourceIdentifier
                            value={proposal.candidate}
                            peers={candidates}
                            label={m.rwproposalback_id({}, o)}
                            locale={locale}
                          />
                        </span>
                        <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
                          <dl className="min-w-0 space-y-3">
                            <IdentifierDetail
                              label={m.specialist_identity_subject_id({}, o)}
                              value={proposal.subject}
                              locale={locale}
                            />
                            <IdentifierDetail
                              label={m.candidate_field({}, o)}
                              value={proposal.property}
                              locale={locale}
                            />
                            <IdentifierDetail
                              label={m.rwproposalback_id({}, o)}
                              value={proposal.candidate}
                              locale={locale}
                            />
                          </dl>
                        </ResourceDetails>
                      </div>
                    </div>
                    {showDates && (
                      <dl
                        id={`${rowId}-times`}
                        className="grid min-w-0 grid-cols-[minmax(0,auto)_minmax(0,1fr)] content-start gap-x-3 gap-y-1 text-sm tabular-nums"
                      >
                        <dt className="font-medium">{m.proposal_recovery_deadline({}, o)}</dt>
                        <dd className="font-medium">
                          <time dateTime={proposal.purgeAfter}>{date.format(new Date(proposal.purgeAfter))}</time>
                        </dd>
                        <dt className="text-muted-foreground">{m.proposal_recovery_withdrawn({}, o)}</dt>
                        <dd className="text-muted-foreground">
                          <time dateTime={proposal.deletedAt}>{date.format(new Date(proposal.deletedAt))}</time>
                        </dd>
                      </dl>
                    )}
                    {address ? (
                      <div className="min-w-0 space-y-3 md:col-span-full">
                        <ContributionLifecycle
                          address={address}
                          locale={locale}
                          restoreOnly
                          subjectLabel={proposal.subjectLabel}
                          candidatePeers={candidates}
                          recoveryLinks={live && returnActions(proposal, live)}
                          transport={point(address)}
                          onClear={() => {
                            if (!clearSelection(address)) return;
                            region.current?.focus();
                            session.current = undefined;
                            setList({ kind: 'observed', request: read.request, result: { kind: 'denied' } });
                          }}
                          onClose={() => {
                            if (!clearSelection(address)) return;
                            returnRow.current = proposal;
                            void load({
                              ...(read.request.cursor ? { cursor: read.request.cursor } : {}),
                              ...(session.current ? { session: session.current } : {}),
                            });
                          }}
                        />
                      </div>
                    ) : (
                      <Button
                        id={`${rowId}-review`}
                        type="button"
                        variant="outline"
                        className={`${actionClass} scroll-mt-24 md:justify-self-start`}
                        aria-describedby={`${rowId} ${description}`}
                        disabled={selection !== null}
                        onClick={() => open(proposal)}
                      >
                        {m.proposal_recovery_review({}, o)}
                      </Button>
                    )}
                  </ListRow>
                );
              })}
            </ul>
          )}
          {(result.next || read.request.cursor) && (
            <div className="flex flex-wrap gap-2">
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
            </div>
          )}
        </>
      )}
    </>
  );
}
