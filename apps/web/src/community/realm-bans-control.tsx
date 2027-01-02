import { ResourceIdentifier } from '../resource-identifier';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { nextVisibleRead, useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readSparseWindows } from '../search/read-sparse-windows';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { startTrail, advanceTrail, type PageTrail } from '../search/visited-pages';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  parseRealmBanTarget,
  revalidateRealmBanTarget,
  type BanTargetState,
  type RealmBanTarget,
  type ResolveBanTarget,
} from './realm-ban-target';
import type { BanReadState, BanWriteInput, BanWriteResult, RealmBanRow } from './realm-bans';
import { RealmBanLifetime } from './realm-ban-lifetime';
import { realmBanExpiryFromDraft } from './realm-ban-expiry';
import { RealmBanCurrentControl } from './realm-ban-current-control';
import {
  admitRealmBanCurrent,
  observeRealmBanCurrent,
  copyRealmBanEpisode,
  realmBanEpisodeForUnban,
  unavailableRealmBanCurrent,
  type InspectRealmBanCurrent,
  type RealmBanCurrentObservation,
} from './realm-ban-current';
import {
  realmBanActionClass,
  RealmBanIdentity,
  RealmBanEpisodeIdentity,
  RealmBanEpisodeView,
  RealmBanExpiryTime,
} from './realm-ban-current-view';
import { useCommunityManagementAdmission } from './community-management';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { useMemberRefreshBlock, type SelectedRealmMember } from './members/selected-account';
import { ManagementField, MemberReviewTarget, ManagementRow, ManagementReview } from './members/management-ui';

export type RealmBansControlProps = {
  realmId: string;
  /** Default Panel admission; standalone fixtures may omit it. */
  lifetime?: RealmBanLifetime;
  initial?: BanReadState;
  ready: boolean;
  resolve?: ResolveBanTarget;
  inspect?: InspectRealmBanCurrent;
  /** One producer-current selection from the Realm member visit. */
  selectedMember?: SelectedRealmMember;
  read: (cursor?: string, selectedAccountId?: string, signal?: AbortSignal) => Promise<BanReadState>;
  write: (input: BanWriteInput) => Promise<BanWriteResult>;
};

type ReviewedAccount = Readonly<Extract<RealmBanRow['account'], { state: 'available' }> & { destination: null }>;
type BanCommand = { input: Readonly<BanWriteInput>; reviewed: ReviewedAccount | null };

/** Keep only the public identity shown for this episode, separate from the native request. */
function reviewedAccount(input: BanWriteInput, ban?: Readonly<RealmBanRow> | null): ReviewedAccount | null {
  const account = ban?.account;
  if (
    input.action !== 'unban' ||
    !ban ||
    ban.accountId !== input.accountId ||
    realmBanEpisodeForUnban(ban, input.realmId) !== input.expectedEpisode ||
    account?.state !== 'available' ||
    account.accountId !== input.accountId ||
    (!account.displayName && !account.handle)
  )
    return null;
  return Object.freeze({ ...account, destination: null });
}

/** Native acceptance is distinct from completion of Accounts' membership removal. */
export function RealmBanOutcome({
  result,
  reviewed,
  boundaryId,
  latest = true,
  peers = [],
  inspect,
  status,
}: {
  result: Extract<BanWriteResult, { ok: true }>;
  reviewed?: ReviewedAccount | null;
  boundaryId?: string;
  latest?: boolean;
  peers?: readonly string[];
  inspect?: (accountId: string) => void;
  status?: 'current' | 'absent' | undefined;
}) {
  const id = useId();
  const accountId = result.action === 'ban' ? result.ban.accountId : result.accountId;
  const account = result.action === 'unban' && reviewed?.accountId === accountId ? reviewed : null;
  return (
    <ContentItemFrame
      as="div"
      role="status"
      id={boundaryId}
      tabIndex={boundaryId ? -1 : undefined}
      data-slot="realm-ban-outcome"
      aria-labelledby={id}
      aria-describedby={`${id}-account`}
      className="min-w-0 scroll-my-24 space-y-3 wrap-anywhere px-1 py-4 text-sm"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-0 basis-36">
          <p className="text-xs text-muted-foreground">
            {latest ? m.realm_bans_receipt_latest() : m.realm_bans_receipt_previous()}
          </p>
          <ContentItemHeading level={3} id={id} className="whitespace-normal text-base font-semibold">
            {result.action === 'ban' ? m.realm_bans_details_banned_heading() : m.realm_bans_details_lifted_heading()}
          </ContentItemHeading>
        </div>
        <span id={`${id}-account`} className="min-w-0">
          {account ? (
            <span className="block text-xs text-muted-foreground">{m.realm_bans_receipt_reviewed()}</span>
          ) : null}
          <RealmBanIdentity accountId={accountId} identity={account} peers={peers} exact />
        </span>
        {inspect ? (
          <Button
            type="button"
            variant="outline"
            className="ui-control sm:ms-auto"
            aria-describedby={`${id}-account`}
            onClick={() => inspect(accountId)}
          >
            {m.realm_bans_receipt_check()}
          </Button>
        ) : null}
      </div>
      {status && <p>{status === 'current' ? m.realm_bans_active() : m.realm_bans_inspect_absent()}</p>}
      {result.action === 'ban' ? (
        <>
          <NativeDisclosure label={m.realm_bans_receipt_details()}>
            <RealmBanEpisodeView ban={result.ban} peers={peers} />
          </NativeDisclosure>
          {result.ban.workflowId !== null ? (
            <p className="max-w-prose text-muted-foreground">{m.realm_bans_removal_pending()}</p>
          ) : null}
        </>
      ) : null}
    </ContentItemFrame>
  );
}

function BanExpiryDetail({ expiresAt }: { expiresAt: string | null | undefined }) {
  return (
    <div>
      <dt className="font-medium">{m.realm_bans_details_expiry()}</dt>
      <dd>
        <RealmBanExpiryTime expiresAt={expiresAt} />
      </dd>
    </div>
  );
}

function BanExpiryField({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{m.realm_bans_expiry_input()}</FieldLabel>
      <Input
        id={id}
        type="datetime-local"
        aria-describedby={`${id}-help`}
        aria-invalid={realmBanExpiryFromDraft(value) === null}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        {m.realm_bans_expiry_help()}
      </p>
    </Field>
  );
}

function readMessage(state: Exclude<BanReadState['state'], 'ready'>) {
  switch (state) {
    case 'loading':
      return m.realm_bans_loading();
    case 'signed-out':
      return m.realm_bans_signed_out();
    case 'forbidden':
      return m.realm_bans_forbidden();
    case 'closed':
      return m.realm_bans_closed();
    case 'invalid-cursor':
      return m.realm_bans_cursor_invalid();
    case 'unavailable':
      return m.realm_bans_unavailable();
  }
}

function writeMessage(reason: Extract<BanWriteResult, { ok: false }>['reason']) {
  switch (reason) {
    case 'signed-out':
      return m.realm_bans_signed_out();
    case 'forbidden':
      return m.realm_bans_forbidden();
    case 'closed':
      return m.realm_bans_closed();
    case 'role-required':
      return m.realm_bans_role_required();
    case 'conflict':
      return m.realm_bans_conflict();
    case 'invalid':
      return m.realm_bans_invalid();
    case 'unavailable':
      return m.realm_bans_write_unavailable();
  }
}

function targetMessage(state: BanTargetState['state']) {
  switch (state) {
    case 'pending':
      return m.realm_bans_target_pending();
    case 'invalid':
      return m.realm_bans_target_invalid();
    case 'missing':
      return m.realm_bans_target_missing();
    case 'refused':
      return m.realm_bans_target_refused();
    case 'signed-out':
      return m.realm_bans_signed_out();
    case 'unavailable':
      return m.realm_bans_target_unavailable();
    case 'changed':
      return m.realm_bans_target_changed();
    default:
      return '';
  }
}

function TargetPreview({ target, headingLevel = 3 }: { target: RealmBanTarget; headingLevel?: 3 | 4 }) {
  const { account, lookupHandle } = target;
  return (
    <ContentItemFrame as="div" data-slot="realm-ban-target-preview" className="flex min-w-0 items-center gap-3 p-4">
      <AccountAvatar accountId={account.id} organization={account.kind === 'organization'} size="default">
        {initials(account.displayName || account.handle)}
      </AccountAvatar>
      <div className="min-w-0 space-y-1 wrap-anywhere text-sm">
        <ContentItemHeading level={headingLevel} className="break-words font-medium">
          {account.displayName || `@${account.handle}`}
        </ContentItemHeading>
        {account.displayName ? (
          <p>
            <bdi>@{account.handle}</bdi>
          </p>
        ) : null}
        {'movedTo' in account && account.movedTo ? (
          <p>{m.realm_bans_target_moved({ former: lookupHandle, current: account.movedTo })}</p>
        ) : null}
      </div>
    </ContentItemFrame>
  );
}

const unavailableTarget: ResolveBanTarget = async () => ({ state: 'unavailable' });

const serverCurrent = () => false;

type BanReviewIntent = {
  action: 'ban' | 'unban';
  expiresAt?: string;
  target: string;
  trigger: HTMLButtonElement;
  token: number;
  realmId: string;
  caller: number;
  generation: number;
};

type BanFocusRecovery = {
  review: BanReviewIntent;
  source: HTMLButtonElement;
  generation: number;
  sequence: number;
};

type BanWindowAddress = { realmId: string; visit: number; cursor: string | undefined };
type BanWindowDirection = 'next' | 'previous' | 'refresh' | 'restart';

type PageFocusIntent = {
  source: HTMLButtonElement;
  ticket: number;
  caller: number;
  generation: number;
  realmId: string;
  controller: AbortController;
};

function keyboardActivationSource(event: MouseEvent<HTMLButtonElement>) {
  return event.detail === 0 && event.currentTarget === document.activeElement ? event.currentTarget : undefined;
}

/** Departure can run before React commits an edit or a definitive command settlement. */
function useBanDraftField<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const current = useRef(initial);
  const set = useCallback((next: T) => {
    current.current = next;
    setValue(next);
  }, []);
  return [value, set, current] as const;
}
const retiredInitials = new WeakSet<BanReadState>();

/** Replace the whole private visit synchronously when any original caller source changes. */
export function RealmBansControl(props: RealmBansControlProps) {
  const visit = useRef<{
    props: RealmBansControlProps;
    locale: string;
    gate: RealmBanLifetime;
    initial: BanReadState | undefined;
  } | null>(null);
  const locale = getLocale();
  const old = visit.current;
  if (
    !old ||
    old.locale !== locale ||
    old.props.realmId !== props.realmId ||
    old.props.ready !== props.ready ||
    old.props.read !== props.read ||
    old.props.write !== props.write ||
    old.props.resolve !== props.resolve ||
    old.props.inspect !== props.inspect ||
    old.props.selectedMember !== props.selectedMember ||
    old.props.lifetime !== props.lifetime ||
    old.props.initial !== props.initial
  ) {
    old?.gate.retire();
    if (old?.initial) retiredInitials.add(old.initial);
    visit.current = {
      props,
      locale,
      gate: new RealmBanLifetime(
        () => props.ready && getLocale() === locale && (props.lifetime?.current() ?? true),
        props.lifetime?.subscribe,
        () => {
          if (props.initial) retiredInitials.add(props.initial);
        },
      ),
      // A repeated initial page cannot lend its private data to a replacement caller.
      initial: props.initial && !retiredInitials.has(props.initial) ? props.initial : undefined,
    };
  }
  const current = visit.current!;
  const retired = useSyncExternalStore(current.gate.subscribe, current.gate.snapshot, serverCurrent);
  useLayoutEffect(() => current.gate.connect(), [current]);
  if (retired || !props.ready) return null;
  return (
    <AuthoringDepartureBoundary sessionBound={false}>
      <RealmBansVisit key={current.gate.id} {...props} initial={current.initial} gate={current.gate} />
    </AuthoringDepartureBoundary>
  );
}

/** A complete Realm management region, composed from the existing administration controls. */
function RealmBansVisit({
  realmId,
  initial,
  read,
  write,
  resolve = unavailableTarget,
  inspect = unavailableRealmBanCurrent,
  selectedMember,
  gate,
}: Omit<RealmBansControlProps, 'initial'> & { initial: BanReadState | undefined; gate: RealmBanLifetime }) {
  const id = useId();
  const sparse = initial?.state === 'ready' && !initial.page.items.length && initial.page.next ? initial : null;
  const [view, setView] = useState<BanReadState>((sparse ? null : initial) ?? { state: 'loading' });
  const inspectionDraft = useRef('');
  const conflictAccount = useRef<string | null>(null);
  const [verified, setVerified] = useState<{ accountId: string; status: 'current' | 'absent' }>();
  const listRead = useRef<AbortController | null>(null);
  const [query, setQuery, queryNow] = useBanDraftField('');
  const [target, setTarget] = useState<BanTargetState>({ state: 'idle' });
  const [selected, setSelected, selectedNow] = useBanDraftField<RealmBanTarget | null>(null);
  const [banConfirm, setBanConfirm, banConfirmNow] = useBanDraftField(false);
  const lookup = useRef<AbortController | null>(null);
  const intent = useRef(0);
  const renderIntent = intent.current;
  const reviewSequence = useRef(0);
  const banReview = useRef<BanReviewIntent | null>(null);
  const unbanReview = useRef<BanReviewIntent | null>(null);
  const completedReview = useRef<BanReviewIntent | null>(null);
  const focusRecovery = useRef<BanFocusRecovery | null>(null);
  const [focusRevision, setFocusRevision] = useState(0);
  const [selectedReview, setSelectedReview] = useState<'ban' | 'unban' | null>(null);
  const selectedReviewIntent = useRef<BanReviewIntent | null>(null);
  const selectedReviewCommand = useRef<{
    review: BanReviewIntent;
    input: BanWriteInput;
    ban?: Readonly<RealmBanRow>;
  } | null>(null);
  const [selectedReviewReason, setSelectedReviewReason] = useState('');
  const invalidateTarget = useCallback(() => {
    intent.current++;
    reviewSequence.current++;
    banReview.current = null;
    completedReview.current = null;
    focusRecovery.current = null;
    lookup.current?.abort();
    lookup.current = null;
    setTarget({ state: 'idle' });
    setSelected(null);
    setBanConfirm(false);
    selectedReviewIntent.current = null;
    selectedReviewCommand.current = null;
    setSelectedReview(null);
    setSelectedReviewReason('');
  }, [setSelected, setBanConfirm, setSelectedReview, setSelectedReviewReason]);
  const [reason, setReason, reasonNow] = useBanDraftField('');
  const [expiryDraft, setExpiryDraft, expiryNow] = useBanDraftField('');
  const [confirmedEpisode, setConfirm, confirmNow] = useBanDraftField<Readonly<RealmBanRow> | null>(null);
  const confirm = confirmedEpisode?.accountId ?? null;
  const [result, setResult] = useState<BanWriteResult | null>(null);
  // Bounded command receipts are independent of the selected episode and readback.
  // A new command replaces only the previous receipt for its own action.
  const [receipts, setReceipts] = useState<readonly (BanCommand & { result: Extract<BanWriteResult, { ok: true }> })[]>(
    [],
  );
  const [retryCommand, setRetry, uncertain] = useBanDraftField<BanCommand | null>(null);
  const retry = retryCommand?.input ?? null;
  const [busy, setBusy] = useState(false);
  const working = useRef<object | null>(null);
  const generation = useRef(0);
  const renderGeneration = generation.current;
  const pageReady = useRef(view.state === 'ready');
  // Addresses never retain a body or outlive this admitted Realm visit.
  const windows = useRef<{
    active: BanWindowAddress;
    trail: PageTrail;
  }>({ active: { realmId, visit: gate.id, cursor: undefined }, trail: startTrail(undefined) });
  const pageRead = useRef<{
    cursor?: string | undefined;
    direction?: BanWindowDirection;
    start?: string | undefined;
    accountId?: string | undefined;
    focus: PageFocusIntent | null;
  }>({ focus: null });
  if (view.state === 'forbidden' || view.state === 'closed' || view.state === 'signed-out') {
    windows.current = { active: { realmId, visit: gate.id, cursor: undefined }, trail: startTrail(undefined) };
    pageRead.current = { focus: pageRead.current.focus };
  }
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const currentListHeading = useRef<HTMLHeadingElement>(null);
  const [banOpen, setBanOpen] = useState(false);
  const [inspectionOpen, setInspectionOpen] = useState(false);
  const writeFocus = useRef<PageFocusIntent | null>(null);
  const inspectAccount = useRef<((accountId: string) => void) | null>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const banTrigger = useRef<HTMLButtonElement>(null);
  const restartAction = useRef<HTMLButtonElement>(null);
  const retryReadAction = useRef<HTMLButtonElement>(null);
  const readStatus = useRef<HTMLParagraphElement>(null);
  const visible = useCommunityManagementAdmission('bans', gate.current() && view.state === 'ready');

  function cancelPageReadFocus() {
    pageRead.current.focus?.controller.abort();
  }

  function createPageFocusIntent(source: HTMLButtonElement, ticket: number, readGeneration: number): PageFocusIntent {
    const controller = new AbortController();
    const focus = { source, ticket, caller: gate.id, generation: readGeneration, realmId, controller };
    controller.signal.addEventListener(
      'abort',
      () => {
        if (writeFocus.current === focus) writeFocus.current = null;
        if (pageRead.current.focus === focus) pageRead.current = { ...pageRead.current, focus: null };
      },
      { once: true },
    );
    document.addEventListener('pointerdown', () => controller.abort(), { capture: true, signal: controller.signal });
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Tab') controller.abort();
      },
      { capture: true, signal: controller.signal },
    );
    document.addEventListener(
      'focusin',
      (event) => {
        if (event.target !== source && event.target !== document.body) controller.abort();
      },
      { capture: true, signal: controller.signal },
    );
    return focus;
  }

  useLayoutEffect(
    () => () => {
      pageRead.current.focus?.controller.abort();
      writeFocus.current?.controller.abort();
    },
    [gate],
  );

  useLayoutEffect(() => {
    const focus = writeFocus.current ?? pageRead.current.focus;
    if (!focus || busy || view.state === 'loading') return;
    if (
      focus.generation !== generation.current ||
      focus.caller !== gate.id ||
      focus.realmId !== realmId ||
      !gate.owns(focus.ticket) ||
      !visible
    ) {
      focus.controller.abort();
      return;
    }
    const active = document.activeElement;
    if (active !== focus.source && active !== document.body) {
      focus.controller.abort();
      return;
    }
    const boundary =
      focus === writeFocus.current
        ? (document.getElementById(`${id}-outcome`) ??
          document.getElementById(`${id}-target-status`) ??
          readStatus.current ??
          pageHeading.current)
        : view.state === 'ready'
          ? pageHeading.current
          : (retryReadAction.current ?? restartAction.current ?? readStatus.current);
    focus.controller.abort();
    if (boundary?.isConnected) boundary.focus();
  }, [view, visible, busy, result, gate, realmId, id]);

  useLayoutEffect(() => {
    const request = focusRecovery.current;
    if (!request) return;
    const { review } = request;
    if (
      request.sequence !== reviewSequence.current ||
      completedReview.current !== review ||
      request.generation !== generation.current ||
      request.generation !== renderGeneration ||
      review.caller !== gate.id ||
      review.realmId !== realmId ||
      !gate.current()
    ) {
      focusRecovery.current = null;
      return;
    }
    const active = document.activeElement;
    if (active !== request.source && active !== document.body) {
      focusRecovery.current = null;
      return;
    }
    const destination =
      review.action === 'ban'
        ? selectedNow.current?.account.id === review.target ||
          (selectedMember !== undefined && selectedMember.accountId === review.target && selectedMember.current())
          ? review.trigger
          : null
        : view.state === 'ready'
          ? review.trigger
          : null;
    focusRecovery.current = null;
    const boundary = destination?.isConnected
      ? destination
      : view.state === 'ready'
        ? currentListHeading.current
        : pageHeading.current;
    boundary?.focus();
  }, [view, result, confirm, banConfirm, focusRevision, gate, realmId, id, selectedMember]);

  function makeReview(
    action: BanReviewIntent['action'],
    target: string,
    trigger: HTMLButtonElement,
    expiresAt?: string,
  ): BanReviewIntent {
    const review = {
      action,
      target,
      ...(expiresAt === undefined ? {} : { expiresAt }),
      trigger,
      token: ++reviewSequence.current,
      realmId,
      caller: gate.id,
      generation: generation.current,
    };
    focusRecovery.current = null;
    completedReview.current = null;
    if (action === 'ban') banReview.current = review;
    else unbanReview.current = review;
    return review;
  }

  function matchesReview(review: BanReviewIntent, action: BanReviewIntent['action'], target: string) {
    return (
      review.action === action &&
      review.target === target &&
      review.realmId === realmId &&
      review.caller === gate.id &&
      review.generation === generation.current &&
      gate.current()
    );
  }

  function recoverFocus(
    review: BanReviewIntent,
    source: HTMLButtonElement,
    generation: number,
    sourceWasFocused: boolean,
  ) {
    const sequence = ++reviewSequence.current;
    completedReview.current = sourceWasFocused ? review : null;
    focusRecovery.current = sourceWasFocused ? { review, source, generation, sequence } : null;
    setFocusRevision(sequence);
  }

  const unresolved = () => gate.current() && (working.current !== null || uncertain.current !== null);
  const departure = useAuthoringDeparture(
    () =>
      gate.current() &&
      ((view.state !== 'ready' && !!inspectionDraft.current) ||
        queryNow.current.length > 0 ||
        reasonNow.current.length > 0 ||
        expiryNow.current.length > 0 ||
        selectedNow.current !== null ||
        banConfirmNow.current ||
        confirmNow.current !== null ||
        selectedReviewIntent.current !== null ||
        unresolved()),
    unresolved,
    JSON.stringify([
      gate.id,
      query,
      reason,
      expiryDraft,
      selected?.account.id,
      banConfirm,
      confirm,
      busy,
      retry?.idempotencyKey,
    ]),
    undefined,
    () => {
      // Retire admission and all local continuations before the router starts destination reads.
      gate.retire();
      listRead.current?.abort();
      lookup.current?.abort();
      lookup.current = null;
      intent.current++;
      generation.current++;
      working.current = null;
      uncertain.current = null;
      pageReady.current = false;
      cancelPageReadFocus();
      pageRead.current = { focus: null };
      windows.current = { active: { realmId, visit: gate.id, cursor: undefined }, trail: startTrail(undefined) };
    },
    'realm-ban',
    undefined,
    undefined,
    () => {
      // Local browse departure retires the page review, preserving this visit's addresses and receipts.
      inspectionDraft.current = '';
      invalidateTarget();
      unbanReview.current = null;
      setConfirm(null);
      setQuery('');
      setReason('');
      setExpiryDraft('');
      pageReady.current = false;
      generation.current++;
    },
  );

  // New observations can withdraw confirmation evidence, never fill it in or rename the receipt.
  const reconcileDisclosure = useCallback((accounts: (RealmBanRow['account'] | null)[]) => {
    setReceipts((previous) =>
      previous.map((receipt) => {
        const { reviewed } = receipt;
        if (!reviewed) return receipt;
        const changed = accounts.some(
          (account) =>
            account?.accountId === reviewed.accountId &&
            (account.state !== 'available' || account.label !== reviewed.label || account.handle !== reviewed.handle),
        );
        return changed ? { ...receipt, reviewed: null } : receipt;
      }),
    );
  }, []);

  const observeAccount = useCallback(
    (observation: RealmBanCurrentObservation) => {
      setVerified({ accountId: observation.input.accountId, status: observation.state });
      reconcileDisclosure(
        observation.state === 'current' ? [observation.ban.account, observation.ban.moderator] : [observation.account],
      );
    },
    [reconcileDisclosure],
  );

  const refresh = useCallback(
    async (
      cursor?: string,
      focusSource?: HTMLButtonElement,
      direction: BanWindowDirection = 'refresh',
      options?: { seed?: BanReadState; accountId?: string | undefined; retry?: boolean },
    ) => {
      if (!gate.current() || working.current || uncertain.current) return;
      cancelPageReadFocus();
      pageReady.current = false;
      if (direction === 'refresh' && !options?.retry) cursor = windows.current.active.cursor;
      // Restart is deliberate recovery even when its new first-page read fails.
      if (direction === 'restart' && !options?.retry) {
        cursor = undefined;
        windows.current.trail = startTrail(undefined);
      }
      const start = options?.retry ? pageRead.current.start : cursor;
      const accountId = options?.accountId;
      pageRead.current = { cursor, direction, start, accountId, focus: null };
      listRead.current?.abort();
      const request = new AbortController();
      listRead.current = request;
      setVerified(undefined);
      const ticket = gate.ticket();
      const current = ++generation.current;
      // Keep the command's focus intent through its single automatic reread.
      if (writeFocus.current) writeFocus.current.generation = current;
      if (focusSource) pageRead.current.focus = createPageFocusIntent(focusSource, ticket, current);
      const owns = () => gate.owns(ticket) && generation.current === current && !request.signal.aborted;
      invalidateTarget();
      unbanReview.current = null;
      setConfirm(null);
      selectedReviewIntent.current = null;
      selectedReviewCommand.current = null;
      setSelectedReview(null);
      setSelectedReviewReason('');
      setView({ state: 'loading' });
      let next: BanReadState;
      try {
        // Fence queued transports as well as their results.
        await Promise.resolve();
        if (!owns()) return;
        if (accountId && (document.visibilityState === 'hidden' || navigator.onLine === false))
          await nextVisibleRead(request.signal);
        const history = windows.current;
        const result = await readSparseWindows<BanReadState>({
          cursor: cursor ?? null,
          signal: request.signal,
          current: owns,
          prior: [...history.trail.prior, history.active.cursor],
          read: async (address, signal) => {
            cursor = address ?? undefined;
            pageRead.current.cursor = cursor;
            if (!cursor && options?.seed) return options.seed;
            return read(cursor, accountId, signal);
          },
          next: (value) => (value.state === 'ready' && !value.page.items.length ? value.page.next : null),
        });
        next = result.reason === 'cycle' ? { state: 'invalid-cursor' } : result.value;
      } catch {
        next = { state: 'unavailable' };
      }
      if (!owns()) return;
      pageReady.current = next.state === 'ready';
      if (next.state === 'ready') {
        reconcileDisclosure(next.page.items.flatMap(({ account, moderator }) => [account, moderator]));
        if (accountId) {
          const observed = observeRealmBanCurrent({ realmId, accountId, ...(cursor ? { cursor } : {}) }, next);
          if (observed.state === 'current' || observed.state === 'absent') observeAccount(observed);
        }
        const history = windows.current;
        if (direction === 'next' || direction === 'previous')
          history.trail = advanceTrail(
            history.trail,
            history.active.cursor,
            direction === 'previous' ? start : cursor,
            direction,
          );
        history.active = { realmId, visit: gate.id, cursor };
      }
      setView(next);
      if (next.state === 'forbidden' || next.state === 'closed' || next.state === 'signed-out') {
        inspectionDraft.current = '';
        setResult(null);
        setReceipts([]);
        setRetry(null);
        setSelectedReview(null);
        selectedReviewIntent.current = null;
        selectedReviewCommand.current = null;
        setSelectedReviewReason('');
        setQuery('');
        setReason('');
        setExpiryDraft('');
      }
    },
    [
      read,
      realmId,
      invalidateTarget,
      gate,
      setConfirm,
      setRetry,
      reconcileDisclosure,
      observeAccount,
      setQuery,
      setReason,
      setExpiryDraft,
      setSelectedReview,
      setSelectedReviewReason,
    ],
  );

  function browse(
    direction: BanWindowDirection,
    cursor: string | undefined,
    source?: HTMLButtonElement,
    retry = false,
  ) {
    if (!gate.current() || working.current || uncertain.current || generation.current !== renderGeneration) return;
    const ticket = gate.ticket();
    departure.requestNavigation(() => {
      if (!gate.owns(ticket) || working.current || uncertain.current) return;
      setResult(null);
      if (!retry) {
        inspectionDraft.current = '';
        setBanOpen(false);
        setInspectionOpen(false);
      }
      void refresh(
        cursor,
        source && document.activeElement === source ? source : undefined,
        direction,
        retry ? { retry, accountId: pageRead.current.accountId } : undefined,
      );
    });
  }

  useEffect(() => {
    setBusy(false);
    if (initial === undefined) void refresh();
    else if (sparse) void refresh(undefined, undefined, 'refresh', { seed: sparse });
    return () => {
      listRead.current?.abort();
      lookup.current?.abort();
      lookup.current = null;
      working.current = null;
    };
  }, [initial, sparse, refresh]);

  function endAccess(state: 'closed' | 'signed-out' | 'forbidden') {
    inspectionDraft.current = '';
    setReceipts([]);
    setRetry(null);
    setVerified(undefined);
    invalidateTarget();
    unbanReview.current = null;
    setQuery('');
    setReason('');
    setExpiryDraft('');
    pageReady.current = false;
    setView({ state });
    setConfirm(null);
  }

  // One independent observation of the exact account. A lost response still has no receipt.
  useVisibleRead(
    result,
    !busy &&
      visible &&
      retryCommand &&
      result &&
      !result.ok &&
      result.reason === 'unavailable' &&
      view.state === 'ready' &&
      view.page.selected &&
      view.page.viewer?.unban.resource.id === realmId
      ? 0
      : null,
    () => {
      if (
        !gate.current() ||
        !retryCommand ||
        uncertain.current !== retryCommand ||
        working.current ||
        generation.current !== renderGeneration
      )
        return;
      const ticket = gate.ticket();
      const request = new AbortController();
      listRead.current = request;
      const { accountId } = retryCommand.input;
      const cursor = pageRead.current.cursor;
      void read(cursor, accountId, request.signal)
        .then((next) => {
          if (
            !gate.owns(ticket) ||
            request.signal.aborted ||
            working.current ||
            uncertain.current !== retryCommand ||
            generation.current !== renderGeneration
          )
            return;
          if (next.state === 'forbidden' || next.state === 'closed' || next.state === 'signed-out') {
            setResult(null);
            endAccess(next.state);
            return;
          }
          if (next.state !== 'ready') return;
          const observed = observeRealmBanCurrent({ realmId, accountId, ...(cursor ? { cursor } : {}) }, next);
          if (observed.state !== 'current' && observed.state !== 'absent') return;
          const identity = observed.state === 'current' ? observed.ban.account : observed.account;
          const previous = retryCommand.reviewed;
          if (
            !previous ||
            identity?.state !== 'available' ||
            previous.label !== identity.label ||
            previous.handle !== identity.handle
          ) {
            invalidateTarget();
            setRetry({ input: retryCommand.input, reviewed: null });
          }
          setConfirm(null);
          unbanReview.current = null;
          reconcileDisclosure(next.page.items.flatMap(({ account, moderator }) => [account, moderator]));
          observeAccount(observed);
          setView(next);
        })
        .catch(() => {
          // An unavailable observation leaves the original explicit recovery intact.
        });
    },
  );

  function acquire(source?: HTMLButtonElement) {
    if (
      !gate.current() ||
      working.current ||
      !pageReady.current ||
      renderGeneration !== generation.current ||
      renderIntent !== intent.current
    )
      return null;
    const operation = {};
    const ticket = gate.ticket();
    const readGeneration = generation.current;
    working.current = operation;
    listRead.current?.abort();
    setVerified(undefined);
    // A disabled confirmation can lose DOM focus as soon as the request starts.
    if (source && document.activeElement === source)
      writeFocus.current = createPageFocusIntent(source, ticket, readGeneration);
    setResult(null);
    setBusy(true);
    return {
      owns: () => gate.owns(ticket) && working.current === operation && generation.current === readGeneration,
      release: () => {
        if (working.current !== operation) return;
        working.current = null;
        if (gate.owns(ticket)) setBusy(false);
      },
    };
  }

  async function send(command: BanCommand, operation: NonNullable<ReturnType<typeof acquire>>) {
    if (!operation.owns()) return;
    const { input } = command;
    let next: BanWriteResult;
    try {
      await Promise.resolve();
      if (!operation.owns()) return;
      next = await write(input);
    } catch {
      next = { ok: false, reason: 'unavailable' };
    }
    if (!operation.owns()) return;
    if (next.ok) {
      // Copy native acceptance before retaining it across subsequent commands.
      const accepted = Object.freeze(
        next.action === 'ban' ? { ...next, ban: Object.freeze({ ...next.ban }) } : { ...next },
      );
      setReceipts((previous) => [
        { ...command, result: accepted },
        ...previous.filter((receipt) => receipt.result.action !== accepted.action),
      ]);
      setResult(accepted);
    } else {
      setResult({ ...next });
    }
    setRetry(!next.ok && next.reason === 'unavailable' ? command : null);
    selectedReviewIntent.current = null;
    selectedReviewCommand.current = null;
    setSelectedReview(null);
    setSelectedReviewReason('');
    if (next.ok) {
      banReview.current = null;
      unbanReview.current = null;
      setConfirm(null);
      if (input.action === 'ban') {
        setBanOpen(false);
        invalidateTarget();
        setQuery('');
        setReason('');
        setExpiryDraft('');
      }
      operation.release();
      await refresh(undefined, undefined, 'refresh', { accountId: input.accountId });
    } else if (next.reason === 'conflict') {
      conflictAccount.current = input.accountId;
      operation.release();
      await refresh(undefined, undefined, 'refresh', { accountId: input.accountId });
    } else if (next.reason === 'forbidden' || next.reason === 'signed-out' || next.reason === 'closed') {
      endAccess(next.reason);
    }
  }

  async function change(input: BanWriteInput, source: HTMLButtonElement, ban?: Readonly<RealmBanRow> | null) {
    if (uncertain.current && uncertain.current.input !== input) return;
    const operation = acquire(source);
    if (!operation) return;
    // The uncertain command is immutable and is retried only by explicit activation.
    const command = uncertain.current ?? {
      input: Object.freeze({ ...input }),
      reviewed: reviewedAccount(input, ban),
    };
    try {
      await send(command, operation);
    } finally {
      operation.release();
    }
  }

  async function findTarget() {
    if (
      !gate.current() ||
      working.current ||
      uncertain.current ||
      !pageReady.current ||
      renderGeneration !== generation.current ||
      renderIntent !== intent.current
    )
      return;
    invalidateTarget();
    const handle = parseRealmBanTarget(query, window.location.origin);
    if (!handle) {
      setTarget({ state: 'invalid' });
      return;
    }
    const controller = new AbortController();
    const ticket = gate.ticket();
    const readGeneration = generation.current;
    lookup.current = controller;
    const owns = () =>
      gate.owns(ticket) &&
      generation.current === readGeneration &&
      !controller.signal.aborted &&
      lookup.current === controller;
    setTarget({ state: 'pending' });
    let next: BanTargetState;
    try {
      await Promise.resolve();
      if (!owns()) return;
      next = await resolve(handle, controller.signal);
    } catch {
      next = { state: 'unavailable' };
    }
    if (!owns()) return;
    setTarget(next);
    if (next.state === 'signed-out') {
      pageReady.current = false;
      setView({ state: 'signed-out' });
      setQuery('');
      setReason('');
      setExpiryDraft('');
      setResult(null);
      setReceipts([]);
    }
  }

  async function submitBan(source: HTMLButtonElement) {
    const review = banReview.current;
    if (
      uncertain.current ||
      !selected ||
      !banConfirm ||
      target.state !== 'ready' ||
      !review ||
      !matchesReview(review, 'ban', selected.account.id)
    )
      return;
    const operation = acquire(source);
    if (!operation) return;
    const reviewed = selected;
    const command = Object.freeze({
      realmId,
      accountId: reviewed.account.id,
      reason,
      ...(review.expiresAt === undefined ? {} : { expiresAt: review.expiresAt }),
      action: 'ban' as const,
      idempotencyKey: crypto.randomUUID(),
    });
    const controller = new AbortController();
    lookup.current?.abort();
    lookup.current = controller;
    try {
      await Promise.resolve();
      if (!operation.owns()) return;
      let current: BanTargetState;
      try {
        current = await revalidateRealmBanTarget(resolve, reviewed, controller.signal);
      } catch {
        current = { state: 'unavailable' };
      }
      if (!operation.owns() || controller.signal.aborted || lookup.current !== controller) return;
      if (current.state !== 'ready') {
        invalidateTarget();
        setTarget(current);
        if (current.state === 'signed-out') {
          pageReady.current = false;
          setView({ state: 'signed-out' });
          setQuery('');
          setReason('');
          setExpiryDraft('');
          setResult(null);
          setReceipts([]);
        }
        return;
      }
      setTarget(current);
      // The same synchronous owner covers revalidation through the final send.
      await send({ input: command, reviewed: null }, operation);
    } finally {
      operation.release();
    }
  }

  async function reviewSelectedUnban(member: SelectedRealmMember, trigger: HTMLButtonElement) {
    if (!member.current() || uncertain.current) return;
    const operation = acquire();
    if (!operation) return;
    try {
      const cursor = pageRead.current.cursor;
      const request = { realmId, accountId: member.accountId, ...(cursor ? { cursor } : {}) };
      let observation;
      try {
        observation = admitRealmBanCurrent(request, await inspect(request));
      } catch {
        observation = { state: 'unavailable' } as const;
      }
      if (!operation.owns() || !member.current()) return;
      if (observation.state === 'current' || observation.state === 'absent') observeAccount(observation);
      if (observation.state !== 'current') {
        conflictAccount.current = member.accountId;
        setResult({ ok: false, reason: observation.state === 'absent' ? 'conflict' : observation.state });
        return;
      }
      const expectedEpisode = realmBanEpisodeForUnban(observation.ban, realmId);
      if (!expectedEpisode) {
        setResult({ ok: false, reason: 'unavailable' });
        return;
      }
      intent.current++;
      const review = makeReview('unban', member.accountId, trigger);
      const input = Object.freeze({
        realmId,
        accountId: member.accountId,
        reason: '',
        action: 'unban' as const,
        expectedEpisode,
        idempotencyKey: crypto.randomUUID(),
      });
      selectedReviewIntent.current = review;
      selectedReviewCommand.current = { review, input, ban: observation.ban };
      setSelectedReviewReason('');
      setSelectedReview('unban');
    } finally {
      operation.release();
    }
  }

  function editBanDraft(update: () => void) {
    if (!gate.current() || working.current || uncertain.current) return;
    intent.current++;
    reviewSequence.current++;
    banReview.current = null;
    unbanReview.current = null;
    focusRecovery.current = null;
    completedReview.current = null;
    selectedReviewIntent.current = null;
    selectedReviewCommand.current = null;
    setSelectedReview(null);
    setSelectedReviewReason('');
    setBanConfirm(false);
    update();
  }

  const disabled = busy || retry !== null;
  useMemberRefreshBlock(
    disabled ||
      view.state === 'loading' ||
      receipts.length > 0 ||
      selectedReview !== null ||
      confirm !== null ||
      banConfirm ||
      !!(query || reason || expiryDraft || selected) ||
      target.state === 'pending',
  );
  const lookupDisabled = disabled || !query.trim() || target.state === 'pending';
  const writeDenied =
    result &&
    !result.ok &&
    result.reason === view.state &&
    (view.state === 'forbidden' || view.state === 'signed-out' || view.state === 'closed');
  const peers = [
    ...(selectedMember?.realmId === realmId ? [selectedMember.accountId] : []),
    ...(view.state === 'ready'
      ? view.page.items.flatMap(({ accountId, actor }) => (actor ? [accountId, actor] : [accountId]))
      : []),
    ...receipts.flatMap(({ result }) =>
      result.action === 'ban'
        ? [result.ban.accountId, ...(result.ban.actor ? [result.ban.actor] : [])]
        : [result.accountId],
    ),
  ];
  const validExpiryDraft = realmBanExpiryFromDraft(expiryDraft) !== null;
  if (!visible || !gate.current()) return null;
  const banFields = (
    <>
      <Field>
        <FieldLabel htmlFor={`${id}-reason`}>{m.realm_bans_reason()}</FieldLabel>
        <Textarea
          ref={reasonField}
          id={`${id}-reason`}
          className="min-w-0 max-w-full"
          maxLength={1024}
          value={reason}
          disabled={disabled}
          onChange={(event) => editBanDraft(() => setReason(event.target.value))}
        />
      </Field>
      <BanExpiryField
        id={`${id}-ban-expiry`}
        value={expiryDraft}
        disabled={disabled}
        onChange={(value) => editBanDraft(() => setExpiryDraft(value))}
      />
    </>
  );
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="min-w-0 space-y-5 wrap-anywhere"
      aria-busy={busy || view.state === 'loading'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 ref={pageHeading} tabIndex={-1} id={`${id}-title`} className="text-xl font-semibold">
            {m.realm_bans_heading()}
          </h2>
          {view.state === 'ready' && view.page.context?.state === 'available' ? (
            <p className="text-sm text-muted-foreground">
              <bdi>{view.page.context.realmTitle}</bdi>
            </p>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          {view.state === 'ready' ? (
            <Button
              type="button"
              variant="outline"
              className={realmBanActionClass}
              disabled={disabled}
              onClick={(event) => browse('refresh', windows.current.active.cursor, keyboardActivationSource(event))}
            >
              {m.realm_bans_refresh()}
            </Button>
          ) : null}
          {view.state === 'invalid-cursor' || view.state === 'unavailable' ? (
            <Button
              ref={restartAction}
              type="button"
              variant="outline"
              className={realmBanActionClass}
              disabled={disabled}
              onClick={(event) => browse('restart', undefined, keyboardActivationSource(event))}
            >
              {m.realm_bans_restart()}
            </Button>
          ) : null}
        </div>
      </div>
      {busy ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.realm_bans_loading()}
        </p>
      ) : null}
      {result && !result.ok && !writeDenied ? (
        <div
          role="alert"
          tabIndex={-1}
          id={`${id}-outcome`}
          className="scroll-my-24 space-y-3 rounded-xl border border-destructive/30 p-4 text-sm"
        >
          <p>{writeMessage(result.reason)}</p>
          {result.reason === 'conflict' &&
            view.state === 'ready' &&
            verified &&
            verified.accountId === conflictAccount.current && (
              <>
                <RealmBanIdentity accountId={verified.accountId} peers={peers} exact />
                <p>{verified.status === 'current' ? m.realm_bans_active() : m.realm_bans_inspect_absent()}</p>
              </>
            )}
          {retry ? (
            <>
              <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
                <p>{retry.action === 'ban' ? m.realm_bans_ban() : m.realm_bans_unban()}</p>
                {retry.action === 'ban' && selected?.account.id === retry.accountId ? (
                  <TargetPreview target={selected} />
                ) : null}
                <RealmBanIdentity accountId={retry.accountId} identity={retryCommand?.reviewed} peers={peers} exact />
                {verified?.accountId === retry.accountId && (
                  <div role="status">
                    <p>{m.my_realms_standing_label()}</p>
                    <p>{verified.status === 'current' ? m.realm_bans_active() : m.realm_bans_inspect_absent()}</p>
                  </div>
                )}
                {retry.action === 'ban' ? (
                  <>
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {m.realm_bans_reason()}: {retry.reason || m.realm_bans_no_reason()}
                    </p>
                    <dl>
                      <BanExpiryDetail expiresAt={retry.expiresAt} />
                    </dl>
                  </>
                ) : null}
              </div>
              <Button
                type="button"
                variant="outline"
                className={realmBanActionClass}
                disabled={busy || view.state !== 'ready'}
                onClick={(event) => void change(retry, event.currentTarget)}
              >
                {m.realm_bans_retry()}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
      {view.state !== 'ready' ? (
        <div className="space-y-3 rounded-xl bg-muted/40 p-4">
          <p
            ref={readStatus}
            tabIndex={-1}
            role={writeDenied ? 'alert' : 'status'}
            className="scroll-my-24 text-sm text-muted-foreground"
          >
            {readMessage(view.state)}
          </p>
          {view.state === 'unavailable' ? (
            <Button
              ref={retryReadAction}
              type="button"
              variant="outline"
              className={realmBanActionClass}
              disabled={disabled}
              onClick={(event) => {
                if (!gate.current() || generation.current !== renderGeneration) return;
                browse(
                  pageRead.current.direction ?? 'refresh',
                  pageRead.current.cursor,
                  keyboardActivationSource(event),
                  true,
                );
              }}
            >
              {m.realm_bans_read_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {receipts.length > 0 && (view.state === 'ready' || view.state === 'loading' || view.state === 'unavailable') ? (
        <div className="divide-y border-t">
          {receipts.map((receipt, index) => (
            <RealmBanOutcome
              key={receipt.input.idempotencyKey}
              result={receipt.result}
              reviewed={receipt.reviewed}
              status={
                index === 0 && view.state === 'ready' && verified?.accountId === receipt.input.accountId
                  ? verified.status
                  : undefined
              }
              latest={index === 0}
              peers={peers}
              {...(receipt.result === result ? { boundaryId: `${id}-outcome` } : {})}
              {...(view.state === 'ready' &&
              !disabled &&
              inspect !== unavailableRealmBanCurrent &&
              (index === 0 || receipt.input.accountId !== receipts[0]?.input.accountId)
                ? { inspect: (accountId: string) => inspectAccount.current?.(accountId) }
                : {})}
            />
          ))}
        </div>
      ) : null}
      {view.state === 'ready' ? (
        <>
          {selectedMember && selectedMember.realmId === realmId ? (
            <section
              aria-labelledby={`${id}-selected-member-heading`}
              className="min-w-0 space-y-3 rounded-xl bg-muted/40 p-4"
            >
              <h3 id={`${id}-selected-member-heading`} className="font-semibold">
                {m.realm_members_selected_account_in_realm({
                  account: selectedMember.label,
                  realm: selectedMember.realmLabel,
                })}
              </h3>
              {selectedMember.reference !== selectedMember.accountId ? (
                <bdi className="text-sm text-muted-foreground">
                  {selectedMember.accountKind ? '@' : ''}
                  {selectedMember.reference}
                </bdi>
              ) : (
                <ResourceIdentifier
                  label={m.realm_bans_details_account()}
                  value={selectedMember.accountId}
                  preview={selectedMember.preview}
                  peers={peers}
                />
              )}
              {selectedMember.advice.ban === 'available' ? (
                <>
                  {banFields}
                  <Button
                    type="button"
                    variant="outline"
                    className={realmBanActionClass}
                    disabled={disabled || !validExpiryDraft}
                    onClick={(event) => {
                      if (!gate.current() || !selectedMember.current() || working.current || uncertain.current) return;
                      const expiresAt = realmBanExpiryFromDraft(expiryNow.current);
                      if (expiresAt === null) return;
                      intent.current++;
                      const review = makeReview('ban', selectedMember.accountId, event.currentTarget, expiresAt);
                      const input = Object.freeze({
                        realmId,
                        accountId: selectedMember.accountId,
                        reason: reasonNow.current,
                        ...(expiresAt === undefined ? {} : { expiresAt }),
                        action: 'ban' as const,
                        idempotencyKey: crypto.randomUUID(),
                      });
                      selectedReviewIntent.current = review;
                      selectedReviewCommand.current = { review, input };
                      setSelectedReviewReason(input.reason);
                      setSelectedReview('ban');
                    }}
                  >
                    {m.realm_bans_ban()}
                  </Button>
                </>
              ) : null}
              {selectedMember.advice.unban === 'available' ? (
                <Button
                  type="button"
                  variant="outline"
                  className={realmBanActionClass}
                  disabled={disabled}
                  onClick={(event) => void reviewSelectedUnban(selectedMember, event.currentTarget)}
                >
                  {m.realm_bans_unban()}
                </Button>
              ) : null}
              {selectedMember.advice.ban === 'unknown' || selectedMember.advice.unban === 'unknown' ? (
                <p role="status" className="text-sm">
                  {m.realm_members_actions_unavailable()}
                </p>
              ) : null}
              {selectedReview && selectedMember.current() ? (
                <ManagementReview
                  title={selectedReview === 'ban' ? m.realm_bans_ban() : m.realm_bans_unban_confirm()}
                  destructive={selectedReview === 'ban'}
                  aria-labelledby={`${id}-selected-review`}
                >
                  <h4 id={`${id}-selected-review`} className="font-medium">
                    {selectedReview === 'ban' ? m.realm_bans_ban() : m.realm_bans_unban_confirm()}
                  </h4>
                  <MemberReviewTarget
                    account={selectedMember}
                    realmId={realmId}
                    realmLabel={selectedMember.realmLabel}
                  />
                  {selectedReview === 'ban' ? (
                    <>
                      <dl className="space-y-2 text-sm">
                        <ManagementField label={m.realm_bans_details_reason()}>
                          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                            {selectedReviewReason || m.realm_bans_no_reason()}
                          </p>
                        </ManagementField>
                        <BanExpiryDetail expiresAt={selectedReviewIntent.current?.expiresAt} />
                      </dl>
                    </>
                  ) : null}
                  {selectedReview === 'ban' ? (
                    <p className="text-sm">{m.realm_bans_help()}</p>
                  ) : selectedReviewCommand.current?.ban ? (
                    <RealmBanEpisodeView ban={selectedReviewCommand.current.ban} peers={peers} />
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className={realmBanActionClass}
                      disabled={disabled}
                      onClick={(event) => {
                        const review = selectedReviewIntent.current;
                        const command = selectedReviewCommand.current;
                        if (
                          !review ||
                          !command ||
                          command.review !== review ||
                          !selectedMember.current() ||
                          review.action !== selectedReview ||
                          !matchesReview(review, selectedReview, selectedMember.accountId)
                        )
                          return;
                        const account = command.ban?.account;
                        const reviewed =
                          account?.state === 'available' &&
                          account.label === selectedMember.label &&
                          (!account.handle || account.handle === selectedMember.reference);
                        void change(command.input, event.currentTarget, reviewed ? command.ban : null);
                      }}
                    >
                      {selectedReview === 'ban' ? m.realm_bans_confirm_ban() : m.realm_bans_confirm()}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className={realmBanActionClass}
                      disabled={disabled}
                      onClick={(event) => {
                        const review = selectedReviewIntent.current;
                        if (
                          !review ||
                          !selectedMember.current() ||
                          !matchesReview(review, selectedReview, selectedMember.accountId)
                        )
                          return;
                        const focused = document.activeElement === event.currentTarget;
                        if (review.action === 'ban') banReview.current = null;
                        else unbanReview.current = null;
                        selectedReviewIntent.current = null;
                        selectedReviewCommand.current = null;
                        setSelectedReviewReason('');
                        intent.current++;
                        recoverFocus(review, event.currentTarget, generation.current, focused);
                        setSelectedReview(null);
                      }}
                    >
                      {m.realm_bans_cancel()}
                    </Button>
                  </div>
                </ManagementReview>
              ) : null}
            </section>
          ) : null}
          <div className="min-w-0 divide-y divide-border border-y border-border">
            {!selectedMember ? (
              <details
                open={banOpen}
                onToggle={(event) => setBanOpen(event.currentTarget.open)}
                className="min-w-0 open:pb-4"
              >
                <NativeDisclosureSummary
                  id={`${id}-authoring-context`}
                  className="min-h-11 cursor-pointer content-center whitespace-normal wrap-anywhere font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {m.realm_bans_ban()}
                </NativeDisclosureSummary>
                <section aria-labelledby={`${id}-authoring-context`} className="min-w-0 space-y-4 pt-3">
                  <p className="max-w-prose text-sm text-muted-foreground">{m.realm_bans_help()}</p>
                  <form
                    className="min-w-0 max-w-xl space-y-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const expiresAt = realmBanExpiryFromDraft(expiryNow.current);
                      if (
                        expiresAt !== null &&
                        gate.current() &&
                        !working.current &&
                        !uncertain.current &&
                        !disabled &&
                        selected &&
                        banTrigger.current &&
                        !banConfirmNow.current
                      ) {
                        makeReview('ban', selected.account.id, banTrigger.current, expiresAt);
                        setBanConfirm(true);
                      }
                    }}
                  >
                    <Field>
                      <FieldLabel htmlFor={`${id}-account`}>{m.realm_bans_account()}</FieldLabel>
                      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                        <Input
                          className="min-w-0 sm:flex-1"
                          id={`${id}-account`}
                          onKeyDown={(event) => {
                            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                            event.preventDefault();
                            if (!event.repeat && !lookupDisabled && !selected) void findTarget();
                          }}
                          required
                          autoComplete="off"
                          spellCheck={false}
                          maxLength={2048}
                          aria-invalid={target.state === 'invalid' || undefined}
                          aria-describedby={
                            target.state === 'invalid' ? `${id}-target-status ${id}-target-help` : `${id}-target-help`
                          }
                          value={query}
                          disabled={disabled}
                          onChange={(event) => {
                            if (!gate.current() || working.current || uncertain.current) return;
                            invalidateTarget();
                            setQuery(event.target.value);
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className={realmBanActionClass}
                          disabled={lookupDisabled}
                          onClick={() => void findTarget()}
                        >
                          {m.realm_bans_target_lookup()}
                        </Button>
                      </div>
                      <p id={`${id}-target-help`} className="text-sm text-muted-foreground">
                        {m.realm_bans_target_help()}
                      </p>
                    </Field>
                    {target.state === 'ready' ? (
                      <div className="space-y-3">
                        <TargetPreview target={target.target} />
                        {selected ? (
                          <p role="status" className="text-sm">
                            {m.realm_bans_target_selected()}
                          </p>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            className={realmBanActionClass}
                            disabled={disabled}
                            onClick={() => {
                              if (!gate.current() || working.current || uncertain.current) return;
                              if (renderIntent !== intent.current || renderGeneration !== generation.current) return;
                              intent.current++;
                              reviewSequence.current++;
                              focusRecovery.current = null;
                              completedReview.current = null;
                              setSelected(target.target);
                              setBanConfirm(false);
                              reasonField.current?.focus();
                            }}
                          >
                            {m.realm_bans_target_select()}
                          </Button>
                        )}
                      </div>
                    ) : target.state !== 'idle' ? (
                      <p id={`${id}-target-status`} role="status" tabIndex={-1} className="scroll-my-24 text-sm">
                        {targetMessage(target.state)}
                      </p>
                    ) : null}
                    {banFields}
                    <Button
                      ref={banTrigger}
                      type="submit"
                      className={realmBanActionClass}
                      disabled={disabled || !selected || target.state !== 'ready' || !validExpiryDraft}
                    >
                      {m.realm_bans_ban()}
                    </Button>
                    {banConfirm && selected ? (
                      <ManagementReview
                        title={m.realm_bans_ban_confirm()}
                        destructive
                        aria-labelledby={`${id}-ban-confirm`}
                      >
                        <ContentItemHeading
                          level={3}
                          id={`${id}-ban-confirm`}
                          className="line-clamp-none font-medium leading-6"
                        >
                          {m.realm_bans_ban_confirm()}
                        </ContentItemHeading>
                        <TargetPreview target={selected} headingLevel={4} />
                        <dl className="min-w-0 text-sm">
                          <ManagementField label={m.realm_bans_details_account()}>
                            <RealmBanIdentity accountId={selected.account.id} peers={peers} fallbackLabel={false} />
                          </ManagementField>
                        </dl>
                        <p className="whitespace-pre-wrap wrap-anywhere text-sm">
                          {reason || m.realm_bans_no_reason()}
                        </p>
                        <dl className="text-sm">
                          <BanExpiryDetail expiresAt={banReview.current?.expiresAt} />
                        </dl>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            className={realmBanActionClass}
                            disabled={disabled}
                            onClick={(event) => void submitBan(event.currentTarget)}
                          >
                            {m.realm_bans_confirm_ban()}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            className={realmBanActionClass}
                            disabled={disabled}
                            onClick={(event) => {
                              const review = banReview.current;
                              if (
                                gate.current() &&
                                !working.current &&
                                review &&
                                matchesReview(review, 'ban', selected.account.id)
                              ) {
                                const focused = document.activeElement === event.currentTarget;
                                banReview.current = null;
                                intent.current++;
                                recoverFocus(review, event.currentTarget, generation.current, focused);
                                setBanConfirm(false);
                              }
                            }}
                          >
                            {m.realm_bans_cancel()}
                          </Button>
                        </div>
                      </ManagementReview>
                    ) : null}
                  </form>
                </section>
              </details>
            ) : null}
            <details
              open={inspectionOpen}
              onToggle={(event) => setInspectionOpen(event.currentTarget.open)}
              className="min-w-0 open:pb-4"
            >
              <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center whitespace-normal wrap-anywhere font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {m.realm_bans_inspect_heading()}
              </NativeDisclosureSummary>
              <div className="min-w-0 pt-3">
                <RealmBanCurrentControl
                  key={renderGeneration}
                  realmId={realmId}
                  inspect={inspect}
                  onObservation={observeAccount}
                  resolve={resolve}
                  inspectAccount={inspectAccount}
                  draftOwner={inspectionDraft}
                  peers={peers}
                  cursor={pageRead.current.cursor}
                  gate={gate}
                  disabled={disabled}
                  unban={(observation, trigger, source) => {
                    const expectedEpisode = realmBanEpisodeForUnban(observation.ban, realmId);
                    if (
                      !expectedEpisode ||
                      !gate.current() ||
                      working.current ||
                      uncertain.current ||
                      renderGeneration !== generation.current ||
                      observation.input.realmId !== realmId ||
                      observation.input.cursor !== pageRead.current.cursor ||
                      observation.ban.accountId !== observation.input.accountId
                    )
                      return;
                    makeReview('unban', observation.input.accountId, trigger);
                    void change(
                      {
                        realmId,
                        accountId: observation.input.accountId,
                        action: 'unban',
                        expectedEpisode,
                        reason: '',
                        idempotencyKey: crypto.randomUUID(),
                      },
                      source,
                      observation.ban,
                    );
                  }}
                />
              </div>
            </details>
          </div>
          <section aria-labelledby={`${id}-current-heading`} className="min-w-0 space-y-4">
            <h3 ref={currentListHeading} tabIndex={-1} id={`${id}-current-heading`} className="font-semibold">
              {m.realm_bans_current()}
            </h3>
            {view.page.items.some((ban) => realmBanEpisodeForUnban(ban, realmId)) ? (
              <p className="text-sm text-muted-foreground">{m.realm_bans_native_advice()}</p>
            ) : null}
            {view.page.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{m.realm_bans_empty()}</p>
            ) : (
              <ul role="list" aria-label={m.realm_bans_current()} className="min-w-0">
                {view.page.items.map((ban) => (
                  <ManagementRow
                    key={ban.accountId}
                    title={
                      <span id={`${id}-target-${ban.accountId}`}>
                        <RealmBanEpisodeIdentity ban={ban} peers={peers} />
                      </span>
                    }
                    headingLevel={4}
                    actions={
                      <Button
                        type="button"
                        variant="outline"
                        className={realmBanActionClass}
                        aria-describedby={`${id}-target-${ban.accountId}`}
                        disabled={disabled || !realmBanEpisodeForUnban(ban, realmId)}
                        onClick={(event) => {
                          if (
                            gate.current() &&
                            !working.current &&
                            !uncertain.current &&
                            renderGeneration === generation.current &&
                            realmBanEpisodeForUnban(ban, realmId)
                          ) {
                            intent.current++;
                            makeReview('unban', ban.accountId, event.currentTarget);
                            setConfirm(copyRealmBanEpisode(ban));
                          }
                        }}
                      >
                        {m.realm_bans_unban()}
                      </Button>
                    }
                  >
                    <div className="min-w-0 space-y-2">
                      {confirm === ban.accountId ? (
                        <ManagementReview
                          title={m.realm_bans_unban_confirm()}
                          aria-labelledby={`${id}-unban-${ban.accountId}`}
                        >
                          <ContentItemHeading
                            level={4}
                            id={`${id}-unban-${ban.accountId}`}
                            className="line-clamp-none font-medium leading-6"
                          >
                            {m.realm_bans_unban_confirm()}
                          </ContentItemHeading>
                          {confirmedEpisode?.accountId === ban.accountId ? (
                            <RealmBanEpisodeView ban={confirmedEpisode} review />
                          ) : null}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              className={realmBanActionClass}
                              disabled={disabled}
                              onClick={(event) => {
                                const review = unbanReview.current;
                                const expectedEpisode =
                                  confirmedEpisode?.accountId === ban.accountId
                                    ? realmBanEpisodeForUnban(confirmedEpisode, realmId)
                                    : undefined;
                                if (!review || !expectedEpisode || !matchesReview(review, 'unban', ban.accountId))
                                  return;
                                void change(
                                  {
                                    realmId,
                                    accountId: ban.accountId,
                                    reason: '',
                                    action: 'unban',
                                    expectedEpisode,
                                    idempotencyKey: crypto.randomUUID(),
                                  },
                                  event.currentTarget,
                                  confirmedEpisode,
                                );
                              }}
                            >
                              {m.realm_bans_confirm()}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              className={realmBanActionClass}
                              disabled={disabled}
                              onClick={(event) => {
                                const review = unbanReview.current;
                                if (
                                  gate.current() &&
                                  !working.current &&
                                  review &&
                                  matchesReview(review, 'unban', ban.accountId)
                                ) {
                                  const focused = document.activeElement === event.currentTarget;
                                  unbanReview.current = null;
                                  intent.current++;
                                  recoverFocus(review, event.currentTarget, generation.current, focused);
                                  setConfirm(null);
                                }
                              }}
                            >
                              {m.realm_bans_cancel()}
                            </Button>
                          </div>
                        </ManagementReview>
                      ) : (
                        <RealmBanEpisodeView ban={ban} peers={peers} />
                      )}
                    </div>
                  </ManagementRow>
                ))}
              </ul>
            )}
            <VisitedPageNavigation
              section={m.realm_bans_current()}
              current={windows.current.active.cursor}
              offered={view.page.next}
              trail={windows.current.trail}
              busy={disabled}
              onSelect={(cursor, move, trigger, keyboard) =>
                browse(move === 'first' ? 'restart' : move, cursor, keyboard ? trigger : undefined)
              }
            />
            {windows.current.trail.page !== 1 &&
            windows.current.active.cursor &&
            windows.current.trail.prior.length === 0 ? (
              <p className="text-sm text-muted-foreground">{m.realm_bans_history_discarded()}</p>
            ) : null}
          </section>
        </>
      ) : null}
    </section>
  );
}
