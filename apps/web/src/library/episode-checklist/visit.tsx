import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import type { ChecklistRow, ChecklistViewerBinding, ChecklistVisit, EpisodePageRequest } from './contract';
import { destination, EpisodePages, firstPage, type PageFailure, type PageMovement } from './catalogue';
import {
  applyChecklistOutcome,
  applyReadback,
  appendRetainedPage,
  cancelChecklistReview,
  checklistDirty,
  checklistLocked,
  matchingBinding,
  preparingVisit,
  replaceBinding,
  stageChecklistClear,
  stageChecklistReview,
  submitChecklistVisit,
  toggleRow,
} from './controller';
import {
  bindEpisodeCommand,
  outcomeFromRecord,
  retryOriginal,
  type BoundEpisodeCommand,
  type EpisodeSender,
} from './commands';
import { checklistSessionHref } from './navigation';
import { resumeBangumi } from './bangumi-progress';
import { EpisodeFileExport } from './file-export';
import type { EpisodeFile } from './episode-file';
import { EpisodeChecklistEditor, EpisodeChecklistReadout, EpisodeChecklistReview } from './editor';
import { type EpisodeName, episodeNames, markedPage } from './episode-return';
import { EpisodeChecklistRecovery } from './states';
import { Button } from '@rezics/ui/shadcn/button';

export type ChecklistInspect = (
  ids: readonly string[],
) => Promise<{ rows: ChecklistRow[]; revision: number } | { kind: 'unavailable' | 'retired' | 'denied' }>;
export type ChecklistContinue = (
  cursor?: string,
) => Promise<
  | { rows: ChecklistRow[]; next: string | null; revision: number }
  | { kind: 'stale' | 'unavailable' | 'retired' | 'denied' }
>;
export type ChecklistLoad = (page?: EpisodePageRequest) => Promise<ChecklistVisit>;

export type EpisodeChecklistHost = {
  binding: ChecklistViewerBinding | null;
  credential: () => HeadersInit | null;
  isCurrent: () => boolean;
  onRevision?: (revision: number) => void;
  sender: EpisodeSender;
  load?: ChecklistLoad;
  inspect?: ChecklistInspect;
  continueRetained?: ChecklistContinue;
  initial?: ChecklistVisit;
  /** The session host already supplies the heading and exact return routes. */
  embedded?: boolean;
};

function focusStatus(root: HTMLElement | null, current: () => boolean, selector = '[data-checklist-status]') {
  const status = root?.querySelector<HTMLElement>(selector);
  if (status?.isConnected && current()) status.focus();
}

type VisitScope = {
  token: object;
  viewer: string | null;
  locale: string | null;
  subjectId: string | null;
  sessionId: string | null;
  revision: number | null;
  cursor: string | null;
  expectedRevision?: number;
};

type VisitActivity = { kind: 'catalogue' | 'readback' | 'continuation' | 'refresh' };

function scopeFor(binding: ChecklistViewerBinding | null): Omit<VisitScope, 'token' | 'expectedRevision'> {
  return {
    viewer: binding?.viewer ?? null,
    locale: binding?.locale ?? null,
    subjectId: binding?.subjectId ?? null,
    sessionId: binding?.sessionId ?? null,
    revision: binding?.revision ?? null,
    cursor: binding?.cursor ?? null,
  };
}

function sameScopeIdentity(left: VisitScope, right: ReturnType<typeof scopeFor>): boolean {
  return (
    left.viewer === right.viewer &&
    left.locale === right.locale &&
    left.subjectId === right.subjectId &&
    left.sessionId === right.sessionId &&
    left.cursor === right.cursor
  );
}

export function EpisodeChecklistVisit({
  binding,
  credential,
  isCurrent,
  onRevision,
  sender,
  load,
  inspect,
  continueRetained,
  initial,
  embedded = false,
}: EpisodeChecklistHost) {
  const [visit, setVisitState] = useState<ChecklistVisit>(() => initial ?? preparingVisit(binding));
  const [position, setPosition] = useState(firstPage);
  const [failed, setFailed] = useState<PageFailure | null>(null);
  const moving = useRef<Element | null>(null);
  const [exporting, setExporting] = useState(false);
  const [file, setFile] = useState<EpisodeFile | null>(null);
  const [clearing, setClearing] = useState(false);
  const [activity, setActivity] = useState<VisitActivity | null>(null);
  const commands = useRef<BoundEpisodeCommand | undefined>(undefined);
  const root = useRef<HTMLDivElement>(null);
  const scope = scopeFor(binding);
  const scopeRef = useRef<VisitScope | undefined>(undefined);
  const committedScope = scopeRef.current;
  const token =
    committedScope &&
    sameScopeIdentity(committedScope, scope) &&
    (committedScope.revision === scope.revision || committedScope.expectedRevision === scope.revision)
      ? committedScope.token
      : {};
  const current = () => scopeRef.current?.token === token && isCurrent();
  const activityRef = useRef<VisitActivity | null>(null);
  const visitRef = useRef(visit);
  visitRef.current = visit;
  const admittedFacts = useRef(new Map<string, EpisodeName>());
  const bindingRef = useRef(binding);
  bindingRef.current = binding;

  const updateVisit = useCallback(
    (next: ChecklistVisit | ((currentVisit: ChecklistVisit) => ChecklistVisit)): ChecklistVisit => {
      const value = typeof next === 'function' ? next(visitRef.current) : next;
      visitRef.current = value;
      setVisitState(value);
      return value;
    },
    [],
  );

  useLayoutEffect(() => {
    const nextScope = scopeFor(bindingRef.current);
    const previous = scopeRef.current;
    if (!previous || previous.token !== token) {
      scopeRef.current = { ...nextScope, token };
    } else if (previous.revision !== nextScope.revision) {
      previous.revision = nextScope.revision;
      delete previous.expectedRevision;
    }
  }, [token, binding?.revision]);

  function beginActivity(kind: VisitActivity['kind']): VisitActivity | null {
    if (!current() || activityRef.current) return null;
    const operation = { kind };
    activityRef.current = operation;
    setActivity(operation);
    return operation;
  }

  function activityIsCurrent(operation: VisitActivity): boolean {
    return current() && activityRef.current === operation;
  }

  function finishActivity(operation: VisitActivity) {
    if (activityRef.current !== operation) return;
    activityRef.current = null;
    setActivity(null);
  }

  useLayoutEffect(() => {
    return () => {
      scopeRef.current = undefined;
      activityRef.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    updateVisit((currentVisit) => {
      const nextBinding = bindingRef.current;
      const previousBinding = currentVisit.binding;
      const cursorChanged =
        previousBinding !== null &&
        nextBinding !== null &&
        previousBinding.viewer === nextBinding.viewer &&
        previousBinding.locale === nextBinding.locale &&
        previousBinding.subjectId === nextBinding.subjectId &&
        previousBinding.sessionId === nextBinding.sessionId &&
        (previousBinding.cursor ?? null) !== (nextBinding.cursor ?? null);
      const replaced = replaceBinding(currentVisit, nextBinding);
      if (currentVisit.kind === 'submitting' && replaced.kind === 'submitting') {
        return { ...replaced, kind: 'unavailable', pending: true };
      }
      if (cursorChanged && !currentVisit.retry) {
        return {
          ...replaced,
          kind: 'stale',
          retainedNext: null,
          selection: { add: [], remove: [] },
          pending: false,
        };
      }
      return replaced;
    });
    setFile(null);
    setExporting(false);
    setClearing(false);
    commands.current = undefined;
    admittedFacts.current.clear();
    activityRef.current = null;
    setActivity(null);
    setPosition(firstPage);
    setFailed(null);
    moving.current = null;
  }, [token, updateVisit]);
  useEffect(() => {
    if (!load || visit.kind !== 'preparing' || !binding || !current()) return;
    let live = true;
    void load().then(
      (next) => {
        if (live && current()) updateVisit(next);
      },
      () => {
        if (live && current()) updateVisit((previous) => ({ ...previous, kind: 'unavailable' }));
      },
    );
    return () => {
      live = false;
    };
  }, [visit.kind, binding?.sessionId, binding?.viewer, load, token, updateVisit]);
  const returnToFiles = useRef(false);
  useLayoutEffect(() => {
    if (exporting || file || !returnToFiles.current) return;
    returnToFiles.current = false;
    focusStatus(root.current, current, '[data-episode-files]');
  }, [file, exporting]);
  useLayoutEffect(() => {
    if (visit.kind === 'denied' || visit.kind === 'retired') setFile(null);
  }, [visit.kind]);

  const reviewOpener = useRef('[data-checklist-apply]');
  const previousKind = useRef(visit.kind);
  useLayoutEffect(() => {
    if (previousKind.current === visit.kind) return;
    const previous = previousKind.current;
    previousKind.current = visit.kind;
    if (visit.kind === 'review') {
      focusStatus(root.current, current, '[data-checklist-review]');
    } else if (previous === 'review' && visit.kind === 'ready') {
      focusStatus(root.current, current, reviewOpener.current);
    } else if (
      (previous === 'submitting' ||
        previous === 'accepted' ||
        previous === 'retry' ||
        previous === 'ambiguous' ||
        previous === 'conflict') &&
      (visit.kind === 'ready' || visit.kind === 'empty') &&
      visit.outcome?.state === 'acknowledged'
    ) {
      focusStatus(root.current, current, '[data-checklist-ack-status]');
    } else if (visit.kind !== 'ready' && visit.kind !== 'review' && visit.kind !== 'submitting') {
      focusStatus(root.current, current);
    }
  }, [visit.kind, visit.outcome, current]);
  useAuthoringDeparture(
    () => current() && checklistDirty(visit),
    () => current() && checklistLocked(visit),
    `${binding?.sessionId ?? ''}:${visit.kind}:${visit.selection.add.join(',')}:${visit.selection.remove.join(',')}`,
  );

  useLayoutEffect(() => {
    if (!moving.current || activity) return;
    const target = moving.current;
    moving.current = null;
    if (!current() || (document.activeElement !== target && document.activeElement !== document.body)) return;
    const marker = root.current?.querySelector<HTMLElement>(
      failed ? '[data-episode-error]' : '[data-checklist-status], [data-episode-page], [data-checklist-ack-status]',
    );
    if (marker?.isConnected) {
      marker.focus({ preventScroll: true });
      (root.current ?? marker).scrollIntoView({ block: 'start' });
    }
  }, [activity, position, failed, current]);

  async function moveCatalogue(direction: PageMovement, seek = false) {
    const previous = visitRef.current;
    if (
      !current() ||
      !load ||
      !previous.catalogue ||
      (failed?.expired && direction !== 'first') ||
      checklistDirty(previous) ||
      checklistLocked(previous) ||
      previous.pending ||
      activityRef.current ||
      (previous.kind !== 'ready' && previous.kind !== 'empty')
    )
      return;
    const operation = beginActivity('catalogue');
    if (!operation) return;
    moving.current = document.activeElement;
    let page = previous;
    let address = position;
    const active = () => activityIsCurrent(operation) && visitRef.current === page;
    try {
      // A deliberate search can pass four fully marked windows. Commit each address so a
      // failure always retries the immediate successor of the last inspected page.
      for (let remaining = seek ? 4 : 1; remaining > 0; remaining--) {
        const requested = destination(address, direction, page.catalogue?.next ?? null);
        if (!requested) {
          setFailed({ expired: true, retry: null });
          return;
        }
        const unavailable = { expired: failed?.expired ?? false, retry: { direction, number: requested.number } };
        let next: ChecklistVisit;
        try {
          next = await load({
            ...(requested.cursor ? { cursor: requested.cursor } : {}),
            ...(direction !== 'first' && page.catalogue?.session ? { session: page.catalogue.session } : {}),
          });
        } catch {
          if (active()) setFailed(unavailable);
          return;
        }
        if (!active()) return;
        if (next.kind === 'denied' || next.kind === 'retired') {
          setFailed(null);
          setPosition(firstPage);
          admittedFacts.current.clear();
          updateVisit(next);
          return;
        }
        if (next.kind === 'stale') {
          setFailed({ expired: true, retry: null });
          return;
        }
        if (!next.catalogue || (next.kind !== 'ready' && next.kind !== 'empty')) {
          setFailed(unavailable);
          return;
        }
        setFailed(null);
        admittedFacts.current.clear();
        address = requested;
        setPosition(address);
        page = updateVisit(next);
        if (!next.catalogue.next || !markedPage(next)) return;
      }
    } finally {
      finishActivity(operation);
    }
  }

  async function resumePairs(progress: File) {
    if (
      !load ||
      file?.source !== 'bangumi' ||
      !visit.binding ||
      !visit.catalogue ||
      !current() ||
      visitRef.current !== visit ||
      checklistDirty(visit) ||
      checklistLocked(visit) ||
      failed?.expired
    )
      return;
    const operation = beginActivity('refresh');
    if (!operation) return;
    const active = () => activityIsCurrent(operation) && visitRef.current === visit;
    try {
      const restored = await resumeBangumi(file, progress).catch(() => null);
      if (!active()) return;
      if (!restored) return m.library_episode_pairs_invalid();
      const next = await load(
        position.cursor
          ? {
              cursor: position.cursor,
              ...(visit.catalogue.session ? { session: visit.catalogue.session } : {}),
            }
          : {},
      );
      if (!active()) return;
      if (next.kind === 'denied' || next.kind === 'retired' || next.kind === 'stale') {
        setFile(null);
        updateVisit(next);
        return;
      }
      if (!next.catalogue || (next.kind !== 'ready' && next.kind !== 'empty') || next.membership === 'unavailable')
        return m.library_episode_pairs_retry();
      if (
        !next.binding ||
        !matchingBinding(visit.binding, next.binding) ||
        next.inspectRevision !== visit.binding.revision
      ) {
        setFile(null);
        updateVisit({ ...preparingVisit(visit.binding), kind: 'stale' });
        return;
      }
      setFailed(null);
      setFile(restored);
      updateVisit(next);
    } catch {
      if (active()) return m.library_episode_pairs_retry();
    } finally {
      finishActivity(operation);
    }
  }

  async function refresh() {
    if (!current() || !load || activityRef.current) return;
    const capturedVisit = visitRef.current;
    const operation = beginActivity('refresh');
    if (!operation) return;
    moving.current = document.activeElement;
    // If the save was already acknowledged, retry only the current page read.
    const reread = capturedVisit.outcome?.state === 'acknowledged' && capturedVisit.catalogue;
    try {
      const next = await load(
        reread
          ? {
              ...(position.cursor ? { cursor: position.cursor } : {}),
              ...(reread.session ? { session: reread.session } : {}),
            }
          : undefined,
      );
      if (!activityIsCurrent(operation) || visitRef.current !== capturedVisit) return;
      if (reread && next.kind === 'unavailable') return;
      commands.current = undefined;
      setClearing(false);
      admittedFacts.current.clear();
      if (!reread || !next.catalogue) setPosition(firstPage);
      setFailed(null);
      updateVisit(reread && next.catalogue ? { ...next, outcome: capturedVisit.outcome } : next);
    } catch {
      // Keep the current facts and any admitted choices when refresh remains unknown.
    } finally {
      finishActivity(operation);
    }
  }

  async function submit(clear = false) {
    if (!current() || activityRef.current || visitRef.current.kind === 'submitting' || visitRef.current.pending) {
      return;
    }
    const headers = credential();
    if (!headers) return;
    const capturedVisit = visitRef.current;
    const staged = clear ? stageChecklistClear(capturedVisit) : stageChecklistReview(capturedVisit);
    updateVisit({ ...staged, kind: 'submitting', pending: true });
    const result = await submitChecklistVisit(
      staged,
      headers,
      current,
      sender,
      crypto.randomUUID(),
      commands.current,
      clear,
    );
    if (!current()) return;
    commands.current = result.command;
    if (result.visit.outcome?.state === 'acknowledged') {
      await presentAcknowledgement(result.visit, capturedVisit.rows);
    } else updateVisit(result.visit);
  }

  async function presentAcknowledgement(accepted: ChecklistVisit, rows: readonly ChecklistRow[]) {
    if (!current() || accepted.outcome?.state !== 'acknowledged') return;
    commands.current = undefined;
    if (file?.source === 'bangumi') {
      const pairs = new Map(file.pairs);
      for (const [target, { source }] of admittedFacts.current) {
        if (source) pairs.set(source.id, target);
      }
      setFile({ ...file, pairs });
    }
    admittedFacts.current.clear();
    const scopeAtAcknowledgement = scopeRef.current;
    if (scopeAtAcknowledgement?.token === token) {
      scopeAtAcknowledgement.expectedRevision = accepted.outcome.revision;
    }
    updateVisit(accepted);
    const ids = rows.map((row) => row.episodeSubjectId).filter((id): id is string => !!id);
    const operation = inspect && ids.length ? beginActivity('readback') : null;
    onRevision?.(accepted.outcome.revision);
    if (!operation || !inspect) return;
    try {
      const readback = await inspect(ids);
      if (!activityIsCurrent(operation)) return;
      if ('kind' in readback) {
        updateVisit((currentVisit) => {
          if (currentVisit.kind !== 'accepted' || currentVisit.outcome !== accepted.outcome) return currentVisit;
          if (readback.kind === 'retired' || readback.kind === 'denied') {
            return { ...preparingVisit(currentVisit.binding), kind: readback.kind };
          }
          return {
            ...currentVisit,
            kind: 'unavailable',
            seam: 'KernelClient.progressSessions({ sessionId }).episodes.get',
            pending: false,
          };
        });
        return;
      }
      updateVisit((currentVisit) => {
        if (currentVisit.kind !== 'accepted' || currentVisit.outcome !== accepted.outcome) return currentVisit;
        admittedFacts.current.clear();
        return applyReadback(currentVisit, readback.rows, readback.revision, currentVisit.retainedNext);
      });
    } catch {
      if (activityIsCurrent(operation)) {
        updateVisit((page) => ({ ...page, kind: 'unavailable', pending: false }));
      }
    } finally {
      finishActivity(operation);
    }
  }

  async function retry() {
    if (!current() || activityRef.current) return;
    const capturedVisit = visitRef.current;
    const retryCommand = capturedVisit.retry;
    if (!retryCommand) return;
    const command = bindEpisodeCommand(retryCommand, sender);
    let result: Awaited<ReturnType<typeof retryOriginal>>;
    try {
      result = await retryOriginal(command, current);
    } catch {
      if (current() && visitRef.current === capturedVisit) {
        updateVisit(applyChecklistOutcome(capturedVisit, { state: 'uncertain', command: retryCommand }));
      }
      return;
    }
    if (!result || !current() || visitRef.current !== capturedVisit) return;
    const next = applyChecklistOutcome(capturedVisit, outcomeFromRecord(retryCommand, result));
    if (next.outcome?.state === 'acknowledged') await presentAcknowledgement(next, capturedVisit.rows);
    else updateVisit(next);
  }

  async function continuePage() {
    if (!current() || !continueRetained || activityRef.current || visitRef.current.pending) return;
    const capturedVisit = visitRef.current;
    const operation = beginActivity('continuation');
    if (!operation) return;
    try {
      const page = await continueRetained(capturedVisit.retainedNext ?? undefined);
      if (!activityIsCurrent(operation) || visitRef.current !== capturedVisit) return;
      if ('kind' in page) {
        if (page.kind === 'stale') updateVisit({ ...capturedVisit, kind: 'stale', retainedNext: null });
        else if (page.kind === 'retired')
          updateVisit({ ...capturedVisit, kind: 'retired', rows: [], retainedNext: null });
        else if (page.kind === 'denied') updateVisit({ ...capturedVisit, kind: 'denied' });
        else updateVisit({ ...capturedVisit, kind: 'unavailable' });
        return;
      }
      const appended = appendRetainedPage(capturedVisit, page.rows, page.next, page.revision);
      updateVisit(
        appended.kind === 'stale'
          ? appended
          : {
              ...appended,
              selection: {
                add: [...capturedVisit.selection.add],
                remove: [...capturedVisit.selection.remove],
              },
            },
      );
    } catch {
      // Keep the captured page and choices when continuation remains unknown.
    } finally {
      finishActivity(operation);
    }
  }

  const recovery =
    visit.kind === 'preparing' ||
    visit.kind === 'denied' ||
    visit.kind === 'unavailable' ||
    visit.kind === 'retired' ||
    visit.kind === 'stale' ||
    visit.kind === 'conflict' ||
    visit.kind === 'ambiguous' ||
    visit.kind === 'retry';
  const editingUnavailable = visit.kind === 'submitting' || visit.pending || activity !== null;

  const saved = visit.outcome?.state === 'acknowledged' && !checklistDirty(visit);
  const rereadNeeded = saved && (visit.kind === 'unavailable' || visit.kind === 'accepted');
  // A retry can inspect a newer revision than the enclosing progress workspace.
  // Reopen the whole session so scalar edits and marks share the same revision.
  if (
    visit.catalogue &&
    visit.binding &&
    (visit.inspectRevision !== visit.binding.revision || (onRevision && visit.inspectRevision !== binding?.revision)) &&
    (visit.kind === 'ready' || visit.kind === 'empty')
  ) {
    return (
      <div ref={root} className="space-y-3">
        <p role="alert" data-checklist-status tabIndex={-1}>
          {m.library_progress_measures_stale()}
        </p>
        <Button
          nativeButton={false}
          variant="outline"
          className="ui-control"
          render={<a href={checklistSessionHref(visit.binding.sessionId)} />}
        >
          {m.library_progress_measures_refresh()}
        </Button>
      </div>
    );
  }
  if (exporting && load && visit.binding && visit.catalogue && visit.kind === 'ready') {
    return (
      <div ref={root}>
        <EpisodeFileExport
          load={load}
          binding={visit.binding}
          number={position.number}
          start={
            position.cursor
              ? { cursor: position.cursor, ...(visit.catalogue.session ? { session: visit.catalogue.session } : {}) }
              : {}
          }
          current={() => current() && visitRef.current === visit}
          close={() => {
            returnToFiles.current = true;
            setExporting(false);
          }}
          blocked={(kind) => {
            setExporting(false);
            updateVisit({ ...preparingVisit(visit.binding), kind });
          }}
        />
      </div>
    );
  }
  const pages =
    visit.catalogue &&
    load &&
    (position.number > 1 || visit.catalogue.next || failed) &&
    (visit.kind === 'ready' || visit.kind === 'empty') ? (
      <EpisodePages
        position={position}
        next={visit.catalogue.next}
        busy={editingUnavailable}
        failed={failed}
        dirty={checklistDirty(visit)}
        move={(direction) => void moveCatalogue(direction)}
      />
    ) : null;

  return (
    <div ref={root} className="scroll-mt-32 space-y-4">
      <EpisodeChecklistReadout visit={visit} embedded={embedded} />
      {pages}
      {recovery && !rereadNeeded ? (
        <EpisodeChecklistRecovery
          kind={visit.kind}
          {...(visit.seam === undefined ? {} : { seam: visit.seam })}
          onRetry={() => void retry()}
          onRefresh={() => void refresh()}
        />
      ) : null}
      {saved && (visit.kind === 'ready' || visit.kind === 'empty' || rereadNeeded) ? (
        <p data-checklist-ack-status tabIndex={-1} role="status" aria-live="polite" className="scroll-mt-24 text-sm">
          {rereadNeeded ? m.library_progress_measure_saved() : m.library_progress_episodes_accepted()}
        </p>
      ) : null}
      {visit.kind !== 'review' && visit.kind !== 'submitting' && activity ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {m.library_progress_episodes_preparing()}
        </p>
      ) : null}
      {rereadNeeded && !activity && load ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" data-checklist-status tabIndex={-1}>
            {m.library_progress_episodes_unavailable()}
          </p>
          <Button className="ui-control" type="button" variant="outline" onClick={() => void refresh()}>
            {m.library_progress_retry()}
          </Button>
        </div>
      ) : null}
      {visit.kind === 'review' || visit.kind === 'submitting' ? (
        <EpisodeChecklistReview
          visit={visit}
          episodeFacts={admittedFacts.current}
          busy={editingUnavailable}
          clear={clearing}
          onConfirm={() => void submit(clearing)}
          onCancel={() => {
            if (current() && !activityRef.current && !visit.retry) {
              setClearing(false);
              updateVisit(cancelChecklistReview(visit));
            }
          }}
        />
      ) : visit.kind === 'ready' || visit.kind === 'empty' ? (
        <EpisodeChecklistEditor
          embedded
          visit={visit}
          busy={editingUnavailable}
          expired={!!failed?.expired}
          {...(visit.catalogue?.next && load && !failed ? { find: () => void moveCatalogue('next', true) } : {})}
          onSelectPage={(selection) => {
            if (!current() || activityRef.current || visitRef.current !== visit || file || failed?.expired) return;
            const names = episodeNames(visit.rows);
            const selected = new Set([...selection.add, ...selection.remove]);
            admittedFacts.current = new Map([...names].filter(([id]) => selected.has(id)));
            updateVisit({ ...visit, selection });
          }}
          onUndo={
            visit.catalogue
              ? () => {
                  if (
                    !current() ||
                    activityRef.current ||
                    visitRef.current.pending ||
                    checklistLocked(visitRef.current)
                  )
                    return;
                  admittedFacts.current.clear();
                  updateVisit((page) => ({ ...page, selection: { add: [], remove: [] } }));
                  focusStatus(root.current, current, '[data-episode-page], input[type=checkbox]');
                }
              : undefined
          }
          transfer={{
            file,
            current: () => current() && !activityRef.current && visitRef.current === visit,
            facts: admittedFacts.current,
            resume: load ? resumePairs : undefined,
            prepare:
              load && visit.catalogue?.next && !failed
                ? () => {
                    if (!current() || activityRef.current || visitRef.current !== visit || checklistDirty(visit))
                      return;
                    if (saved) updateVisit({ ...visit, outcome: null });
                    setExporting(true);
                  }
                : undefined,
            change: (next) => {
              if (!current() || activityRef.current || visitRef.current !== visit || checklistDirty(visit)) return;
              if (next && saved) updateVisit({ ...visit, outcome: null });
              returnToFiles.current = !next;
              setFile(next);
            },
          }}
          onToggle={(id, completed, source) => {
            if (!current() || activityRef.current || visitRef.current.pending) return;
            if (
              file?.source === 'bangumi' &&
              (!source ||
                completed ||
                !file.entries.has(source.id) ||
                file.pairs.has(source.id) ||
                [...file.pairs.values()].includes(id) ||
                [...admittedFacts.current].some(([target, fact]) => target !== id && fact.source?.id === source.id))
            )
              return;
            const name = episodeNames(visit.rows).get(id);
            updateVisit((currentVisit) => {
              const next = toggleRow(currentVisit, id, completed);
              if (next === currentVisit) return next;
              if (next.selection.add.includes(id) || next.selection.remove.includes(id)) {
                if (name) admittedFacts.current.set(id, source ? { ...name, source } : name);
              } else {
                admittedFacts.current.delete(id);
              }
              return next;
            });
          }}
          onReview={() => {
            if (current() && !activityRef.current && !visitRef.current.pending) {
              reviewOpener.current = '[data-checklist-apply]';
              setClearing(false);
              updateVisit((currentVisit) => stageChecklistReview(currentVisit));
            }
          }}
          onClear={() => {
            if (current() && !activityRef.current && !visitRef.current.pending) {
              reviewOpener.current = '[data-checklist-clear]';
              setClearing(true);
              admittedFacts.current.clear();
              updateVisit((currentVisit) => stageChecklistClear(currentVisit));
            }
          }}
          {...(continueRetained ? { onContinue: () => void continuePage() } : {})}
        />
      ) : null}
      {visit.rows.length > 6 && !checklistDirty(visit) && !failed ? pages : null}
    </div>
  );
}
