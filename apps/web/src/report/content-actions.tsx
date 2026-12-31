import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { ContentActionLayout, ContentActions, ContentActionTrigger } from '@rezics/ui/content-actions';
import { Dialog, DialogContent, DialogTitle, DialogTrigger, DialogDescription } from '@rezics/ui/shadcn/dialog';
import { FormActions } from '@rezics/ui/form-layout';
import type { MenuEntry } from '@rezics/ui/menu';
import { ShareLinkField } from '../media/share-link-field';
import type { ReportDialogLabels, ReportSubmission } from '@rezics/ui/report-dialog';
import { pathMenuEntry } from '../paths/menu';
import { FlagIcon, Share2Icon } from 'lucide-react';
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type RefObject,
} from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { FavoriteMenu } from '../favorites/menu';
import { sessionQuery } from '../session/query';
import { sendReport } from './actions';
import type { ReportRuleRef } from './rule-ref';
import type { ReportRuleSource } from './rule-options';
import { useReportRules } from './use-report-rules';
import { ReportMarker, reportTargetKind, submittedReason } from './submission';
import { parseManuscriptSelection, type ManuscriptSelection, type ReportTarget } from './draft';
import type { ReportResult } from './submit.server';
import { Verification, type VerificationConfig } from './turnstile';
import type { OperationLease } from '../reader/lifetime/index';

type SessionRecord = {
  state?: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable' | string;
  subject?: string | null;
  csrfToken?: string | null;
};

type SessionAuthority = {
  available: boolean;
  session: SessionRecord | undefined;
  fingerprint: string;
};

type SessionObservation = {
  id: number;
  subscribe: (notify: () => void) => () => void;
  snapshot: () => number;
  read: () => SessionAuthority;
};

let observationId = 0;
const useClientLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

function sessionFingerprint(session: SessionRecord | undefined, available: boolean): string {
  return JSON.stringify([available, session?.state ?? 'unknown', session?.subject ?? null, session?.csrfToken ?? null]);
}

/** Watch only the session already in QueryClient. A cache success is an ownership event, even when its data echoes. */
function observeSession(client: QueryClient | undefined): SessionObservation {
  let revision = 0;
  return {
    id: ++observationId,
    subscribe(notify) {
      if (!client) return () => {};
      return client.getQueryCache().subscribe((event) => {
        const query = 'query' in event ? event.query : undefined;
        if (!query || query.queryKey.length !== 1 || query.queryKey[0] !== sessionQuery.queryKey[0]) return;
        const ownershipEvent =
          event.type === 'added' ||
          event.type === 'removed' ||
          (event.type === 'updated' &&
            (event.action.type === 'success' || event.action.type === 'setState' || event.action.type === 'error'));
        if (!ownershipEvent) return;
        revision += 1;
        notify();
      });
    },
    snapshot: () => revision,
    read() {
      const state = client?.getQueryState(sessionQuery.queryKey);
      const session = client?.getQueryData<SessionRecord>(sessionQuery.queryKey);
      const available = state?.status === 'success' && session !== undefined;
      return { available, session, fingerprint: sessionFingerprint(session, available) };
    },
  };
}

function reportCredential(authority: SessionAuthority): { csrfToken: string } | null {
  if (!authority.available || !authority.session) return null;
  if (authority.session.state === 'signed-out') return { csrfToken: '' };
  if (
    authority.session.state === 'signed-in' &&
    typeof authority.session.subject === 'string' &&
    authority.session.subject.length > 0 &&
    typeof authority.session.csrfToken === 'string' &&
    authority.session.csrfToken.length > 0
  )
    return { csrfToken: authority.session.csrfToken };
  return null;
}

function reportLeaseMatchesAuthority(
  lease: OperationLease<'report'> | undefined,
  authority: SessionAuthority,
): boolean {
  return (
    !lease ||
    (lease.current() &&
      lease.reader === authority.session?.subject &&
      lease.credential() === authority.session?.csrfToken)
  );
}

type RetainedReport = {
  target: ReportTarget;
  revisionId?: string;
  profileVersion?: string;
  manuscript?: ManuscriptSelection;
  reason: ReportSubmission['reason'];
  ruleRef?: ReportRuleRef;
  details: string;
  key: string;
  sender: string | null;
  credential: string;
  sessionFingerprint: string;
  sessionRevision: number;
  commandLease?: OperationLease<'report'>;
};

function retainedReportData(attempt: RetainedReport, botToken: string) {
  return {
    target: attempt.target,
    ...(attempt.revisionId !== undefined ? { revisionId: attempt.revisionId } : {}),
    ...(attempt.profileVersion !== undefined ? { profileVersion: attempt.profileVersion } : {}),
    ...(attempt.manuscript ? { manuscript: { ...attempt.manuscript } } : {}),
    reason: attempt.reason,
    ...(attempt.ruleRef ? { ruleRef: { ...attempt.ruleRef } } : {}),
    ...(attempt.details ? { evidence: attempt.details } : {}),
    botToken,
    idempotencyKey: attempt.key,
  };
}

let nextReportLeaseId = 1;
const reportLeaseIds = new WeakMap<object, number>();

function reportLeaseId(lease: OperationLease<'report'> | undefined): number | null {
  if (!lease) return null;
  let id = reportLeaseIds.get(lease);
  if (!id) {
    id = nextReportLeaseId++;
    reportLeaseIds.set(lease, id);
  }
  return id;
}

function reportContext(kind: ResourceActionTarget['kind'], shareTitle?: string) {
  if (kind !== 'thread' && kind !== 'post' && kind !== 'subject') return m.report_description();
  const label = reportTargetKind(kind);
  // Keep long unbroken words from widening the shared dialog on phones.
  const title = shareTitle
    ?.trim()
    .replace(/^(.{100}).+$/su, '$1…')
    .replace(/([\p{Script=Latin}\d]{18})(?=[\p{Script=Latin}\d])/gu, '$1\u200b');
  const context = title ? `${label} · ${title}` : label;
  return `${context} — ${m.report_description()}`;
}

function labels(title: string, description: string): ReportDialogLabels {
  return {
    title,
    description,
    reasons: m.report_reasons(),
    realmRule: m.report_realm_rule(),
    otherReasons: m.report_other_reasons(),
    ruleLabel: m.report_rule_label(),
    offTopic: m.report_off_topic(),
    offTopicDescription: m.report_off_topic_description(),
    inappropriate: m.report_inappropriate(),
    inappropriateDescription: m.report_inappropriate_description(),
    spam: m.report_spam(),
    spamDescription: m.report_spam_description(),
    illegal: m.report_illegal(),
    illegalDescription: m.report_illegal_description(),
    other: m.report_other(),
    otherDescription: m.report_other_description(),
    details: m.report_details(),
    detailsRequiredHint: m.report_details_hint(),
    characterCount: m.report_count(),
    characterCountText: m.report_count_text({ count: '{count}', max: '{max}' }),
    verification: m.report_verification(),
    submit: m.report_submit(),
    submitting: m.report_submitting(),
    cancel: m.report_cancel(),
    success: m.report_success(),
    successDescription: m.report_success_description(),
    failure: m.report_unavailable(),
  };
}

function refusalText(result: Extract<ReportResult, { ok: false }>): string {
  switch (result.reason) {
    case 'closed':
      return m.platform_closed_message();
    case 'forbidden':
      return m.report_forbidden();
    case 'invalid':
      return m.report_invalid();
    case 'rule-unavailable':
      return m.report_rule_unavailable();
    case 'profile-unavailable':
      return m.report_profile_unavailable();
    case 'rate-limited':
      return m.report_rate_limited({ seconds: result.retryAfter ?? 1 });
    default:
      return m.report_unavailable();
  }
}

type OwnerToken = { key: string; value: object };
type CopyFocusIntent = {
  active: boolean;
  claimed: boolean;
  allowTriggerRestore: boolean;
  dispose: () => void;
};
type CopyResult =
  | { kind: 'copied' }
  | { kind: 'manual'; url: string; isCurrent: () => boolean; focusIntent: CopyFocusIntent | null };

type ReportActionLabels = { moreActions: string; report: string; target?: string };

export type ReportEntry = Readonly<{
  title: string;
  description: string;
  detailsHint: string;
  evidence: string;
}>;

const reportEvidenceLimit = 4096;

const evidenceSeparator = '\n\n';
type ResourceActionTarget = ReportTarget | { kind: 'zone' | 'collection' | 'conversation'; id: string };

/** One menu for a disclosed resource, independent of its placement on a page or in a feed. */
export function ResourceMoreActions({
  target,
  ruleSource,
  revisionId,
  profileVersion,
  manuscript: selection,
  verification: reportVerification,
  extraEntries,
  triggerRef,
  reportEntry,
  canonicalHref,
  shareTitle,
  contentTitle,
  showCopyLink = true,
  commandLease,
  labels: actionLabels,
  favoriteMode,
  favoriteSource,
  sourceIsCurrent,
  waitingForReader = false,
  canStartReport = true,
}: {
  target: ResourceActionTarget;
  ruleSource?: ReportRuleSource | undefined;
  revisionId?: string;
  profileVersion?: string;
  manuscript?: ManuscriptSelection;
  verification?: VerificationConfig | undefined;
  extraEntries?: MenuEntry[];
  triggerRef?: RefObject<HTMLButtonElement | null>;
  /** An additional report with fixed evidence about the exact resource shown. */
  reportEntry?: ReportEntry;
  /** The admitted share destination for this target. */
  canonicalHref?: string;
  shareTitle?: string | undefined;
  /** Visible row identity only. Does not authorize sharing or supply report evidence. */
  contentTitle?: string | undefined;
  showCopyLink?: boolean;
  /** Optional original native operation lease for a mounted contribution action. */
  commandLease?: OperationLease<'report'>;
  labels?: ReportActionLabels;
  favoriteMode?: 'collection' | 'none';
  /** The open page can supply its title for save confirmations even when it owns a separate share dialog. */
  favoriteSource?: string | undefined;
  sourceIsCurrent?: () => boolean;
  /** A read can show public content before its session-bound actions are admitted. */
  waitingForReader?: boolean;
  /** Current native advice gates new reports while an admitted uncertain report keeps its owner. */
  canStartReport?: boolean;
}) {
  // Parse a detached selection before capturing the form, proof and any uncertain retry.
  const manuscript = target.kind === 'manuscript' ? parseManuscriptSelection(target.id, revisionId, selection) : null;
  const verification =
    reportVerification?.sitekey &&
    (target.kind === 'manuscript' ? manuscript && profileVersion === undefined : selection === undefined) &&
    target.kind !== 'zone' &&
    target.kind !== 'collection' &&
    target.kind !== 'conversation' &&
    (target.kind !== 'account' || profileVersion)
      ? reportVerification
      : undefined;
  const client = useContext(QueryClientContext);
  const observation = useMemo(() => observeSession(client), [client]);
  const sessionRevision = useSyncExternalStore(observation.subscribe, observation.snapshot, () => 0);
  const authority = observation.read();
  const ownerKey = JSON.stringify([
    observation.id,
    sessionRevision,
    authority.fingerprint,
    target.kind,
    target.id,
    ruleSource?.kind,
    ruleSource?.id,
    favoriteMode ?? null,
    revisionId ?? null,
    profileVersion ?? null,
    manuscript,
    reportEntry?.evidence ?? null,
    canonicalHref ?? null,
    shareTitle ?? null,
    showCopyLink,
    verification?.sitekey ?? null,
    verification?.scriptUrl ?? null,
    reportLeaseId(commandLease),
  ]);
  const ownerRef = useRef<OwnerToken | null>(null);
  if (!ownerRef.current || ownerRef.current.key !== ownerKey) ownerRef.current = { key: ownerKey, value: {} };
  const owner = ownerRef.current;

  if (!showCopyLink && !verification && !extraEntries?.length) return null;
  if (waitingForReader)
    return (
      <ContentActionTrigger
        contentTitle={contentTitle}
        aria-busy
        aria-label={actionLabels?.moreActions ?? m.report_more()}
        disabled
      />
    );

  return (
    <ReportActionsVisit
      key={ownerKey}
      activeOwner={ownerRef}
      owner={owner.value}
      observation={observation}
      sessionRevision={sessionRevision}
      sessionFingerprint={authority.fingerprint}
      target={target}
      ruleSource={ruleSource}
      {...(revisionId !== undefined ? { revisionId } : {})}
      {...(profileVersion !== undefined ? { profileVersion } : {})}
      {...(manuscript ? { manuscript } : {})}
      verification={verification}
      showCopyLink={showCopyLink}
      shareTitle={shareTitle}
      contentTitle={contentTitle}
      canStartReport={canStartReport}
      actionLabels={actionLabels}
      favoriteMode={favoriteMode}
      favoriteSource={favoriteSource}
      sourceIsCurrent={sourceIsCurrent}
      {...(commandLease ? { commandLease } : {})}
      {...(extraEntries ? { extraEntries } : {})}
      {...(triggerRef ? { triggerRef } : {})}
      {...(reportEntry ? { reportEntry } : {})}
      {...(canonicalHref ? { canonicalHref } : {})}
    />
  );
}

function ReportActionsVisit({
  activeOwner,
  owner,
  observation,
  sessionRevision,
  sessionFingerprint: admittedFingerprint,
  target,
  ruleSource,
  revisionId,
  profileVersion,
  manuscript,
  verification,
  canStartReport,
  extraEntries,
  triggerRef,
  reportEntry,
  canonicalHref,
  shareTitle,
  contentTitle,
  showCopyLink,
  commandLease,
  actionLabels,
  favoriteMode,
  favoriteSource,
  sourceIsCurrent,
}: {
  activeOwner: MutableRefObject<OwnerToken | null>;
  owner: object;
  observation: SessionObservation;
  sessionRevision: number;
  sessionFingerprint: string;
  target: ResourceActionTarget;
  ruleSource?: ReportRuleSource | undefined;
  revisionId?: string;
  profileVersion?: string;
  manuscript?: ManuscriptSelection;
  verification: VerificationConfig | undefined;
  canStartReport: boolean;
  actionLabels: ReportActionLabels | undefined;
  favoriteMode: 'collection' | 'none' | undefined;
  favoriteSource: string | undefined;
  sourceIsCurrent: (() => boolean) | undefined;
  extraEntries?: MenuEntry[];
  triggerRef?: RefObject<HTMLButtonElement | null>;
  reportEntry?: ReportEntry;
  canonicalHref?: string;
  shareTitle?: string | undefined;
  contentTitle: string | undefined;
  showCopyLink: boolean;
  commandLease?: OperationLease<'report'>;
}) {
  // A closed row menu must not issue a personal state request for every hit.
  const inline = useContext(ContentActionLayout) === 'inline';
  const [requestedFavorites, requestFavorites] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [activeReportEntry, setActiveReportEntry] = useState<ReportEntry>();
  // A new open also retires retained shared form handlers from the previous ceremony.
  const [ceremony, setCeremony] = useState(0);
  const ceremonyRef = useRef(0);
  const reportOpenRef = useRef(false);
  const openIncarnation = useRef(0);
  // Equal token bytes from a later vendor callback do not re-admit an older submit closure.
  const [token, setToken] = useState({ value: '', revision: 0 });
  const tokenRef = useRef('');
  const tokenRevision = useRef(0);
  const idempotencyKey = useRef('');
  const [reportId, setReportId] = useState<string | null>(null);
  const reportAttemptRef = useRef<RetainedReport | null>(null);
  const [uncertainReport, setUncertainReport] = useState<RetainedReport | null>(null);
  const [retryingReport, setRetryingReport] = useState(false);
  const retryingReportRef = useRef(false);
  const [recovered, setRecovered] = useState(false);
  const receiptLink = useRef<HTMLAnchorElement>(null);
  const restoreAfterRecovery = useRef(false);
  const receiptDescription = useId();
  const retryReset = useRef<(() => void) | null>(null);
  const [retryRound, setRetryRound] = useState(0);
  const retryProofRef = useRef<{ value: string } | null>(null);
  const [retryProof, setRetryProof] = useState<{ value: string } | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const reset = useRef<(() => void) | null>(null);
  const mounted = useRef(false);
  const localTrigger = useRef<HTMLButtonElement>(null);
  const copyTrigger = triggerRef ?? localTrigger;
  const copyField = useRef<HTMLTextAreaElement>(null);
  const copyAttempt = useRef(0);
  const keyboardCopyActivation = useRef<CopyFocusIntent | null>(null);
  const copyFocusIntent = useRef<CopyFocusIntent | null>(null);
  const copyFieldId = useId();
  const copyStatusId = useId();
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const { kind: reportKind, id: reportTargetId } = target;
  const showReport = verification !== undefined;
  const resourceReportLabel = actionLabels?.report ?? (target.kind === 'realm' ? m.report_realm_title() : undefined);

  const cancelCopyFocusIntent = useCallback((intent: CopyFocusIntent | null = copyFocusIntent.current) => {
    if (!intent) return;
    intent.active = false;
    intent.dispose();
    if (keyboardCopyActivation.current === intent) keyboardCopyActivation.current = null;
    if (copyFocusIntent.current === intent) copyFocusIntent.current = null;
  }, []);

  const armKeyboardCopyIntent = useCallback(() => {
    cancelCopyFocusIntent();
    const doc = copyTrigger.current?.ownerDocument;
    if (!doc) return;

    let intent: CopyFocusIntent;
    const cancel = () => cancelCopyFocusIntent(intent);
    const onFocusIn = (event: FocusEvent) => {
      if (event.target === copyTrigger.current && intent.allowTriggerRestore) {
        intent.allowTriggerRestore = false;
        return;
      }
      cancel();
    };
    intent = {
      active: true,
      claimed: false,
      allowTriggerRestore: true,
      dispose: () => {
        doc.removeEventListener('pointerdown', cancel, true);
        doc.removeEventListener('keydown', cancel, true);
        doc.removeEventListener('focusin', onFocusIn, true);
      },
    };
    keyboardCopyActivation.current = intent;
    copyFocusIntent.current = intent;
    doc.addEventListener('pointerdown', cancel, true);
    doc.addEventListener('keydown', cancel, true);
    doc.addEventListener('focusin', onFocusIn, true);
  }, [cancelCopyFocusIntent]);

  const onCopyMenuKeyDownCapture = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const menuItem = target.closest('[role="menuitem"], button');
    const label = menuItem?.getAttribute('aria-label') ?? menuItem?.textContent?.trim();
    if (label === m.report_copy() || (shareTitle && label === m.thread_reading_share())) armKeyboardCopyIntent();
  };

  useClientLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // StrictMode also cleans up the initial closed mount before its menu can open.
      if (reportOpenRef.current) openIncarnation.current += 1;
      reportOpenRef.current = false;
      tokenRevision.current += 1;
      tokenRef.current = '';
      idempotencyKey.current = '';
      cancelCopyFocusIntent();
      copyAttempt.current += 1;
    };
  }, [cancelCopyFocusIntent]);

  const currentOwner = useCallback(() => {
    if (!mounted.current || activeOwner.current?.value !== owner || (sourceIsCurrent && !sourceIsCurrent()))
      return false;
    if (observation.snapshot() !== sessionRevision) return false;
    const authority = observation.read();
    return authority.fingerprint === admittedFingerprint && reportLeaseMatchesAuthority(commandLease, authority);
  }, [activeOwner, admittedFingerprint, commandLease, observation, owner, sessionRevision, sourceIsCurrent]);

  const currentOpen = useCallback(
    (incarnation: number) => currentOwner() && reportOpenRef.current && openIncarnation.current === incarnation,
    [currentOwner],
  );

  const currentAuthority = observation.read();
  const canReport =
    showReport &&
    canStartReport &&
    (target.kind !== 'account' || currentAuthority.session?.state === 'signed-in') &&
    Boolean(reportCredential(currentAuthority)) &&
    currentAuthority.fingerprint === admittedFingerprint &&
    reportLeaseMatchesAuthority(commandLease, currentAuthority);
  const renderIncarnation = openIncarnation.current;

  const { rules, retry: refreshRules } = useReportRules(
    reportOpen && canReport && !activeReportEntry && (reportKind === 'thread' || reportKind === 'post')
      ? (ruleSource ?? { kind: reportKind, id: reportTargetId })
      : undefined,
    renderIncarnation,
    currentAuthority.session?.subject ?? null,
    currentOpen,
  );

  const isRetainedReportCurrent = useCallback(
    (attempt: RetainedReport) => {
      if (reportAttemptRef.current !== attempt || !currentOwner()) return false;
      if (observation.snapshot() !== attempt.sessionRevision) return false;
      const authority = observation.read();
      return (
        authority.fingerprint === attempt.sessionFingerprint &&
        (authority.session?.subject ?? null) === attempt.sender &&
        attempt.commandLease === commandLease &&
        reportLeaseMatchesAuthority(attempt.commandLease, authority) &&
        (!attempt.commandLease || attempt.commandLease.credential() === attempt.credential)
      );
    },
    [commandLease, currentOwner, observation],
  );

  const closeReportForRecovery = useCallback(() => {
    reportOpenRef.current = false;
    openIncarnation.current += 1;
    tokenRevision.current += 1;
    tokenRef.current = '';
    reset.current = null;
    setToken({ value: '', revision: tokenRevision.current });
    setReportOpen(false);
  }, []);

  const updateRetryProof = useCallback((value: string) => {
    // A later callback retires earlier retry handlers even if the provider echoes a token.
    retryProofRef.current = value ? { value } : null;
    setRetryProof(retryProofRef.current);
  }, []);

  // Disabling the submitting button can move focus to the document before the response arrives.
  useEffect(() => {
    if (uncertainReport || !restoreAfterRecovery.current) return;
    restoreAfterRecovery.current = false;
    const target = receiptLink.current ?? copyTrigger.current;
    if (target?.isConnected && target.ownerDocument.activeElement === target.ownerDocument.body) target.focus();
  }, [uncertainReport, copyTrigger]);

  const retryRetainedReport = useCallback(async () => {
    const attempt = uncertainReport;
    if (!retryProof || retryProofRef.current !== retryProof || retryingReportRef.current) return;
    if (!attempt || !canReport || !isRetainedReportCurrent(attempt)) return;
    // Only the proof changes. Anonymous admission consumes it before receipt lookup.
    restoreAfterRecovery.current = true;
    retryingReportRef.current = true;
    updateRetryProof('');
    setRetryRound((round) => round + 1);
    setRetryingReport(true);
    setRetryError(null);
    let result: ReportResult;
    try {
      result = await sendReport({
        data: retainedReportData(attempt, retryProof.value),
        headers: { 'X-CSRF-Token': attempt.credential },
      });
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    retryingReportRef.current = false;
    setRetryingReport(false);
    if (!isRetainedReportCurrent(attempt)) return;
    if (!result.ok) {
      // A refusal of this retry cannot settle the earlier delivery.
      restoreAfterRecovery.current = false;
      setRetryError(refusalText(result));
      return;
    }
    reportAttemptRef.current = null;
    setUncertainReport(null);
    idempotencyKey.current = '';
    setRecovered(true);
    setReportId(result.reportId);
  }, [canReport, isRetainedReportCurrent, retryProof, uncertainReport, updateRetryProof]);

  const discardRetainedReport = useCallback(() => {
    if (!uncertainReport || reportAttemptRef.current !== uncertainReport || retryingReportRef.current) return;
    restoreAfterRecovery.current = true;
    reportAttemptRef.current = null;
    setUncertainReport(null);
    idempotencyKey.current = '';
    setRetryError(null);
    updateRetryProof('');
  }, [uncertainReport, updateRetryProof]);

  useEffect(() => {
    if (copyResult?.kind !== 'manual') return;
    const intent = copyResult.focusIntent;
    if (!intent) return;
    const frame = requestAnimationFrame(() => {
      const field = copyField.current;
      if (
        !intent.active ||
        !intent.claimed ||
        copyFocusIntent.current !== intent ||
        !copyResult.isCurrent() ||
        !field?.isConnected
      ) {
        cancelCopyFocusIntent(intent);
        return;
      }
      cancelCopyFocusIntent(intent);
      field.focus();
      field.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [cancelCopyFocusIntent, copyResult]);

  const retireCopyResult = useCallback(() => {
    cancelCopyFocusIntent();
    copyAttempt.current += 1;
    setCopyResult(null);
  }, [cancelCopyFocusIntent]);

  const updateToken = useCallback(
    (next: string) => {
      if (!currentOpen(renderIncarnation)) return;
      tokenRevision.current += 1;
      tokenRef.current = next;
      setToken({ value: next, revision: tokenRevision.current });
    },
    [currentOpen, renderIncarnation],
  );

  const startChallenge = useCallback(() => {
    if (!currentOpen(renderIncarnation)) return;
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
  }, [currentOpen, renderIncarnation]);

  const changeReportOpen = useCallback(
    (next: boolean, entry?: ReportEntry) => {
      if (!currentOwner() || renderIncarnation !== openIncarnation.current) return;
      if (next) {
        if (!canReport) return;
        if (reportAttemptRef.current) return;
        if (reportOpenRef.current) return;
        retireCopyResult();
        reportOpenRef.current = true;
        openIncarnation.current += 1;
        ceremonyRef.current += 1;
        tokenRevision.current += 1;
        tokenRef.current = '';
        idempotencyKey.current = crypto.randomUUID();
        reset.current = null;
        setToken({ value: '', revision: tokenRevision.current });
        setCeremony(ceremonyRef.current);
        setReportId(null);
        setRecovered(false);
        setRetryError(null);
        setActiveReportEntry(entry);
        setReportOpen(true);
        return;
      }

      if (renderIncarnation !== openIncarnation.current || !reportOpenRef.current) return;
      retireCopyResult();
      reportOpenRef.current = false;
      openIncarnation.current += 1;
      tokenRevision.current += 1;
      tokenRef.current = '';
      idempotencyKey.current = '';
      reset.current = null;
      setToken({ value: '', revision: tokenRevision.current });
      setReportOpen(false);
    },
    [canReport, currentOwner, renderIncarnation, retireCopyResult],
  );

  const report = useCallback(
    async ({ reason, details, ruleRef }: ReportSubmission) => {
      const incarnation = renderIncarnation;
      const submittedToken = token.value;
      const submittedTokenRevision = token.revision;
      const submittedKey = idempotencyKey.current;
      const submittedReset = reset.current;
      if (reportKind === 'zone' || reportKind === 'collection' || reportKind === 'conversation')
        throw new Error(m.report_unavailable());
      const admittedTarget = { kind: reportKind, id: reportTargetId };
      const admittedRevision = revisionId;

      const currentVisit = () => currentOpen(incarnation) && idempotencyKey.current === submittedKey;
      const currentAttempt = () =>
        currentVisit() && tokenRef.current === submittedToken && tokenRevision.current === submittedTokenRevision;
      if (!currentAttempt() || !submittedToken || !submittedKey || !canReport) throw new Error(m.report_unavailable());

      const authority = observation.read();
      const credential = commandLease ? commandLease.credential() : reportCredential(authority)?.csrfToken;
      if (
        credential === null ||
        credential === undefined ||
        authority.fingerprint !== admittedFingerprint ||
        observation.snapshot() !== sessionRevision ||
        !reportLeaseMatchesAuthority(commandLease, authority)
      )
        throw new Error(m.report_unavailable());

      if (
        reason === 'realm_rule' &&
        (rules?.state !== 'available' ||
          ruleRef.postId !== rules.postId ||
          ruleRef.revisionId !== rules.revisionId ||
          !rules.sections.some((section) => section.blockId === ruleRef.blockId))
      )
        throw new Error(m.report_rule_unavailable());

      const evidence = activeReportEntry ? `${activeReportEntry.evidence}${evidenceSeparator}${details}` : details;
      if (evidence.length > reportEvidenceLimit) throw new Error(m.report_invalid());
      const attempt: RetainedReport = {
        target: admittedTarget,
        ...(admittedRevision !== undefined ? { revisionId: admittedRevision } : {}),
        ...(profileVersion !== undefined ? { profileVersion } : {}),
        ...(manuscript ? { manuscript } : {}),
        reason,
        ...(ruleRef ? { ruleRef: { ...ruleRef } } : {}),
        details: evidence,
        key: submittedKey,
        sender: authority.session?.subject ?? null,
        credential,
        sessionFingerprint: authority.fingerprint,
        sessionRevision,
        ...(commandLease ? { commandLease } : {}),
      };

      let result: ReportResult;
      try {
        result = await sendReport({
          data: retainedReportData(attempt, submittedToken),
          headers: { 'X-CSRF-Token': credential },
        });
      } catch {
        result = { ok: false, reason: 'unavailable' };
      }

      if (!currentVisit()) return;
      if (!result.ok && result.reason === 'unavailable') {
        // Expiry of the submitted proof does not settle an in-flight command.
        reportAttemptRef.current = attempt;
        setUncertainReport(attempt);
        setRetryError(null);
        closeReportForRecovery();
        throw new Error(m.report_unavailable());
      }
      if (!result.ok) {
        if (currentAttempt()) submittedReset?.();
        if (result.reason === 'rule-unavailable') {
          idempotencyKey.current = crypto.randomUUID();
          refreshRules();
        }
        throw new Error(refusalText(result));
      }
      setReportId(result.reportId);
    },
    [
      activeReportEntry,
      admittedFingerprint,
      canReport,
      closeReportForRecovery,
      commandLease,
      currentOpen,
      observation,
      reportKind,
      reportTargetId,
      rules,
      refreshRules,
      profileVersion,
      manuscript,
      renderIncarnation,
      revisionId,
      sessionRevision,
      token,
    ],
  );

  const sendLink = async (native: boolean) => {
    const activation = keyboardCopyActivation.current;
    keyboardCopyActivation.current = null;
    const focusIntent =
      activation?.active && !activation.claimed && copyFocusIntent.current === activation ? activation : null;
    if (focusIntent) focusIntent.claimed = true;
    else cancelCopyFocusIntent();

    const anchored = target.kind === 'post' || target.kind === 'thread';
    const url = canonicalHref
      ? new URL(canonicalHref, location.origin).href
      : `${location.origin}${location.pathname}${anchored ? `#${target.kind}-${target.id}` : ''}`;
    const attempt = ++copyAttempt.current;
    const admittedCeremony = ceremony;
    const admittedRender = renderIncarnation;
    const isCurrent = () =>
      copyAttempt.current === attempt &&
      ceremonyRef.current === admittedCeremony &&
      openIncarnation.current === admittedRender &&
      currentOwner();
    if (!isCurrent()) return;
    setCopyResult(null);
    try {
      if (native && shareTitle && navigator.share) {
        try {
          await navigator.share({ title: shareTitle, url });
          if (focusIntent) cancelCopyFocusIntent(focusIntent);
          return;
        } catch (error) {
          if (!isCurrent() || (error instanceof Error && error.name === 'AbortError')) {
            if (focusIntent) cancelCopyFocusIntent(focusIntent);
            return;
          }
        }
      }
      await navigator.clipboard.writeText(url);
      if (isCurrent()) setCopyResult({ kind: 'copied' });
      if (focusIntent) cancelCopyFocusIntent(focusIntent);
    } catch {
      if (isCurrent()) setCopyResult({ kind: 'manual', url, isCurrent, focusIntent });
      else if (focusIntent) cancelCopyFocusIntent(focusIntent);
    }
  };

  const closeCopyRecovery = () => {
    const returnFocus = copyResult?.kind === 'manual' && copyResult.isCurrent();
    retireCopyResult();
    if (returnFocus && copyTrigger.current?.isConnected) copyTrigger.current.focus();
  };

  const entries = [...(extraEntries ?? [])];
  if (shareTitle && canonicalHref && showCopyLink) {
    entries.unshift({
      type: 'item',
      label: m.thread_reading_share(),
      icon: <Share2Icon />,
      onSelect: () => void sendLink(true),
    });
  }
  if (target.kind !== 'manuscript' && canonicalHref && showCopyLink) {
    entries.push({ type: 'separator' }, pathMenuEntry({ kind: target.kind, id: target.id }));
  }
  if (showReport && reportEntry && reportEntry.evidence.length + evidenceSeparator.length < reportEvidenceLimit) {
    entries.push({
      type: 'item',
      label: reportEntry.title,
      icon: <FlagIcon />,
      disabled: !canReport || !!uncertainReport,
      onSelect: () => changeReportOpen(true, reportEntry),
    });
  }
  const offerReport = reportOpen || (canReport && !uncertainReport);
  if (showReport && !offerReport) {
    entries.push({
      type: 'item',
      label: resourceReportLabel ?? m.report_action(),
      icon: <FlagIcon />,
      disabled: true,
      onSelect: () => {},
    });
  }
  const dialogLabels = {
    ...labels(
      activeReportEntry?.title ?? resourceReportLabel ?? m.report_title(),
      actionLabels?.target
        ? `${actionLabels.target} · ${m.reporter_status_privacy()}`
        : reportContext(reportKind, contentTitle ?? shareTitle),
    ),
    ...(activeReportEntry
      ? { description: activeReportEntry.description, detailsRequiredHint: activeReportEntry.detailsHint }
      : {}),
  };

  return (
    <>
      <div className="contents" onKeyDownCapture={onCopyMenuKeyDownCapture}>
        <FavoriteMenu
          target={target}
          triggerRef={copyTrigger}
          mode={favoriteMode}
          readState={inline || requestedFavorites}
          source={favoriteSource ?? contentTitle ?? shareTitle}
          current={currentOwner}
          href={canonicalHref}
          session={currentAuthority.available ? currentAuthority.session?.state : undefined}
        >
          {(favorite) => (
            <ContentActions
              key={ceremony}
              ownsContent={false}
              onMenuOpenChange={(open) => {
                if (open) requestFavorites(true);
              }}
              contentTitle={contentTitle}
              extraEntries={favorite ? [...favorite, ...entries] : entries}
              onCopyLink={() => sendLink(false)}
              showCopyLink={showCopyLink}
              showReport={offerReport}
              closeOnNavigation
              triggerRef={copyTrigger}
              onReport={report}
              onReportOpenChange={changeReportOpen}
              reportOpen={reportOpen}
              labels={{
                moreActions: actionLabels?.moreActions ?? m.report_more(),
                copyLink: m.report_copy(),
                report: resourceReportLabel ?? m.report_action(),
              }}
              reportLabels={dialogLabels}
              reportRules={rules}
              {...(activeReportEntry ? { reportReason: 'other' } : {})}
              maxDetails={
                activeReportEntry
                  ? reportEvidenceLimit - activeReportEntry.evidence.length - evidenceSeparator.length
                  : reportEvidenceLimit
              }
              verified={canReport && Boolean(token.value)}
              verification={
                verification && (
                  <Verification
                    config={verification}
                    locale={getLocale()}
                    onToken={updateToken}
                    reset={reset}
                    onStart={startChallenge}
                  />
                )
              }
            />
          )}
        </FavoriteMenu>
      </div>
      {uncertainReport ? (
        <Dialog
          defaultOpen
          onOpenChange={(open) => {
            if (!open) restoreAfterRecovery.current = false;
          }}
        >
          <DialogTrigger render={<Button type="button" variant="outline" className="ui-control" />}>
            {m.editorial_retry()}
          </DialogTrigger>
          <DialogContent data-slot="report-recovery" className="max-h-[90dvh] gap-4 overflow-y-auto wrap-anywhere">
            <DialogTitle className="pe-8">{resourceReportLabel ?? m.report_title()}</DialogTitle>
            <DialogDescription>{m.report_retry_uncertain()}</DialogDescription>
            <p className="font-medium">
              {actionLabels?.target ?? reportTargetKind(uncertainReport.target.kind)} ·{' '}
              {submittedReason(uncertainReport.reason)}
            </p>
            {verification && canReport && !retryingReport && (
              <Verification
                key={retryRound}
                config={verification}
                locale={getLocale()}
                onToken={updateRetryProof}
                reset={retryReset}
                onStart={() => updateRetryProof('')}
              />
            )}
            {retryError ? (
              <p className="text-destructive" role="alert">
                {retryError}
              </p>
            ) : null}
            <p className="text-sm text-muted-foreground">{m.report_retry_stop_hint()}</p>
            <FormActions className="gap-2 pt-3">
              <Button
                type="button"
                className="ui-control text-center"
                disabled={!canReport || !retryProof || retryingReport || !isRetainedReportCurrent(uncertainReport)}
                onClick={() => void retryRetainedReport()}
              >
                {retryingReport ? m.report_submitting() : m.editorial_retry()}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="ui-control text-center"
                disabled={retryingReport}
                onClick={discardRetainedReport}
              >
                {m.report_retry_stop()}
              </Button>
            </FormActions>
          </DialogContent>
        </Dialog>
      ) : recovered ? (
        <p role="status" className={currentAuthority.session?.state === 'signed-in' ? 'sr-only' : 'text-sm'}>
          {m.report_success()}
        </p>
      ) : null}
      {/* Keep the selected URL and its deliberate Close action together in the content action flow. */}
      {copyResult ? (
        <div
          data-slot="content-action-feedback"
          className="relative z-10 col-span-full min-w-0 max-w-full basis-full space-y-2 text-sm wrap-anywhere"
        >
          <p id={copyStatusId} role="status">
            {copyResult.kind === 'copied' ? m.report_copy_success() : m.report_copy_recovery_description()}
            {contentTitle?.trim() ? <span className="sr-only"> {contentTitle}</span> : null}
          </p>
          {copyResult.kind === 'manual' ? (
            <>
              <label htmlFor={copyFieldId} className="block">
                {m.report_copy_recovery_link_label()}
              </label>
              <ShareLinkField
                ref={copyField}
                id={copyFieldId}
                aria-describedby={copyStatusId}
                value={copyResult.url}
                onDismiss={closeCopyRecovery}
              />
              <Button className="ui-control" type="button" variant="outline" onClick={closeCopyRecovery}>
                {m.report_copy_recovery_close()}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
      {reportId && currentAuthority.session?.state === 'signed-in' && currentAuthority.session.subject ? (
        <div className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2">
          <a
            ref={receiptLink}
            className="ui-control inline-flex items-center text-sm underline underline-offset-4"
            aria-describedby={receiptDescription}
            href={localizeHref(`/moderation/reports/${reportId}`)}
          >
            {m.reporter_status_view()}
          </a>
          <span id={receiptDescription}>
            <ReportMarker id={reportId} />
          </span>
        </div>
      ) : null}
    </>
  );
}
