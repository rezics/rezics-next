import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { membershipDelays } from '../membership-progress';
import { identifierPreview, shortenIdentifier } from '@rezics/ui/short-identifier';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { parseRealmBanTarget } from '../realm-ban-target';
import { currentBanAccountKey } from '../realm-ban-current';
import { ResourceIdentifier } from '../../resource-identifier';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronRight, RefreshCw, Search } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { PageHeading } from '../../shell/page-heading';
import { GovernanceReturn, GovernanceLoading } from './governance-return';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { FormEvent } from 'react';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { MemberAddress } from './source';
import { RealmMembersVisit } from './visit';
import { boundedRealmMemberPage, type MemberIdentity, type RealmMembersSource } from './source';
import { PendingAdmissions } from '../admissions/queue';
import { MemberAddition } from './addition';
import { MemberRemoval } from './removal';
import { MemberRefreshBlocks, SelectedRealmMemberContext } from './selected-account';
import { RealmBansPanel } from '../realm-bans-panel';
import {
  ManagementField,
  ManagementIdentity,
  ManagementNotice,
  ManagementReference,
  MemberReferences,
} from './management-ui';

export type MembersCaller = {
  current: () => boolean;
  subscribe?: (listener: () => void) => () => void;
};
const standalone: MembersCaller = { current: () => true };

function MemberName({ identity }: { identity: MemberIdentity }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {identity.accountKind && (
        <AccountAvatar
          accountId={identity.accountId}
          organization={identity.accountKind === 'organization'}
          size="default"
        >
          {initials(identity.label)}
        </AccountAvatar>
      )}
      <bdi className="min-w-0 line-clamp-2">{identity.label}</bdi>
    </span>
  );
}

function Identity({ identity, peers }: { identity: MemberIdentity; peers: readonly string[] }) {
  return (
    <ManagementIdentity
      label={<bdi>{identity.label}</bdi>}
      reference={
        identity.reference === identity.accountId ? (
          <ResourceIdentifier label={m.realm_bans_details_account()} value={identity.accountId} peers={peers} />
        ) : identity.accountKind ? (
          '@' + identity.reference
        ) : (
          identity.reference
        )
      }
    />
  );
}

/** Renders one producer-backed page and one explicit selected observation at a time. */
export function RealmMembersPage(props: Parameters<typeof MembersView>[0]) {
  return (
    <AuthoringDepartureBoundary>
      <MembersView {...props} />
    </AuthoringDepartureBoundary>
  );
}

/** The accepted address or receipt keeps one finite budget across readback states. */
function usePublicationChecks(receipt: object | undefined, enabled: boolean, read: () => void) {
  const [turn, setTurn] = useState<{ receipt: object; count: number }>();
  const count = turn && turn.receipt === receipt ? turn.count : 0;
  const delay = receipt && enabled ? (membershipDelays[count + 1] ?? null) : null;
  useVisibleRead(receipt, delay, () => {
    if (!receipt) return;
    setTurn({ receipt, count: count + 1 });
    read();
  });
  return delay !== null;
}

function MembersView({
  realmId,
  source = boundedRealmMemberPage,
  caller = standalone,
  locale = getLocale(),
}: {
  realmId: string;
  source?: RealmMembersSource;
  caller?: MembersCaller;
  locale?: string;
}) {
  const visit = useMemo(
    () => new RealmMembersVisit(realmId, source, caller.current, caller.subscribe),
    [realmId, source, caller, locale],
  );
  const snapshot = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  // The old connection invalidates its operations in layout cleanup before the new visit connects.
  useLayoutEffect(() => visit.connect(), [visit]);
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const inspection = useRef<HTMLHeadingElement>(null);
  const lookupInput = useRef<HTMLInputElement>(null);
  const pendingNotice = useRef<HTMLParagraphElement>(null);
  const removalNotice = useRef<HTMLDivElement>(null);
  const [lookup, setLookup] = useState({ visit, value: '', error: '' });
  if (lookup.visit !== visit) setLookup({ visit, value: '', error: '' });
  const lookupRequest = useRef<AbortController | null>(null);
  const [finding, setFinding] = useState(false);
  useLayoutEffect(() => {
    setFinding(false);
    return () => lookupRequest.current?.abort();
  }, [snapshot]);
  useLoadingFeedback(Boolean(snapshot.moving));
  const rowButtons = useRef(new Map<string, HTMLButtonElement>());
  const returnFocus = useRef<{
    visit: RealmMembersVisit;
    accountId: string;
    entered: boolean;
    from: Element | null;
  } | null>(null);
  const movementFocus = useRef<{ visit: RealmMembersVisit; address: MemberAddress; from: Element | null } | null>(null);
  const [refreshBlocks, setRefreshBlocks] = useState(0);
  const readbackFocus = useRef<RealmMembersVisit | null>(null);
  const selectedAddress = snapshot.selection?.address;
  const lastFocused = useRef<typeof selectedAddress>(undefined);
  useLayoutEffect(() => {
    if (!selectedAddress || lastFocused.current === selectedAddress || !visit.isCurrent()) return;
    lastFocused.current = selectedAddress;
    inspection.current?.focus();
  }, [selectedAddress, visit]);
  useLayoutEffect(() => {
    const owner = readbackFocus.current;
    if (!owner || (owner === visit && snapshot.selection?.read.kind === 'loading')) return;
    readbackFocus.current = null;
    if (owner === visit && visit.isCurrent() && document.activeElement === document.body) {
      (snapshot.selection ? inspection : heading).current?.focus();
    }
  }, [snapshot, visit]);
  useLayoutEffect(() => {
    const request = returnFocus.current;
    if (!request || snapshot.selection || snapshot.read.kind === 'loading') return;
    returnFocus.current = null;
    if (
      request.visit !== visit ||
      !visit.isCurrent() ||
      (document.activeElement !== request.from && document.activeElement !== document.body)
    )
      return;
    const button = visit.hasRow(request.accountId) ? rowButtons.current.get(request.accountId) : null;
    if (button?.isConnected) button.focus();
    else if (request.entered && lookupInput.current) lookupInput.current.focus();
    else heading.current?.focus();
  }, [snapshot, visit, caller]);

  useLayoutEffect(() => {
    const request = movementFocus.current;
    if (!request) return;
    if (request.visit !== visit || snapshot.read.kind === 'retired') {
      movementFocus.current = null;
      return;
    }
    if (snapshot.moving || snapshot.read.kind === 'loading') return;
    movementFocus.current = null;
    if (
      snapshot.read.kind !== 'ready' ||
      snapshot.address.realmId !== request.address.realmId ||
      !visit.isAcceptedAddress(snapshot.address) ||
      (document.activeElement !== request.from && document.activeElement !== document.body)
    )
      return;
    heading.current?.focus();
  }, [snapshot, visit]);

  const departure = useAuthoringDeparture(false, false, realmId);
  function close() {
    const selection = snapshot.selection;
    if (refreshBlocks)
      departure.requestNavigation(() => {
        if (visit.isCurrent() && visit.snapshot().selection === selection) closeSelection();
      });
    else closeSelection();
  }

  function closeSelection() {
    readbackFocus.current = null;
    const address = snapshot.selection?.address;
    if (address)
      returnFocus.current = {
        visit,
        accountId: address.accountId,
        entered: address.membershipInterval === undefined,
        from: document.activeElement,
      };
    visit.closeSelection();
    lastFocused.current = undefined;
  }

  function movePage(address: MemberAddress | null, move: () => Promise<unknown>) {
    if (snapshot.moving || checkingRemoval || !address || !visit.isCurrent()) return;
    movementFocus.current = { visit, address, from: document.activeElement };
    void move();
  }

  const { read, selection, removal, addition } = snapshot;
  const peers = useMemo(
    () =>
      read.kind === 'ready'
        ? read.page.rows.flatMap((row) =>
            row.kind === 'disclosed' && row.identity.reference === row.identity.accountId
              ? [row.identity.accountId]
              : [],
          )
        : [],
    [read],
  );
  const checkingRemoval = removal?.kind === 'accepted' && removal.status === 'checking';
  useLayoutEffect(() => {
    // A completed check removes the focused button without changing the workflow ID.
    if (removal && !checkingRemoval && document.activeElement === document.body && visit.isCurrent())
      removalNotice.current?.focus();
  }, [removal, checkingRemoval, visit]);
  const selected = selection?.read;
  const pendingAddition =
    addition &&
    selection?.address.accountId === addition.accountId &&
    selection.address.authority === addition.authority;
  useLayoutEffect(() => {
    if (!visit.isCurrent() || document.activeElement !== document.body) return;
    if (addition && pendingNotice.current) pendingNotice.current.focus();
    else if (selection && selected?.kind !== 'ready') inspection.current?.focus();
    else if (read.kind === 'denied') heading.current?.focus();
  }, [addition, read.kind, selection, selected, visit]);
  const checkFailed = pendingAddition && (selected?.kind === 'failed' || selected?.kind === 'unavailable');
  const canRemove = Boolean(
    source.removeMember &&
    selected?.kind === 'ready' &&
    selected.membership === 'current' &&
    selected.advice.remove === 'available',
  );
  const refreshBlocked =
    refreshBlocks > 0 || snapshot.removing || (removal?.kind === 'accepted' && removal.status !== 'ended');

  const adding = usePublicationChecks(
    addition,
    !!addition &&
      selection?.address === addition &&
      (selected?.kind === 'preparing' ||
        (selected?.kind === 'ready' && (selected.membership === 'none' || selected.membership === 'pending'))) &&
      !refreshBlocked,
    () => {
      if (!visit.isCurrent() || visit.snapshot() !== snapshot) return;
      readbackFocus.current = visit;
      if (selected?.kind === 'preparing') void visit.retrySelected();
      else void visit.refreshSelected();
    },
  );
  const removing = usePublicationChecks(
    removal?.kind === 'accepted' ? removal.receipt : undefined,
    removal?.kind === 'accepted' &&
      removal.status === 'pending' &&
      !selection &&
      !snapshot.moving &&
      read.kind === 'ready' &&
      read.page.authority === removal.authority,
    () => {
      if (visit.isCurrent() && visit.snapshot() === snapshot) void visit.checkRemoval();
    },
  );

  function readAccountAgain() {
    if (!selection || !visit.isCurrent() || visit.snapshot().selection !== selection) return;
    if (selected?.kind === 'ready' && refreshBlocked) return;
    // The activating button disappears during the read. Keep Back and Retry in reach.
    readbackFocus.current = visit;
    inspection.current?.focus();
    if (selected?.kind === 'ready') void visit.refreshSelected();
    else void visit.retrySelected();
  }

  const selectedMember = useMemo(() => {
    if (read.kind !== 'ready' || !selection || selected?.kind !== 'ready') return null;
    const address = selection.address;
    const value = Object.freeze({
      realmId: address.realmId,
      realmLabel: read.page.realm.label,
      accountId: selected.identity.accountId,
      ...(selected.identity.accountKind ? { accountKind: selected.identity.accountKind } : {}),
      reference: selected.identity.reference,
      preview:
        selected.identity.reference === selected.identity.accountId
          ? identifierPreview(selected.identity.accountId, peers)
          : undefined,
      label: selected.identity.label,
      membershipInterval: selected.membershipInterval,
      authority: address.authority,
      advice: { ban: selected.advice.ban, unban: selected.advice.unban },
      current: () => {
        if (!visit.isCurrent()) return false;
        const current = visit.snapshot();
        const currentSelection = current.selection;
        return (
          current.read.kind === 'ready' &&
          currentSelection?.read.kind === 'ready' &&
          currentSelection.address.realmId === address.realmId &&
          currentSelection.address.accountId === address.accountId &&
          currentSelection.address.authority === address.authority &&
          (address.membershipInterval === undefined ||
            currentSelection.address.membershipInterval === address.membershipInterval) &&
          currentSelection.read.identity.accountId === selected.identity.accountId &&
          currentSelection.read.identity.reference === selected.identity.reference &&
          currentSelection.read.identity.label === selected.identity.label &&
          currentSelection.read.membershipInterval === selected.membershipInterval &&
          currentSelection.read.membershipEpisode === selected.membershipEpisode &&
          currentSelection.read.membership === selected.membership &&
          currentSelection.read.advice.add === selected.advice.add &&
          currentSelection.read.advice.ban === selected.advice.ban &&
          currentSelection.read.advice.unban === selected.advice.unban
        );
      },
      subscribe: visit.subscribe,
    });
    return value;
  }, [read, selection, selected, visit, peers]);

  async function inspectAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (snapshot.moving || finding || !visit.isCurrent()) return;
    let accountId = currentBanAccountKey(lookup.value);
    if (!accountId) {
      const handle = parseRealmBanTarget(lookup.value, window.location.origin);
      if (!handle || !source.findAccountId) {
        setLookup({ ...lookup, error: m.realm_members_invalid_account_id() });
        event.currentTarget.querySelector('input')?.focus();
        return;
      }
      const request = new AbortController();
      lookupRequest.current?.abort();
      lookupRequest.current = request;
      setFinding(true);
      setLookup({ ...lookup, error: '' });
      try {
        accountId = currentBanAccountKey((await source.findAccountId(handle, request.signal)) ?? '');
      } catch {
        accountId = null;
      }
      if (request.signal.aborted || !visit.isCurrent() || visit.snapshot() !== snapshot) return;
      setFinding(false);
      if (!accountId) {
        setLookup({ ...lookup, error: m.realm_bans_target_unavailable() });
        return;
      }
    }
    setLookup({ visit, value: '', error: '' });
    void visit.inspectAccount(accountId);
  }

  return (
    <article className="mx-auto w-full min-w-0 max-w-4xl space-y-5 px-4 py-4 text-foreground [overflow-wrap:anywhere] sm:px-6 sm:py-6">
      <header className="space-y-2">
        <GovernanceReturn realmId={realmId} section={read.kind === 'ready' ? 'community' : undefined} />
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
          <PageHeading
            id={id}
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-20 text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            {m.realm_members_heading()}
          </PageHeading>
          {read.kind === 'ready' && !selection ? (
            <Button
              className="ui-control"
              variant="ghost"
              disabled={checkingRemoval}
              aria-disabled={snapshot.moving}
              onClick={() => movePage(snapshot.address, visit.refreshPage)}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              {m.rm_window_refresh_page()}
            </Button>
          ) : null}
        </div>
        {read.kind === 'ready' ? (
          <p className="text-base font-medium text-muted-foreground">
            <bdi>{read.page.realm.label}</bdi>
          </p>
        ) : null}
      </header>
      {removal?.kind === 'accepted' ? (
        <ManagementNotice ref={removalNotice} tabIndex={-1} className="scroll-mt-20 scroll-mb-24">
          <p>
            {removal.status === 'ended'
              ? m.realm_members_remove_ended()
              : removal.status === 'unavailable'
                ? m.realm_members_remove_status_unavailable()
                : removal.status === 'checking'
                  ? m.realm_members_loading()
                  : m.realm_members_remove_pending()}
          </p>
          <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
            <ManagementField label={m.realm_bans_details_account()}>
              <ResourceIdentifier
                label={m.realm_bans_details_account()}
                value={removal.receipt.accountId}
                peers={peers}
              />
            </ManagementField>
            <ManagementField label={m.realm_members_remove_workflow()}>
              <ManagementReference>{removal.receipt.workflowId}</ManagementReference>
            </ManagementField>
          </dl>
          {!removing && removal.status !== 'ended' && !selection && read.kind === 'ready' ? (
            <Button
              className="ui-control"
              variant="outline"
              disabled={snapshot.moving || removal.status === 'checking'}
              onClick={() => void visit.checkRemoval()}
            >
              {m.realm_members_check_status()}
            </Button>
          ) : null}
        </ManagementNotice>
      ) : removal?.kind === 'changed' ? (
        <ManagementNotice ref={removalNotice} tabIndex={-1}>
          {m.realm_members_changed()}
        </ManagementNotice>
      ) : null}
      {addition && read.kind === 'ready' && !selection ? (
        <ManagementNotice>
          <p>{m.realm_members_add_pending()}</p>
          <div className="flex flex-wrap items-center gap-3">
            <ResourceIdentifier label={m.realm_bans_details_account()} value={addition.accountId} peers={peers} />
            <Button
              variant="outline"
              className="ui-control"
              disabled={snapshot.moving || checkingRemoval}
              onClick={() => void visit.inspectAccount(addition.accountId)}
            >
              {m.realm_members_check_status()}
            </Button>
          </div>
        </ManagementNotice>
      ) : null}
      {read.kind === 'ready' && !selection && source.admissions && (
        <PendingAdmissions
          key={JSON.stringify([realmId, read.page.authority, source.admissions.reader, locale])}
          owner={{
            source: source.admissions,
            realmId,
            current: () => visit.isCurrent() && visit.snapshot().read === read && !visit.snapshot().selection,
          }}
          checkMembership={(accountId) => void visit.inspectAccount(accountId)}
        />
      )}
      {read.kind === 'ready' && !selection ? (
        <form className="flex flex-wrap items-end gap-x-3 gap-y-2 border-y py-4" onSubmit={inspectAccount}>
          <div className="min-w-0 flex-1 basis-64 space-y-2">
            <label htmlFor={`${id}-account`} className="text-sm font-medium">
              {m.realm_bans_inspect_account()}
            </label>
            <Input
              ref={lookupInput}
              id={`${id}-account`}
              className="text-sm"
              readOnly={snapshot.moving}
              autoComplete="off"
              spellCheck={false}
              maxLength={2048}
              aria-invalid={!!lookup.error || undefined}
              aria-describedby={lookup.error ? `${id}-invalid-account` : undefined}
              value={lookup.value}
              onChange={(event) => {
                lookupRequest.current?.abort();
                setFinding(false);
                setLookup({ visit, value: event.target.value, error: '' });
              }}
            />
          </div>
          <Button type="submit" aria-disabled={snapshot.moving || finding} className="ui-control w-full sm:w-auto">
            <Search aria-hidden="true" className="size-4" />
            {finding ? m.realm_bans_target_pending() : m.realm_members_lookup_account()}
          </Button>
          <p className="w-full text-sm leading-5 text-muted-foreground">{m.rw_governance_lookup()}</p>
          {lookup.error ? (
            <p id={`${id}-invalid-account`} role="alert" className="w-full text-sm">
              {lookup.error}
            </p>
          ) : null}
        </form>
      ) : null}
      {selection && selected ? (
        <section
          aria-labelledby={`${id}-inspection`}
          className="space-y-5"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !snapshot.removing) {
              event.preventDefault();
              close();
            }
          }}
        >
          <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-4 border-b pb-4">
            <div className="min-w-0 flex-1 basis-64 space-y-3">
              <h2 id={`${id}-inspection`} ref={inspection} tabIndex={-1} className="scroll-mt-20 text-lg font-semibold">
                {m.realm_members_inspection()}
              </h2>
              {(selected.kind === 'failed' || selected.kind === 'unavailable') && read.kind === 'ready' && (
                <ResourceIdentifier value={selection.address.accountId} peers={peers} />
              )}
              {selected.kind === 'ready' ? (
                <div className="min-w-0 space-y-2">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <Identity identity={selected.identity} peers={peers} />
                    {!refreshBlocks && <MemberReferences accountId={selected.identity.accountId} realmId={realmId} />}
                  </div>
                  {!pendingAddition && (
                    <p className="block text-sm font-medium leading-5">
                      {selected.membership === 'current'
                        ? m.realm_members_current()
                        : selected.membership === 'pending'
                          ? m.realm_members_pending()
                          : selected.advice.add === 'another-manager'
                            ? m.realm_members_self_protected()
                            : selected.membership === 'none'
                              ? m.realm_members_nonmember()
                              : m.realm_members_actions_unavailable()}
                    </p>
                  )}
                </div>
              ) : null}
              {pendingAddition && (
                <p
                  ref={pendingNotice}
                  tabIndex={-1}
                  role="status"
                  className="scroll-mt-20 text-sm font-medium leading-5"
                >
                  {checkFailed ? m.realm_members_add_read_failed() : m.realm_members_add_pending()}
                </p>
              )}
            </div>
            <div className="flex min-w-0 max-w-full flex-wrap gap-2">
              {(selected.kind === 'ready' || selected.kind === 'preparing') && !adding ? (
                <Button
                  variant="outline"
                  className="ui-control text-start"
                  disabled={refreshBlocked}
                  onClick={readAccountAgain}
                >
                  <RefreshCw aria-hidden="true" className="size-4" />
                  {pendingAddition ? m.realm_members_check_status() : m.rm_review_refresh_account()}
                </Button>
              ) : selected.kind === 'failed' || selected.kind === 'unavailable' ? (
                <Button variant="outline" className="ui-control text-start" onClick={readAccountAgain}>
                  {checkFailed ? m.realm_members_check_status() : m.realm_members_retry_selected()}
                </Button>
              ) : null}
              <Button variant="outline" className="ui-control text-start" disabled={snapshot.removing} onClick={close}>
                {m.realm_members_back()}
              </Button>
            </div>
          </header>
          <div className="min-w-0 space-y-5">
            {selected.kind !== 'ready' && selected.kind !== 'preparing' && !checkFailed && (
              <ManagementNotice>
                {selected.kind === 'loading'
                  ? m.realm_members_loading()
                  : selected.kind === 'concealed'
                    ? m.realm_members_concealed()
                    : selected.kind === 'denied'
                      ? m.realm_members_denied()
                      : selected.kind === 'changed'
                        ? m.realm_members_changed()
                        : selected.kind === 'failed'
                          ? m.realm_members_selected_failed()
                          : m.realm_members_selected_unavailable()}
              </ManagementNotice>
            )}
            {read.kind === 'ready' && selected.kind === 'ready' ? (
              <MemberRefreshBlocks.Provider value={setRefreshBlocks}>
                <SelectedRealmMemberContext.Provider value={selectedMember}>
                  {!pendingAddition &&
                  source.addMember &&
                  selected.membership === 'none' &&
                  selected.advice.add === 'available' ? (
                    <MemberAddition
                      key={JSON.stringify([selection.address, selected.membershipEpisode])}
                      realmLabel={read.page.realm.label}
                      selected={selected}
                      address={selection.address}
                      current={() => selectedMember?.current() === true}
                      addMember={source.addMember}
                      admissions={source.admissions}
                      confirmAddition={visit.confirmAddition}
                      acceptAddition={visit.acceptAddition}
                    />
                  ) : null}
                  <div className="min-w-0 space-y-4">
                    {canRemove ? (
                      <MemberRemoval
                        key={JSON.stringify([selection.address, selected.membershipEpisode])}
                        address={selection.address}
                        selected={selected}
                        realmLabel={read.page.realm.label}
                        submit={visit.submitRemoval}
                      />
                    ) : null}
                    {selected.advice.ban === 'available' || selected.advice.unban === 'available' ? (
                      <RealmBansPanel realmId={realmId} />
                    ) : !canRemove &&
                      !pendingAddition &&
                      (selected.membership === 'current' ||
                        selected.advice.add === 'unknown' ||
                        selected.advice.ban === 'unknown' ||
                        selected.advice.unban === 'unknown') ? (
                      <p role="status" className="text-sm text-muted-foreground">
                        {m.realm_members_actions_unavailable()}
                      </p>
                    ) : null}
                  </div>
                </SelectedRealmMemberContext.Provider>
              </MemberRefreshBlocks.Provider>
            ) : null}
          </div>
        </section>
      ) : read.kind === 'ready' ? (
        <section aria-labelledby={id} aria-busy={snapshot.moving} className="space-y-2">
          {snapshot.moving ? (
            <p className="text-sm text-muted-foreground" role="status">
              {m.realm_members_loading()}
            </p>
          ) : null}
          {read.page.rows.length ? (
            <ul role="list" className="min-w-0 divide-y divide-border">
              {read.page.rows.map((row, index) =>
                row.kind === 'concealed' ? (
                  <li key={`concealed-${index}`} className="py-4 text-muted-foreground">
                    <ContentItemHeading level={2}>{m.realm_members_concealed()}</ContentItemHeading>
                  </li>
                ) : (
                  <li
                    key={row.identity.accountId}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 wrap-anywhere"
                  >
                    <div className="min-w-0 flex-1 basis-44">
                      <ContentItemHeading level={2} className="font-semibold">
                        <MemberName identity={row.identity} />
                      </ContentItemHeading>
                      <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                        {row.identity.reference === row.identity.accountId ? (
                          <ResourceIdentifier value={row.identity.accountId} peers={peers} />
                        ) : (
                          <bdi className="text-foreground">
                            {row.identity.accountKind ? '@' : ''}
                            {row.identity.reference}
                          </bdi>
                        )}
                        <span>
                          {row.membership === 'current' ? m.realm_members_current() : m.realm_members_pending()}
                        </span>
                      </div>
                    </div>
                    <Button
                      ref={(node) => {
                        if (node) rowButtons.current.set(row.identity.accountId, node);
                        else rowButtons.current.delete(row.identity.accountId);
                      }}
                      variant="outline"
                      className="ui-control text-start"
                      aria-disabled={snapshot.moving}
                      aria-label={m.realm_members_inspect_account({
                        account:
                          row.identity.reference === row.identity.accountId
                            ? shortenIdentifier(row.identity.accountId, peers)
                            : row.identity.reference,
                      })}
                      onClick={() => void visit.select(row.identity.accountId)}
                    >
                      {m.realm_members_inspect()}
                      <ChevronRight aria-hidden="true" className="hidden size-4 sm:block rtl:rotate-180" />
                    </Button>
                  </li>
                ),
              )}
            </ul>
          ) : (
            <p role="status">{read.page.next !== null ? m.realm_members_sparse() : m.realm_members_empty()}</p>
          )}
          <VisitedPageNavigation
            current={snapshot.address.cursor ?? undefined}
            offered={read.page.next}
            section={m.realm_members_heading()}
            busy={checkingRemoval || !!snapshot.moving}
            trail={visit.trail}
            onSelect={(target, move) => {
              if (move === 'first') movePage(visit.firstAddress(), visit.first);
              else if (move === 'previous') movePage(visit.previousAddress(target), () => visit.previous(target));
              else movePage(visit.moreAddress(), visit.more);
            }}
          />
        </section>
      ) : (
        <section aria-labelledby={id} className="space-y-4 border-t pt-5">
          <p role="status">
            {read.kind === 'loading'
              ? m.realm_members_loading()
              : read.kind === 'denied'
                ? m.realm_members_denied()
                : read.kind === 'preparing'
                  ? m.realm_members_preparing()
                  : read.kind === 'retired'
                    ? m.realm_members_retired()
                    : read.kind === 'failed'
                      ? m.realm_members_failed()
                      : m.realm_members_unavailable()}
          </p>
          {read.kind === 'loading' ? <GovernanceLoading /> : null}
          {read.kind === 'failed' || read.kind === 'unavailable' || read.kind === 'preparing' ? (
            <Button
              variant="outline"
              className="ui-control text-start"
              onClick={() => movePage(snapshot.address, visit.retryPage)}
            >
              {m.realm_members_retry_page()}
            </Button>
          ) : null}
        </section>
      )}
    </article>
  );
}
