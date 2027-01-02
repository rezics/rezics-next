import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { VersionMovement } from './version-navigation';
import type { Locale } from '../paraglide/runtime.js';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import {
  sameHostedViewer,
  type HostedBookNative,
  type HostedOutlineWindowNative,
  type HostedOwnedBook,
} from './hosted-contract';
import type { StudioFailure, StudioResult } from './contract';
import { hostedOccurrenceId } from './hosted-structure';
import {
  releaseReadiness,
  type ReleaseMode,
  type ReleaseProgress,
  type ReleaseRequest,
} from './hosted-release-preparation-contract';
import type { ReleaseCommand } from './hosted-release-preparation-native';
import { HostedReleaseSelectionWindow, type ReleaseSelectionState } from './hosted-release-selection';

export type ReleaseTransport = Pick<HostedBookNative, 'readOwn'> & { command: ReleaseCommand };
export type ReleaseReview = Readonly<{
  catalogueId: string;
  title: string;
  expectedRevisionId: string;
  expectedPublicationId: string | null;
}>;
export type ReleasePhase =
  | 'review'
  | 'selecting'
  | 'paused'
  | 'unknown'
  | 'invalid'
  | 'ready'
  | 'prepared'
  | 'stale'
  | 'unavailable'
  | 'expired'
  | 'cancelled'
  | 'failed';
export type ReleaseState =
  | { kind: 'ended'; reason: 'session' | 'denied' }
  | {
      kind: 'active';
      phase: ReleasePhase;
      owner: HostedOwnedBook;
      review: ReleaseReview | null;
      stageId: string | null;
      mode: ReleaseMode | null;
      progress: ReleaseProgress | null;
      pending: ReleaseRequest | null;
      selection: ReleaseSelectionState | null;
      changedSelection?: boolean;
      gamebook: { entryId: string | null; title?: string } | null;
      busy: boolean;
      running: boolean;
      error: StudioFailure | null;
    };
type Options = {
  owner: HostedOwnedBook;
  source: HistoricalReaderSource;
  csrfToken: string;
  locale: Locale;
  native: ReleaseTransport;
  selectionNative?: HostedOutlineWindowNative;
  stageId?: string | null;
  locate?: (stageId: string | null) => void;
};

const preparationPhases = ['building', 'closing', 'ready', 'sealed'];

function advanced(before: ReleaseProgress, after: ReleaseProgress) {
  const { stage, candidate } = after;
  if (stage.state !== before.stage.state)
    return preparationPhases.indexOf(stage.state) > preparationPhases.indexOf(before.stage.state);
  return (
    BigInt(stage.candidateCount) > BigInt(before.stage.candidateCount) ||
    (!before.stage.sourceExhausted && stage.sourceExhausted) ||
    BigInt(stage.settledInputCount) > BigInt(before.stage.settledInputCount) ||
    BigInt(stage.closureCheckedCount) > BigInt(before.stage.closureCheckedCount) ||
    (!!candidate && (!before.candidate || BigInt(candidate.placementCount) > BigInt(before.candidate.placementCount)))
  );
}

/** Native input is authoritative. This visit retains one outline window and one exact pending command. */
export class HostedReleasePreparationVisit {
  private state: ReleaseState;
  private readonly origin;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;
  private request: AbortController | null = null;
  private selectionWindow: HostedReleaseSelectionWindow | null = null;
  private retired = false;
  private afterBatch: 'prepare' | 'next' | null = null;
  private advanceRun: AbortController | null = null;

  constructor(private readonly options: Options) {
    this.origin = options.source.read();
    this.state = {
      kind: 'active',
      phase: options.stageId ? 'paused' : 'review',
      owner: options.owner,
      review: null,
      stageId: options.stageId ?? null,
      mode: null,
      progress: null,
      pending: null,
      gamebook: null,
      selection: null,
      busy: false,
      running: false,
      error: null,
    };
    this.unsubscribe = options.source.subscribe(() => {
      if (!this.isCurrent()) this.retire();
    });
    if (!this.isCurrent()) this.retire();
  }
  snapshot = (): ReleaseState => this.state;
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
      this.origin.state === 'signed-in' &&
      now.state === 'signed-in' &&
      this.origin.credentialMode === 'session' &&
      now.credentialMode === 'session' &&
      this.origin.csrfReady &&
      now.csrfReady &&
      this.origin.subject === this.options.owner.viewer.accountId &&
      now.subject === this.origin.subject &&
      now.sourceId === this.origin.sourceId &&
      now.generation === this.origin.generation
    );
  };
  private update(state: ReleaseState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
  private closeSelection() {
    this.afterBatch = null;
    this.selectionWindow?.dispose();
    this.selectionWindow = null;
  }
  private retire(reason: 'session' | 'denied' = 'session') {
    if (this.retired) return;
    this.retired = true;
    this.advanceRun?.abort();
    this.advanceRun = null;
    this.request?.abort();
    this.request = null;
    this.closeSelection();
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
  private collecting() {
    return (
      this.idle() &&
      this.state.kind === 'active' &&
      this.state.phase === 'selecting' &&
      this.state.progress?.stage.mode === 'selection' &&
      this.state.progress.stage.state === 'collecting'
    );
  }

  canChooseEntry = () => Boolean(this.options.selectionNative);
  enableGamebook = (enabled: boolean) => {
    if (!this.idle() || this.state.kind !== 'active' || this.state.phase !== 'review' || !this.options.selectionNative)
      return;
    this.closeSelection();
    if (!enabled) {
      this.update({ ...this.state, gamebook: null, selection: null });
      return;
    }
    const window = this.openWindow(
      this.options.selectionNative,
      this.state.owner,
      this.state.owner.item.headRevisionId,
    );
    this.update({ ...this.state, gamebook: { entryId: null }, selection: window.snapshot() });
    void window.load();
  };
  chooseEntry = (entryId: string | null) => {
    if (!this.idle() || this.state.kind !== 'active' || this.state.phase !== 'review' || !this.state.gamebook) return;
    const outline = this.state.selection?.outline;
    if (outline?.kind !== 'ready') return;
    const chapter = outline.page.items.find((item) => item.occurrenceId === entryId);
    if (chapter?.kind !== 'chapter' || chapter.availability !== 'available') return;
    this.update({ ...this.state, gamebook: { entryId: chapter.occurrenceId, title: chapter.title } });
  };
  start = async (mode: ReleaseMode = 'whole') => {
    if (!this.idle() || this.state.kind !== 'active' || this.state.phase !== 'review') return;
    if (this.state.gamebook && !this.state.gamebook.entryId) return;
    // The chosen scope binds exactly the two pointers shown in this review.
    const { catalogueId, title, headRevisionId, publicationId } = this.state.owner.item;
    this.closeSelection();
    this.update({
      ...this.state,
      mode,
      selection: null,
      review: {
        catalogueId,
        title: title ?? '',
        expectedRevisionId: headRevisionId,
        expectedPublicationId: publicationId,
      },
    });
    if (mode === 'whole') await this.build('start');
    else await this.perform('start');
  };
  retry = async () => {
    if (this.state.kind !== 'active' || this.state.phase !== 'unknown' || !this.state.pending) return;
    const prior = this.state.pending;
    if (prior.kind === 'advance' || prior.kind === 'freeze' || (prior.kind === 'start' && prior.body.mode === 'whole'))
      await this.build('retry');
    else await this.perform('retry');
  };
  readProgress = async () => {
    if (this.state.kind === 'active' && this.state.stageId && this.state.phase !== 'unknown' && !this.advanceRun)
      await this.perform('progress');
  };
  choosePlacement = (occurrenceId: string) => {
    if (this.collecting()) this.selectionWindow?.toggle(occurrenceId);
  };
  parentTitle(id: string) {
    return this.selectionWindow?.title(id);
  }
  get selectionNavigation() {
    return this.selectionWindow?.navigation;
  }
  loadSelectionPage = async (direction: VersionMovement | 'retry') => {
    if (!this.idle() || this.state.kind !== 'active' || this.state.selection?.occurrenceIds.length) return;
    if (!this.collecting() && !(this.state.phase === 'review' && this.state.gamebook)) return;
    if (
      direction === 'retry' &&
      this.collecting() &&
      this.state.selection?.outline.kind === 'failed' &&
      this.state.selection.outline.error.kind === 'stale'
    ) {
      this.closeSelection();
      await this.readProgress();
    } else if (direction === 'retry') await this.selectionWindow?.load();
    else await this.selectionWindow?.move(direction);
  };
  appendSelection = async (then: 'prepare' | 'next' | null = null) => {
    if (
      this.collecting() &&
      this.state.kind === 'active' &&
      this.state.selection?.outline.kind === 'ready' &&
      this.state.selection.occurrenceIds.length
    ) {
      if (then === 'prepare' && this.state.selection.missingParent) return;
      this.afterBatch = then;
      await this.perform('append');
    }
  };
  freezeSelection = async () => {
    if (
      this.collecting() &&
      this.state.kind === 'active' &&
      this.state.progress!.stage.inputCount !== '0' &&
      !this.state.selection?.occurrenceIds.length
    )
      await this.build('freeze');
  };
  seal = async () => {
    if (this.state.kind === 'active' && this.state.phase === 'ready' && !this.advanceRun) await this.perform('seal');
  };
  cancel = async () => {
    if (
      this.state.kind !== 'active' ||
      !this.state.stageId ||
      !this.state.progress ||
      this.state.phase === 'unknown' ||
      ['prepared', 'expired', 'cancelled', 'failed'].includes(this.state.phase) ||
      this.advanceRun
    )
      return;
    await this.perform('cancel');
  };
  pause = () => {
    this.advanceRun?.abort();
    this.advanceRun = null;
    if (this.state.kind === 'active') this.update({ ...this.state, running: false });
  };
  resume = async () => {
    if (
      !this.idle() ||
      this.advanceRun ||
      this.state.kind !== 'active' ||
      this.state.phase !== 'paused' ||
      !this.state.progress
    )
      return;
    await this.build();
  };

  /** A locator read never starts work. Only a chosen scope, freeze, resume or same-command retry does. */
  private async build(first?: 'start' | 'freeze' | 'retry') {
    if (!this.idle() || this.advanceRun || this.state.kind !== 'active') return;
    const run = new AbortController();
    this.advanceRun = run;
    this.update({ ...this.state, running: true });
    let hiddenSteps = 0;
    let step: 'start' | 'freeze' | 'retry' | 'advance' = first ?? 'advance';
    try {
      while (this.advanceRun === run && this.idle() && this.state.kind === 'active') {
        const before = this.state.progress;
        await this.perform(step);
        if (this.advanceRun !== run || !this.current() || this.state.kind !== 'active' || this.state.phase !== 'paused')
          break;
        const after = this.state.progress;
        if (!after) break;
        if (before && !advanced(before, after)) {
          // Gamebook and language pages advance server-only cursors while the source stays ready.
          if (before.stage.state !== 'ready' || after.stage.state !== 'ready' || ++hiddenSteps >= 64) break;
        } else hiddenSteps = 0;
        step = 'advance';
        await nextVisibleRead(run.signal);
      }
    } catch (error) {
      if (!run.signal.aborted) {
        throw error;
      }
    } finally {
      if (this.advanceRun === run) this.pause();
    }
  }

  private async openSelection() {
    if (!this.collecting() || this.state.kind !== 'active' || this.selectionWindow || !this.options.selectionNative)
      return;
    const state = this.state;
    const stage = state.progress!.stage;
    if (
      !stage.sourceRevisionId ||
      !stage.expectedHeadRevisionId ||
      !Object.prototype.hasOwnProperty.call(stage, 'expectedPublicationId') ||
      stage.sourceRevisionId !== stage.expectedHeadRevisionId
    ) {
      this.update({ ...state, phase: 'unavailable', busy: false, error: null, selection: null });
      return;
    }

    const request = new AbortController();
    this.request = request;
    this.update({ ...state, busy: true, error: null });
    try {
      const admitted = await this.options.native.readOwn(
        state.owner.viewer.accountId,
        state.owner.item.catalogueId,
        request.signal,
        state.owner.viewer,
      );
      if (!this.current(request)) return;
      const active = this.state;
      if (active.kind !== 'active') return;
      if (!admitted.ok) {
        if (admitted.error.kind === 'denied') {
          this.retire('denied');
          return;
        }
        const phase = admitted.error.kind === 'stale' ? 'stale' : 'unavailable';
        this.closeSelection();
        this.update({ ...active, phase, busy: false, selection: null, error: admitted.error });
        return;
      }
      const owner = admitted.value;
      if (
        !sameHostedViewer(owner.viewer, state.owner.viewer) ||
        owner.item.catalogueId !== state.owner.item.catalogueId
      )
        return this.retire('denied');
      if (
        owner.item.headRevisionId !== stage.expectedHeadRevisionId ||
        owner.item.publicationId !== stage.expectedPublicationId
      ) {
        this.closeSelection();
        this.update({ ...active, owner, phase: 'stale', busy: false, selection: null, error: null });
        return;
      }

      const window = this.openWindow(this.options.selectionNative, owner, stage.sourceRevisionId);
      this.update({ ...active, owner, busy: true, selection: window.snapshot() });
      await window.load();
      if (!this.current(request)) return;
      const latest = this.state;
      if (latest.kind === 'active') this.update({ ...latest, busy: false });
    } finally {
      if (this.request === request) this.request = null;
    }
  }

  private async savedChoices(
    ids: string[],
    known: ReadonlySet<string>,
    signal: AbortSignal,
  ): Promise<StudioResult<string[]>> {
    const state = this.state;
    if (state.kind !== 'active' || !this.current())
      return { ok: false, error: { kind: 'denied', message: 'The visit ended.' } };
    const current = state.progress;
    if (!current || !ids.length || current.stage.inputCount === String(known.size))
      return { ok: true, value: ids.filter((id) => known.has(id)) };
    const read = await this.options.native.command(
      {
        kind: 'progress',
        stageId: current.stageId,
        catalogueId: current.catalogueId,
        expectedMode: 'selection',
        expectedViewer: state.owner.viewer,
        idempotencyKey: crypto.randomUUID(),
        body: { checkOccurrenceIds: ids },
      },
      signal,
      this.options.csrfToken,
    );
    if (!read.ok) {
      if (!signal.aborted && read.error.kind === 'denied') this.retire('denied');
      return read;
    }
    const { stage, savedOccurrenceIds } = read.value;
    if (
      read.value.stageId !== current.stageId ||
      read.value.catalogueId !== current.catalogueId ||
      stage.state !== 'collecting' ||
      stage.mode !== 'selection' ||
      stage.inputVersion !== current.stage.inputVersion ||
      stage.inputCount !== current.stage.inputCount ||
      stage.sourceRevisionId !== current.stage.sourceRevisionId ||
      stage.expectedHeadRevisionId !== current.stage.expectedHeadRevisionId ||
      stage.expectedPublicationId !== current.stage.expectedPublicationId ||
      stage.gamebookEntryId !== current.stage.gamebookEntryId
    )
      return { ok: false, error: { kind: 'stale', message: 'The saved selection changed.' } };
    if (
      !savedOccurrenceIds ||
      new Set(savedOccurrenceIds).size !== savedOccurrenceIds.length ||
      savedOccurrenceIds.some((id) => !ids.includes(id)) ||
      BigInt(savedOccurrenceIds.length) > BigInt(stage.inputCount)
    )
      return { ok: false, error: { kind: 'unavailable', message: 'Saved choices could not be confirmed.' } };
    return { ok: true, value: savedOccurrenceIds };
  }

  private openWindow(native: HostedOutlineWindowNative, owner: HostedOwnedBook, revisionId: string) {
    const window: HostedReleaseSelectionWindow = new HostedReleaseSelectionWindow(
      native,
      this.options.source,
      owner.viewer.accountId,
      {
        catalogueId: owner.item.catalogueId,
        revisionId,
        kind: 'structure',
        sourceRevisionId: null,
      },
      () => this.isCurrent() && this.selectionWindow === window,
      (ids, known, signal) => this.savedChoices(ids, known, signal),
      (selection) => {
        if (this.state.kind === 'active' && this.selectionWindow === window) this.update({ ...this.state, selection });
      },
    );
    this.selectionWindow = window;
    return window;
  }

  private async perform(kind: ReleaseRequest['kind'] | 'retry'): Promise<void> {
    if (!this.idle() || this.state.kind !== 'active') return;
    const state = this.state;
    let follow: 'prepare' | 'next' | null = null;
    const request = new AbortController();
    this.request = request;
    this.update({ ...state, busy: true, error: null });
    try {
      let command = state.pending;
      if (kind !== 'retry') {
        const key = crypto.randomUUID();
        const catalogueId = state.owner.item.catalogueId;
        const stageId = kind === 'start' ? await hostedOccurrenceId(catalogueId, key) : state.stageId!;
        const envelope = {
          catalogueId,
          stageId,
          idempotencyKey: key,
          expectedViewer: { ...state.owner.viewer },
          ...(state.mode ? { expectedMode: state.mode } : {}),
        };
        switch (kind) {
          case 'start':
            command = {
              ...envelope,
              kind,
              body: {
                stageId,
                expectedRevisionId: state.review!.expectedRevisionId,
                expectedPublicationId: state.review!.expectedPublicationId,
                mode: state.mode!,
                ...(state.gamebook?.entryId ? { gamebookEntryId: state.gamebook.entryId } : {}),
              },
            };
            break;
          case 'append':
            command = {
              ...envelope,
              kind,
              body: {
                batchId: await hostedOccurrenceId(catalogueId, key),
                expectedInputCount: state.progress!.stage.inputCount,
                occurrenceIds: [...state.selection!.occurrenceIds],
              },
            };
            break;
          case 'freeze':
            command = { ...envelope, kind, body: { expectedInputCount: state.progress!.stage.inputCount } };
            break;
          case 'advance':
            command = { ...envelope, kind, body: { stepId: await hostedOccurrenceId(catalogueId, key) } };
            break;
          default:
            command = { ...envelope, kind, body: {} };
            break;
        }
      }
      if (!this.current(request)) return;
      const frozen = command!;
      this.update({
        ...(this.state as Extract<ReleaseState, { kind: 'active' }>),
        pending: frozen,
        stageId: frozen.stageId,
      });
      if (frozen.kind === 'start') {
        this.options.locate?.(frozen.stageId);
        if (!this.current(request)) return;
      }
      let result = await this.options.native.command(frozen, request.signal, this.options.csrfToken);
      // A changed entry would activate a different game from the reviewed or resumed stage.
      if (
        result.ok &&
        (frozen.kind === 'start' || state.progress) &&
        result.value.stage.gamebookEntryId !==
          (frozen.kind === 'start' ? frozen.body.gamebookEntryId : state.progress?.stage.gamebookEntryId)
      )
        result = {
          ok: false,
          error: { kind: 'uncertain', message: 'Could not confirm the reviewed starting chapter.' },
        };
      if (!this.current(request)) return;
      const active = this.state as Extract<ReleaseState, { kind: 'active' }>;
      if (!result.ok) {
        this.advanceRun = null;
        if (result.error.kind === 'denied') {
          this.retire('denied');
          return;
        }
        const phase =
          result.error.kind === 'uncertain'
            ? 'unknown'
            : result.error.kind === 'stale'
              ? 'stale'
              : result.error.kind === 'invalid'
                ? 'invalid'
                : 'unavailable';
        if (phase !== 'unknown') this.closeSelection();
        // A rejected batch or freeze did not change input. Read the same stage once,
        // but never reuse the earlier instruction to finish it.
        if (phase === 'stale' && active.progress && (frozen.kind === 'append' || frozen.kind === 'freeze')) {
          this.request = null;
          this.update({
            ...active,
            running: false,
            busy: false,
            phase: 'selecting',
            selection: null,
            pending: null,
            changedSelection: true,
          });
          await this.perform('progress');
          return;
        }
        this.update({
          ...active,
          busy: false,
          running: false,
          error: result.error,
          pending: phase === 'unknown' ? frozen : null,
          selection: phase === 'unknown' ? active.selection : null,
          phase,
        });
        return;
      }
      const progress = result.value;
      const terminal = ['expired', 'cancelled', 'failed'].includes(progress.stage.state);
      const readiness = releaseReadiness(progress);
      const phase = terminal
        ? (progress.stage.state as 'expired' | 'cancelled' | 'failed')
        : progress.stage.mode === 'selection' && progress.stage.state === 'collecting'
          ? 'selecting'
          : readiness === 'advance'
            ? 'paused'
            : readiness;
      if (phase === 'selecting' && frozen.kind === 'append' && this.afterBatch) {
        const { batch, stage } = progress;
        const before = state.progress?.stage;
        // Never advance or close input on top of an intervening batch from another visit.
        if (
          before &&
          batch &&
          progress.stageId === state.stageId &&
          batch.firstInputPosition === before.inputCount &&
          batch.itemCount === frozen.body.occurrenceIds.length &&
          batch.inputVersion === stage.inputVersion &&
          BigInt(stage.inputVersion) === BigInt(before.inputVersion) + 1n &&
          BigInt(stage.inputCount) === BigInt(before.inputCount) + BigInt(batch.itemCount)
        )
          follow = this.afterBatch;
        this.afterBatch = null;
      }
      if (phase !== 'paused') this.advanceRun = null;
      if (phase !== 'selecting') this.closeSelection();
      this.update({
        ...active,
        progress,
        mode: progress.stage.mode,
        pending: null,
        selection: phase === 'selecting' ? active.selection : null,
        busy: false,
        running: this.advanceRun !== null || follow === 'prepare',
        changedSelection: !!active.changedSelection && frozen.kind === 'progress' && phase === 'selecting',
        phase,
        error: null,
      });
      if (frozen.kind === 'append') this.selectionWindow?.acknowledged();
    } finally {
      if (this.request === request) this.request = null;
    }
    if (follow === 'prepare') await this.freezeSelection();
    else if (follow === 'next') await this.loadSelectionPage('next');
    else await this.openSelection();
  }

  /** Restart obtains fresh owner admission first; an unresolved command must be replayed before discarding it. */
  refreshReview = async () => {
    if (!this.idle() || this.advanceRun || this.state.kind !== 'active' || this.state.phase === 'unknown') return;
    const state = this.state;
    const request = new AbortController();
    this.request = request;
    this.closeSelection();
    this.update({ ...state, selection: null, busy: true, error: null });
    try {
      const result = await this.options.native.readOwn(
        state.owner.viewer.accountId,
        state.owner.item.catalogueId,
        request.signal,
        state.owner.viewer,
      );
      if (!this.current(request)) return;
      if (!result.ok) {
        if (result.error.kind === 'denied') {
          this.retire('denied');
          return;
        }
        this.update({ ...state, selection: null, busy: false, error: result.error });
        return;
      }
      if (
        !sameHostedViewer(result.value.viewer, state.owner.viewer) ||
        result.value.item.catalogueId !== state.owner.item.catalogueId
      )
        return this.retire('denied');
      this.update({
        ...state,
        owner: result.value,
        phase: 'review',
        changedSelection: false,
        gamebook: null,
        stageId: null,
        mode: null,
        review: null,
        progress: null,
        pending: null,
        selection: null,
        busy: false,
        error: null,
      });
      this.options.locate?.(null);
    } finally {
      if (this.request === request) this.request = null;
    }
  };
}
