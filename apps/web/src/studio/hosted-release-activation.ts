import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { rememberCursor, seenCursor } from '../search/visited-pages';
import {
  admitVersionAddress,
  initialVersionNavigation,
  versionAddress,
  type VersionMovement,
  type VersionNavigation,
} from './version-navigation';
import type { Locale } from '../paraglide/runtime.js';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { sameHostedViewer, type HostedOwnedBook } from './hosted-contract';
import { hostedOwnerBookHref } from './hosted-inventory';
import { releaseReadiness, type ReleaseProgress } from './hosted-release-preparation-contract';
import type {
  ActivationFailure,
  ActivationKind,
  ActivationProgress,
  ActivationRequest,
  ComparisonPage,
  ComparisonRequest,
  HostedReleaseActivationTransport,
} from './hosted-release-activation-contract';
import { comparisonLocator } from './hosted-release-preparation-locator';
import { HostedReleaseReaderLinkProjection } from './hosted-release-reader-link';

export type ActivationReview = Readonly<{
  catalogueId: string;
  title: string;
  manuscriptOpening: boolean;
  stageId: string;
  sourceRevisionId: string;
  gamebookEntryId?: string;
  expectedHeadRevisionId: string;
  expectedPublicationId: string | null;
  candidateId: string;
  candidateGenerationId: string;
  placementCount: string;
  chapterCount: string;
}>;

/** Use the immutable stage binding, never substitute a later draft or a later publication observation. */
export function preparedActivationReview(owner: HostedOwnedBook, prepared: ReleaseProgress): ActivationReview | null {
  const { stage, candidate } = prepared;
  if (
    !candidate ||
    releaseReadiness(prepared) !== 'prepared' ||
    prepared.catalogueId !== owner.item.catalogueId ||
    stage.locator.catalogueId !== prepared.catalogueId ||
    stage.locator.stageId !== prepared.stageId ||
    !stage.sourceRevisionId ||
    stage.sourceRevisionId !== stage.expectedHeadRevisionId ||
    stage.expectedPublicationId === undefined
  )
    return null;
  return {
    catalogueId: prepared.catalogueId,
    title: owner.item.title ?? '',
    manuscriptOpening: owner.item.threadId === null,
    stageId: prepared.stageId,
    sourceRevisionId: stage.sourceRevisionId,
    ...(stage.gamebookEntryId ? { gamebookEntryId: stage.gamebookEntryId } : {}),
    expectedHeadRevisionId: stage.expectedHeadRevisionId,
    expectedPublicationId: stage.expectedPublicationId,
    candidateId: candidate.candidateId,
    candidateGenerationId: candidate.generationId,
    placementCount: candidate.placementCount,
    chapterCount: candidate.chapterCount,
  };
}

export type ActivationPhase = 'review' | 'checking' | 'ready' | 'restart' | 'unknown' | 'blocked' | 'activated';
export type ActivationReadback =
  | 'idle'
  | 'reading'
  | 'observed'
  | 'unavailable'
  | 'different'
  | 'not-public'
  | 'empty'
  | 'verified';
export type ActivationComparison =
  | { kind: 'idle'; cursor?: string | null; exact?: boolean; navigation?: VersionNavigation }
  | { kind: 'loading'; cursor: string | null; pausing?: true }
  | { kind: 'ready'; cursor: string | null; navigation: VersionNavigation; page: ComparisonPage }
  | {
      kind: 'failed';
      cursor: string | null;
      exact?: boolean;
      navigation: VersionNavigation;
      reason: 'stale' | 'invalid' | 'unavailable';
    };
export type ActivationState =
  | { kind: 'ended'; reason: 'session' | 'denied' }
  | {
      kind: 'active';
      review: ActivationReview;
      phase: ActivationPhase;
      progress: ActivationProgress | null;
      /** A receipt survives failed readback. A current observation never supplies this acknowledgment. */
      receipt: ActivationProgress | null;
      pending: ActivationRequest | null;
      paused: boolean;
      continuous: boolean;
      busy: boolean;
      readback: ActivationReadback;
      observedPublicationId: string | null | undefined;
      error: ActivationFailure | null;
      comparison: ActivationComparison | null;
    };
export type ActivationOptions = {
  owner: HostedOwnedBook;
  review: ActivationReview;
  source: HistoricalReaderSource;
  csrfToken: string;
  locale: Locale;
  native: HostedReleaseActivationTransport;
};

/** One private visit, one retained uncertain activation intent and an independently paged comparison. */
export class HostedReleaseActivationVisit {
  private state: ActivationState;
  private readonly origin;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;
  private request: AbortController | null = null;
  private readonly comparisonPosition;
  private comparisonRequest: AbortController | null = null;
  private retired = false;
  private run: AbortController | undefined;
  private selectionChanged: boolean;
  readonly readerLink: HostedReleaseReaderLinkProjection;

  constructor(private readonly options: ActivationOptions) {
    this.origin = options.source.read();
    this.comparisonPosition = comparisonLocator(options.owner, options.review);
    // Start can recover an earlier activation receipt. Retained check progress alone cannot restore a stale selection.
    this.selectionChanged =
      options.owner.item.headRevisionId !== options.review.expectedHeadRevisionId ||
      options.owner.item.publicationId !== options.review.expectedPublicationId;
    this.state = {
      kind: 'active',
      review: options.review,
      phase: 'review',
      progress: null,
      receipt: null,
      pending: null,
      paused: false,
      continuous: false,
      busy: false,
      readback: 'idle',
      observedPublicationId:
        options.owner.item.publicationId !== options.review.expectedPublicationId
          ? options.owner.item.publicationId
          : undefined,
      error: null,
      comparison:
        !this.selectionChanged && options.native.readComparison
          ? { kind: 'idle', ...(this.comparisonPosition.read() ?? { cursor: null }) }
          : null,
    };
    this.readerLink = new HostedReleaseReaderLinkProjection(
      options.review.catalogueId,
      this.isCurrent,
      options.native.admitPublic,
    );
    this.unsubscribe = options.source.subscribe(() => {
      if (!this.isCurrent()) this.retire();
    });
    if (!this.isCurrent()) this.retire();
  }
  snapshot = (): ActivationState => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  isCurrent = () => {
    const now = this.options.source.read();
    return (
      !this.retired &&
      this.origin.healthy &&
      now.healthy &&
      this.origin.csrfReady &&
      now.csrfReady &&
      this.origin.state === 'signed-in' &&
      now.state === 'signed-in' &&
      this.origin.credentialMode === 'session' &&
      now.credentialMode === 'session' &&
      this.origin.subject === this.options.owner.viewer.accountId &&
      now.subject === this.origin.subject &&
      now.sourceId === this.origin.sourceId &&
      now.generation === this.origin.generation
    );
  };
  private update(state: ActivationState) {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
  private retire(reason: 'session' | 'denied' = 'session') {
    if (this.retired) return;
    this.retired = true;
    this.run?.abort();
    this.run = undefined;
    this.request?.abort();
    this.request = null;
    this.stopComparison();
    this.readerLink.clear();
    this.unsubscribe?.();
    this.update({ kind: 'ended', reason });
    this.listeners.clear();
  }
  dispose = () => this.retire();
  private current(request?: AbortController) {
    if (!this.isCurrent()) this.retire();
    return !this.retired && (!request || (this.request === request && !request.signal.aborted));
  }
  private idle() {
    return this.current() && !this.request && this.state.kind === 'active' && !this.state.busy;
  }

  private stopComparison() {
    this.comparisonRequest?.abort();
    this.comparisonRequest = null;
  }

  pauseComparison = () => {
    if (!this.current() || this.state.kind !== 'active' || this.state.comparison?.kind !== 'loading') return;
    this.update({ ...this.state, comparison: { ...this.state.comparison, pausing: true } });
  };

  readComparison = async (direction: VersionMovement | 'retry' | 'resume' = 'first') => {
    const read = this.options.native.readComparison;
    if (!read || !this.current() || this.comparisonRequest || this.state.kind !== 'active') return;
    const { comparison, review } = this.state;
    if (!comparison || this.selectionChanged || comparison.kind === 'loading') return;
    if (direction === 'retry' && (comparison.kind !== 'failed' || comparison.reason !== 'unavailable')) return;
    let navigation = comparison.navigation ?? initialVersionNavigation();
    const address =
      direction === 'resume'
        ? comparison.kind === 'idle' && (comparison.cursor || comparison.exact)
          ? (navigation.staged ?? { cursor: comparison.cursor ?? null, movement: 'first' as const })
          : null
        : versionAddress(navigation, direction, comparison.kind === 'ready' ? comparison.page.nextCursor : null);
    if (!address) return;
    // An explicit restart clears the device hint even if the first read is interrupted.
    if (direction === 'first') this.comparisonPosition.remember(null);
    let { cursor } = address;
    let target = address;
    let visited = cursor ? rememberCursor(undefined, cursor) : undefined;
    const exact =
      direction === 'resume' || direction === 'retry'
        ? (comparison.kind === 'idle' || comparison.kind === 'failed') && comparison.exact === true
        : address.movement === 'previous' || (direction === 'first' && comparison.kind === 'ready');
    const input: ComparisonRequest = {
      catalogueId: review.catalogueId,
      stageId: review.stageId,
      candidateGenerationId: review.candidateGenerationId,
      expectedPublicationId: review.expectedPublicationId,
      expectedViewer: { ...this.options.owner.viewer },
      cursor,
    };
    const request = new AbortController();
    this.comparisonRequest = request;
    this.update({ ...this.state, comparison: { kind: 'loading', cursor } });
    const current = () => this.current() && this.comparisonRequest === request && !request.signal.aborted;
    try {
      while (current()) {
        const result = await read({ ...input, cursor }, request.signal);
        if (!current() || this.state.kind !== 'active') return;
        if (!result.ok) {
          if (result.error.kind === 'denied') return this.retire('denied');
          const kind = result.error.kind;
          const reason = kind === 'stale' || (kind === 'invalid' && cursor !== null) ? kind : 'unavailable';
          if (reason === 'stale') this.selectionChanged = true;
          if (reason !== 'unavailable') this.comparisonPosition.remember(null);
          this.update({
            ...this.state,
            phase: this.selectionChanged && !this.state.pending ? 'blocked' : this.state.phase,
            comparison: { kind: 'failed', navigation: { ...navigation, staged: target }, cursor, exact, reason },
          });
          return;
        }
        const page = result.value;
        if (
          page.catalogueId !== input.catalogueId ||
          page.stageId !== input.stageId ||
          page.candidateGenerationId !== input.candidateGenerationId ||
          page.expectedPublicationId !== input.expectedPublicationId ||
          page.sourceRevisionId !== review.sourceRevisionId ||
          (page.nextCursor !== null && seenCursor(visited, page.nextCursor))
        ) {
          this.comparisonPosition.remember(null);
          this.update({
            ...this.state,
            comparison: { kind: 'failed', navigation: { ...navigation, staged: target }, cursor, reason: 'stale' },
          });
          return;
        }
        // Every successful native window has an address, including automatically
        // traversed empty ones. An explicit return stops on the selected page.
        navigation = admitVersionAddress(navigation, target);
        if (exact || page.outline.length || page.items.length || !page.nextCursor) {
          // Reopening must show this page again until the writer explicitly moves past it.
          this.comparisonPosition.remember(cursor || exact ? { cursor, exact: true } : null);
          this.update({ ...this.state, comparison: { kind: 'ready', navigation, cursor, page } });
          return;
        }
        const next = versionAddress(navigation, 'next', page.nextCursor);
        if (!next || next.cursor === null) {
          this.comparisonPosition.remember(null);
          this.update({ ...this.state, comparison: { kind: 'failed', navigation, cursor, reason: 'stale' } });
          return;
        }
        cursor = next.cursor;
        visited = rememberCursor(visited, cursor);
        target = next;
        this.comparisonPosition.remember({ cursor, exact: false });
        if (this.state.comparison?.kind === 'loading' && this.state.comparison.pausing) {
          this.update({
            ...this.state,
            comparison: { kind: 'idle', cursor, navigation: { ...navigation, staged: target } },
          });
          return;
        }
      }
    } catch (error) {
      if (!(error instanceof TypeError || (error instanceof DOMException && error.name === 'AbortError'))) throw error;
      if (current() && this.state.kind === 'active')
        this.update({
          ...this.state,
          comparison: {
            kind: 'failed',
            navigation: { ...navigation, staged: target },
            cursor,
            exact,
            reason: 'unavailable',
          },
        });
    } finally {
      if (this.comparisonRequest === request) this.comparisonRequest = null;
    }
  };

  get openingBookHref(): string | null {
    const { owner } = this.options;
    const state = this.state;
    if (
      state.kind !== 'active' ||
      state.phase !== 'blocked' ||
      state.error?.kind !== 'stale' ||
      !state.review.manuscriptOpening ||
      owner.item.threadId !== null ||
      owner.item.catalogueId !== state.review.catalogueId ||
      this.selectionChanged ||
      !this.isCurrent()
    )
      return null;
    // Later pages reuse the checked opening, but each manuscript still requires it to be public.
    // A subsequent withdrawal can therefore surface as a chapter refusal.
    const laterPage = state.progress?.state === 'checking' && state.progress.checkedTargetCount !== '0';
    const { reason } = state.error;
    if (reason !== 'catalogue_not_public' && !(laterPage && reason === 'chapter_not_eligible')) return null;
    return hostedOwnerBookHref(owner.item, owner.viewer);
  }

  start = async () => {
    if (this.state.kind !== 'active') return;
    if (this.state.phase === 'review') return this.check('start');
    if (!this.openingBookHref) return;
    const pass = this.state.progress?.state;
    await this.check(pass === 'checking' || pass === 'restart' ? 'advance' : 'start');
  };
  restartAuthority = async () => {
    // Only explicit restart may move to a new authority vector.
    if (this.state.kind === 'active' && this.state.phase === 'restart') await this.check('advance');
  };
  activate = async () => {
    if (this.state.kind === 'active' && this.state.phase === 'ready') await this.perform('activate');
  };
  retry = async () => {
    if (this.state.kind !== 'active' || this.state.phase !== 'unknown' || !this.state.pending) return;
    if (this.state.pending.kind === 'activate') return this.perform('retry');
    await this.check('retry');
  };
  pause = () => {
    if (!this.current() || this.state.kind !== 'active' || this.state.phase !== 'checking') return;
    this.run?.abort();
    this.run = undefined;
    this.update({ ...this.state, paused: true, continuous: false });
  };
  resume = async () => {
    if (this.state.kind === 'active' && this.state.phase === 'checking' && this.state.paused)
      await this.check('resume');
  };

  /** One decision checks one pass. Pausing stops dispatch, never an issued step. */
  private async check(kind: 'start' | 'advance' | 'resume' | 'retry') {
    if (!this.idle() || this.run || this.state.kind !== 'active') return;
    const run = new AbortController();
    this.run = run;
    try {
      if (kind !== 'resume') await this.perform(kind);
      const active = this.snapshot();
      if (this.run !== run || active.kind !== 'active' || active.phase !== 'checking') return;
      this.update({ ...active, paused: false, continuous: true });
      while (this.run === run && this.idle()) {
        const before = this.snapshot();
        if (before.kind !== 'active' || before.phase !== 'checking' || before.paused || !before.progress) break;
        await nextVisibleRead(run.signal).catch(() => undefined);
        if (this.run !== run || !this.idle()) break;
        await this.perform('advance');
        const after = this.snapshot();
        if (this.run !== run || after.kind !== 'active' || after.phase !== 'checking') break;
        if (
          !after.progress ||
          after.progress.passId !== before.progress.passId ||
          after.progress.totalTargetCount !== before.progress.totalTargetCount ||
          BigInt(after.progress.checkedTargetCount) <= BigInt(before.progress.checkedTargetCount) ||
          BigInt(after.progress.checkedTargetCount) >= BigInt(after.progress.totalTargetCount)
        ) {
          this.pause();
          break;
        }
      }
    } finally {
      if (this.run === run) this.run = undefined;
    }
  }

  private async perform(kind: ActivationKind | 'retry') {
    if (!this.idle() || this.state.kind !== 'active') return;
    const state = this.state;
    const request = new AbortController();
    const command: ActivationRequest =
      kind === 'retry'
        ? state.pending!
        : {
            kind,
            catalogueId: state.review.catalogueId,
            stageId: state.review.stageId,
            candidateGenerationId: state.review.candidateGenerationId,
            expectedViewer: { ...this.options.owner.viewer },
            idempotencyKey: crypto.randomUUID(),
            body: {},
          };
    this.request = request;
    this.readerLink.clear();
    if (command.kind === 'activate') this.stopComparison();
    this.update({
      ...state,
      busy: true,
      pending: command,
      error: state.phase === 'blocked' ? state.error : null,
      comparison: command.kind === 'activate' ? null : state.comparison,
    });
    let acknowledged = false;
    try {
      const result = await this.options.native.command(command, request.signal, this.options.csrfToken);
      if (!this.current(request) || this.state.kind !== 'active') return;
      const active = this.state;
      if (!result.ok) {
        if (result.error.kind === 'denied') return this.retire('denied');
        const uncertain = result.error.kind === 'uncertain';
        const stale = result.error.kind === 'stale';
        if (stale) this.stopComparison();
        this.update({
          ...active,
          phase: uncertain ? 'unknown' : 'blocked',
          continuous: false,
          paused: false,
          busy: false,
          pending: uncertain ? command : null,
          error: result.error,
          comparison: stale ? null : active.comparison,
        });
        if (uncertain && command.kind === 'activate' && this.current(request)) {
          this.request = null;
          await this.readPublication();
        }
        return;
      }
      const progress = result.value;
      acknowledged = progress.state === 'activated';
      if (acknowledged) {
        this.stopComparison();
        this.comparisonPosition.remember(null);
      }
      const comparison =
        !active.comparison && !this.selectionChanged && this.options.native.readComparison
          ? { kind: 'idle' as const }
          : active.comparison;
      this.update({
        ...active,
        progress,
        phase: this.selectionChanged && !acknowledged ? 'blocked' : progress.state,
        pending: null,
        busy: false,
        paused: active.paused && progress.state === 'checking',
        continuous: !!this.run && !active.paused && !this.selectionChanged && progress.state === 'checking',
        receipt: acknowledged ? progress : null,
        readback: 'idle',
        error: null,
        comparison: acknowledged ? null : comparison,
      });
    } finally {
      if (this.request === request) this.request = null;
    }
    if (acknowledged) await this.readPublication();
  }

  /** Recover readback without resending activation. While uncertain, a read stays an observation only. */
  readPublication = async () => {
    if (!this.idle() || this.state.kind !== 'active') return;
    const state = this.state;
    const request = new AbortController();
    this.request = request;
    this.readerLink.clear();
    this.update({ ...state, busy: true, readback: 'reading', observedPublicationId: undefined, error: null });
    try {
      const result = await this.options.native.readOwn(
        this.options.owner.viewer.accountId,
        state.review.catalogueId,
        request.signal,
        this.options.owner.viewer,
      );
      if (!this.current(request) || this.state.kind !== 'active') return;
      if (!result.ok) {
        if (result.error.kind === 'denied') return this.retire('denied');
        this.update({ ...this.state, readback: 'unavailable', busy: false, error: result.error });
        return;
      }
      const owner = result.value.item;
      if (
        !sameHostedViewer(result.value.viewer, this.options.owner.viewer) ||
        owner.catalogueId !== state.review.catalogueId
      )
        return this.retire('denied');
      const observedPublicationId = owner.publicationId;
      const changed =
        owner.headRevisionId !== state.review.expectedHeadRevisionId ||
        observedPublicationId !== state.review.expectedPublicationId;
      if (changed) {
        this.selectionChanged = true;
        this.stopComparison();
        this.comparisonPosition.remember(null);
      }
      this.update({ ...this.state, observedPublicationId, comparison: changed ? null : this.state.comparison });
      const receipt = state.receipt;
      if (!receipt) {
        this.update({ ...this.state, busy: false, readback: 'observed' });
        return;
      }
      if (observedPublicationId !== receipt.publicationId) {
        this.update({ ...this.state, busy: false, readback: 'different' });
        return;
      }
      const metadata = await this.options.native.readMetadata(
        {
          catalogueId: state.review.catalogueId,
          kind: 'publication',
          revisionId: receipt.publicationId!,
        },
        request.signal,
      );
      if (!this.current(request) || this.state.kind !== 'active') return;
      if (!metadata.ok) {
        if (metadata.error.kind === 'denied') return this.retire('denied');
        this.update({ ...this.state, busy: false, readback: 'unavailable', error: metadata.error });
        return;
      }
      if (
        metadata.value.catalogueId !== owner.catalogueId ||
        metadata.value.kind !== 'publication' ||
        metadata.value.revisionId !== receipt.publicationId ||
        metadata.value.gamebookEntryId !== state.review.gamebookEntryId ||
        metadata.value.sourceRevisionId !== state.review.sourceRevisionId
      ) {
        this.update({ ...this.state, busy: false, readback: 'different' });
        return;
      }
      const nonempty = BigInt(state.review.chapterCount) > 0n;
      await this.readerLink.confirmBounded(
        owner,
        {
          catalogueId: owner.catalogueId,
          revisionId: receipt.publicationId!,
          nonempty,
        },
        request.signal,
      );
      if (!this.current(request) || this.state.kind !== 'active') return;
      this.update({
        ...this.state,
        busy: false,
        readback: this.readerLink.snapshot() ? 'verified' : nonempty ? 'not-public' : 'empty',
      });
    } catch (error) {
      if (!(error instanceof TypeError || (error instanceof DOMException && error.name === 'AbortError'))) throw error;
      if (this.current(request) && this.state.kind === 'active')
        this.update({ ...this.state, busy: false, readback: 'unavailable' });
    } finally {
      if (this.request === request) this.request = null;
    }
  };
}
