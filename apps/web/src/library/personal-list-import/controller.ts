import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import {
  freezeVndbCommand,
  newVndbKey,
  VNDB_ID,
  VNDB_XML_BYTES,
  type VndbApplyRow,
  type VndbCommand,
  type VndbFailure,
  type VndbOutcome,
  type VndbPage,
  type VndbPort,
  type VndbPreview,
  type VndbReviewResult,
  type VndbReviewInput,
  type VndbRow,
  type VndbScoreDecision,
  type VndbUnknown,
} from './contract';
import type { VndbVisit } from './visit';
import type { VndbReviewAddress } from './address';

export type VndbStage = 'upload' | 'cleanup' | 'review' | 'confirm' | 'applying' | 'results' | 'removed';
export type VndbNotice = VndbFailure | VndbUnknown | { kind: 'file-read' | 'file-too-large' } | null;
export type VndbScoreNotice = {
  ordinal: number;
  reason: string;
  reviewId?: string;
  targetId?: string;
};
export type VndbEffect = {
  ordinal: number;
  kind: 'entry-state' | 'score';
  reviewId: string;
  targetId: string | null;
  status: string;
};
export type VndbJourneySnapshot = {
  stage: VndbStage;
  busy: boolean;
  stopping?: boolean;
  notice: VndbNotice;
  cleanupPending: boolean;
  replacementPending: boolean;
  cleanupReceipts: VndbOutcome[];
  uploadId: string | null;
  total: number;
  page: VndbPage | null;
  rows: VndbRow[];
  selection: VndbRow[];
  selectedEffects: number;
  outcomes: VndbOutcome[];
  settledEffects: VndbEffect[];
  unattempted: number[];
  unattemptedEffects: VndbEffect[];
  applying: number;
  applied: number;
  cancelled: boolean;
  stopped: 'cancelled' | 'deadline' | null;
  limits: VndbPreview['limits'] | null;
  sourceXML: string | null;
  sourceVisible: boolean;
  retryCommand: VndbCommand['kind'] | null;
  pendingOrdinals: number[];
  pendingEffects: VndbEffect[];
  scoreNotices: VndbScoreNotice[];
  reviewCurrent: boolean;
  offset: number;
};

function outcomeReviewId(outcome: VndbOutcome): string {
  return 'reviewId' in outcome ? outcome.reviewId : outcome.scoreReviewId;
}

function effectKey(ordinal: number, reviewId: string, kind: VndbEffect['kind']): string {
  return `${ordinal}:${kind}:${reviewId}`;
}

function outcomeKey(outcome: VndbOutcome): string {
  return effectKey(outcome.ordinal, outcomeReviewId(outcome), 'scoreReviewId' in outcome ? 'score' : 'entry-state');
}

function sameCommand(left: VndbCommand, right: VndbCommand): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function isVndbUnknown(value: unknown): value is VndbUnknown {
  return (
    typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'unknown' && 'command' in value
  );
}

function rowEffects(row: VndbRow): VndbEffect[] {
  const effects: VndbEffect[] = [];
  const score = scoreDecision(row);
  if (row.decision && ['reviewed', 'applying', 'skipped', 'unsupported'].includes(row.decision.status)) {
    effects.push({
      ordinal: row.ordinal,
      kind: 'entry-state',
      reviewId: row.decision.reviewId,
      targetId: row.decision.targetId,
      status: row.decision.status,
    });
  }
  if (score && ['reviewed', 'applying'].includes(score.status)) {
    effects.push({
      ordinal: row.ordinal,
      kind: 'score',
      reviewId: score.reviewId,
      targetId: score.targetId,
      status: score.status,
    });
  }
  return effects;
}

type VoteObservation = VndbRow['nativeScore']['currentVote'];

// Stored decisions and live previews need not serialize object keys in the same order.
function sameVote(left: VoteObservation, right: VoteObservation): boolean {
  if (left.state === 'set' && right.state === 'set')
    return left.units === right.units && left.revision === right.revision && left.at === right.at;
  if (left.state === 'cleared' && right.state === 'cleared')
    return left.revision === right.revision && left.at === right.at;
  return left.state === 'absent' && right.state === 'absent';
}

function scoreReviewMismatch(row: VndbRow, decision: VndbScoreDecision) {
  const question = row.nativeScore.question;
  if (
    !question ||
    decision.targetId !== row.target?.targetId ||
    decision.question.id !== question.id ||
    decision.question.revision !== question.revision ||
    decision.question.meaning !== question.meaning ||
    decision.question.grain !== question.grain ||
    decision.question.scale.min !== question.scale.min ||
    decision.question.scale.max !== question.scale.max ||
    decision.question.scale.step !== question.scale.step
  )
    return 'native-score-basis-changed';
  return sameVote(decision.currentVote, row.nativeScore.currentVote) ? null : 'native-current-vote-changed';
}

function scoreDecision(row: VndbRow): VndbScoreDecision | null {
  const decision = row.scoreDecision;
  return decision && 'action' in decision && (decision.action === 'vote' || decision.action === 'clear')
    ? decision
    : null;
}

function effectRow(effect: VndbEffect): VndbApplyRow {
  return effect.kind === 'score'
    ? { ordinal: effect.ordinal, scoreReviewId: effect.reviewId }
    : { ordinal: effect.ordinal, reviewId: effect.reviewId };
}

function unappliedEffects(rows: VndbRow[], outcomes: Map<string, VndbOutcome>): VndbEffect[] {
  return rows
    .flatMap(rowEffects)
    .filter((effect) => !outcomes.has(effectKey(effect.ordinal, effect.reviewId, effect.kind)))
    .sort((a, b) => a.ordinal - b.ordinal || a.kind.localeCompare(b.kind));
}

function effectsFromCommands(
  commands: readonly Extract<VndbCommand, { kind: 'apply' }>[],
  byOrdinal: ReadonlyMap<number, VndbRow>,
): VndbEffect[] {
  return commands.flatMap((command) =>
    command.body.rows.flatMap((row) => {
      const effects: VndbEffect[] = [];
      const current = byOrdinal.get(row.ordinal);
      if (row.reviewId) {
        effects.push({
          ordinal: row.ordinal,
          kind: 'entry-state',
          reviewId: row.reviewId,
          targetId: current?.decision?.reviewId === row.reviewId ? current.decision.targetId : null,
          status: 'pending',
        });
      }
      if (row.scoreReviewId) {
        const score = current ? scoreDecision(current) : null;
        effects.push({
          ordinal: row.ordinal,
          kind: 'score',
          reviewId: row.scoreReviewId,
          targetId: score?.reviewId === row.scoreReviewId ? score.targetId : null,
          status: 'pending',
        });
      }
      return effects;
    }),
  );
}

function outcomeEffects(outcomes: readonly VndbOutcome[], rows: readonly VndbRow[]): VndbEffect[] {
  const byOrdinal = new Map(rows.map((row) => [row.ordinal, row]));
  return outcomes.map((outcome) => {
    const score = 'scoreReviewId' in outcome;
    const id = outcomeReviewId(outcome);
    const row = byOrdinal.get(outcome.ordinal);
    const decision = row ? scoreDecision(row) : null;
    const targetId = score
      ? decision?.reviewId === id
        ? decision.targetId
        : null
      : row?.decision?.reviewId === id
        ? row.decision.targetId
        : null;
    return {
      ordinal: outcome.ordinal,
      kind: score ? 'score' : 'entry-state',
      reviewId: id,
      targetId,
      status: outcome.status,
    };
  });
}

function applyBatches(effects: readonly VndbEffect[]): VndbApplyRow[][] {
  const batches: VndbApplyRow[][] = [];
  let batch: VndbApplyRow[] = [];
  for (const effect of effects) {
    if (batch.length === 8 || batch.some((row) => row.ordinal === effect.ordinal)) {
      batches.push(batch);
      batch = [];
    }
    batch.push(effectRow(effect));
  }
  if (batch.length) batches.push(batch);
  return batches;
}

function isScoreDecision(value: VndbReviewResult): value is VndbScoreDecision {
  return 'action' in value && (value.action === 'vote' || value.action === 'clear');
}

export function createVndbJourney(input: {
  port: VndbPort;
  visit: VndbVisit;
  onProgress?: (state: VndbJourneySnapshot) => void;
}) {
  const { port, visit } = input;
  const sender = { subject: visit.subject, csrfToken: visit.csrfToken };
  let stage: VndbStage = 'upload';
  let pending = 0;
  let notice: VndbNotice = null;
  let uploadId: string | null = null;
  let total = 0;
  let page: VndbPage | null = null;
  let pageOffset = 0;
  const rows = new Map<number, VndbRow>();
  const outcomes = new Map<string, VndbOutcome>();
  const effectReferences = new Map<string, VndbEffect>();
  let retiredUnattempted: VndbEffect[] = [];
  // A refused replacement leaves the previous review on the native page.
  // Keep one retired identity per independent effect and source row for this upload.
  const withdrawnStates = new Map<number, string>();
  const withdrawnScores = new Map<number, string>();
  const scoreNotices = new Map<number, VndbScoreNotice>();
  let applyQueue: Extract<VndbCommand, { kind: 'apply' }>[] = [];
  let currentApply: Extract<VndbCommand, { kind: 'apply' }> | null = null;
  let confirmed: Extract<VndbCommand, { kind: 'apply' }>[] = [];
  let unknown: VndbCommand | null = null;
  let pendingPreview: Extract<VndbCommand, { kind: 'preview' }> | null = null;
  let cleanupCommand: Extract<VndbCommand, { kind: 'delete' }> | null = null;
  let cleanupDestination: 'upload' | 'removed' = 'removed';
  let cleanupReceipts: VndbOutcome[] = [];
  let limits: VndbPreview['limits'] | null = null;
  let cancelled = false;
  let stopped: 'cancelled' | 'deadline' | null = null;
  let stopApply = false;
  let continuation: AbortController | undefined;
  let applying = 0;
  let sourceXML: string | null = null;
  let sourceVisible = false;
  let sourceRetired = false;
  let retired = false;
  let generation = 0;

  function live(): boolean {
    if (!retired && (!visit.current() || sender.subject !== visit.subject || sender.csrfToken !== visit.csrfToken)) {
      retired = true;
      clearForReplacement();
      cleanupReceipts = [];
    }
    return !retired;
  }

  function selection(): VndbRow[] {
    return [...rows.values()]
      .filter((row) =>
        rowEffects(row).some((effect) => !outcomes.has(effectKey(effect.ordinal, effect.reviewId, effect.kind))),
      )
      .sort((a, b) => a.ordinal - b.ordinal);
  }

  function rememberRowEffects(row: VndbRow): void {
    for (const effect of rowEffects(row))
      effectReferences.set(effectKey(effect.ordinal, effect.reviewId, effect.kind), effect);
  }

  function restoreRowOutcome(row: VndbRow): void {
    const score = scoreDecision(row);
    if (score && (score.status === 'applied' || score.status === 'stale' || score.status === 'failed')) {
      const outcome: VndbOutcome = {
        ordinal: row.ordinal,
        scoreReviewId: score.reviewId,
        status: score.status,
      };
      outcomes.set(outcomeKey(outcome), outcome);
      effectReferences.set(outcomeKey(outcome), {
        ordinal: row.ordinal,
        kind: 'score',
        reviewId: score.reviewId,
        targetId: score.targetId,
        status: score.status,
      });
    }
    const decision = row.decision;
    if (
      decision &&
      (decision.status === 'applied' ||
        decision.status === 'stale' ||
        decision.status === 'failed' ||
        (decision.action === 'state' && (decision.status === 'skipped' || decision.status === 'unsupported')))
    ) {
      const outcome: VndbOutcome = {
        ordinal: row.ordinal,
        reviewId: decision.reviewId,
        status: decision.status,
      };
      outcomes.set(outcomeKey(outcome), outcome);
      effectReferences.set(outcomeKey(outcome), {
        ordinal: row.ordinal,
        kind: 'entry-state',
        reviewId: decision.reviewId,
        targetId: decision.targetId,
        status: decision.status,
      });
    }
  }

  function pendingBatch(): VndbEffect[] {
    if (!currentApply) return [];
    return effectsFromCommands([currentApply], rows).filter(
      (effect) => !outcomes.has(effectKey(effect.ordinal, effect.reviewId, effect.kind)),
    );
  }

  function snapshot(): VndbJourneySnapshot {
    if (!live()) clearForReplacement();
    const receipts = [...outcomes.values()].sort((a, b) => a.ordinal - b.ordinal);
    const selected = [...rows.values()].sort((a, b) => a.ordinal - b.ordinal);
    const unattemptedEffects = selected.length
      ? unappliedEffects(selected, outcomes)
      : retiredUnattempted.filter((effect) => !outcomes.has(effectKey(effect.ordinal, effect.reviewId, effect.kind)));
    const pendingEffects = pendingBatch();
    for (const effect of pendingEffects) {
      const remembered = effectReferences.get(effectKey(effect.ordinal, effect.reviewId, effect.kind));
      if (remembered) Object.assign(effect, remembered);
    }
    const unattempted = [...new Set(unattemptedEffects.map((effect) => effect.ordinal))];
    const selectedEffects = unappliedEffects(selection(), outcomes).length;
    return {
      stage,
      busy: live() && (pending > 0 || stage === 'applying'),
      stopping: stopApply && pending > 0,
      notice,
      cleanupPending: cleanupCommand !== null,
      replacementPending: pendingPreview !== null,
      cleanupReceipts,
      uploadId,
      total,
      page,
      rows: selected,
      selection: selection(),
      selectedEffects,
      outcomes: receipts,
      settledEffects: outcomeEffects(receipts, selected).map(
        (effect) => effectReferences.get(effectKey(effect.ordinal, effect.reviewId, effect.kind)) ?? effect,
      ),
      unattempted,
      unattemptedEffects,
      applying,
      applied: receipts.filter((item) => item.status === 'applied').length,
      cancelled,
      stopped,
      limits,
      sourceXML,
      sourceVisible,
      retryCommand: unknown?.kind ?? null,
      pendingOrdinals: [...new Set(pendingEffects.map((effect) => effect.ordinal))],
      pendingEffects,
      scoreNotices: [...scoreNotices.values()],
      reviewCurrent: !!page && !sourceRetired && !cancelled,
      offset: pageOffset,
    };
  }

  function clearForReplacement(nextUploadId?: string): void {
    continuation?.abort();
    if (nextUploadId !== uploadId) {
      withdrawnStates.clear();
      withdrawnScores.clear();
    }
    notice = null;
    uploadId = null;
    total = 0;
    page = null;
    pageOffset = 0;
    rows.clear();
    outcomes.clear();
    effectReferences.clear();
    retiredUnattempted = [];
    scoreNotices.clear();
    applyQueue = [];
    currentApply = null;
    confirmed = [];
    unknown = null;
    pendingPreview = null;
    cleanupCommand = null;
    limits = null;
    cancelled = false;
    stopped = null;
    stopApply = false;
    applying = 0;
    sourceXML = null;
    sourceVisible = false;
    sourceRetired = false;
    stage = 'upload';
  }

  function retirePrivateReview(): void {
    if (rows.size) retiredUnattempted = unappliedEffects([...rows.values()], outcomes);
    page = null;
    rows.clear();
    withdrawnStates.clear();
    withdrawnScores.clear();
    scoreNotices.clear();
    sourceXML = null;
    sourceVisible = false;
    sourceRetired = true;
    confirmed = [];
  }

  async function run<T extends { kind: string }>(
    command: VndbCommand,
    send: () => Promise<T | VndbFailure | VndbUnknown>,
    options: { retry?: boolean; concurrent?: boolean } = {},
  ): Promise<T | VndbFailure | VndbUnknown | undefined> {
    if (!live() || (pending > 0 && !options.concurrent) || (unknown !== null && !options.retry)) return undefined;
    pending += 1;
    let response: T | VndbFailure | VndbUnknown;
    try {
      response = await send();
    } finally {
      pending -= 1;
    }
    if (!live()) return undefined;
    if (isVndbUnknown(response)) {
      unknown = command;
      notice = { kind: 'unknown', command };
      return notice;
    }
    if ('status' in response) {
      if (unknown && !sameCommand(unknown, command)) {
        notice = { kind: 'unknown', command: unknown };
        return response;
      }
      // Refusal does not authorize a different apply or cleanup command on retry.
      unknown = command.kind === 'apply' || command.kind === 'delete' ? command : null;
      notice = response;
      if (command.kind === 'preview') pendingPreview = null;
      return response;
    }
    if (unknown && !sameCommand(unknown, command)) {
      notice = { kind: 'unknown', command: unknown };
      return response;
    }
    unknown = null;
    notice = null;
    return response;
  }

  async function loadPage(offset: number, retry = false): Promise<VndbJourneySnapshot> {
    const id = uploadId;
    if (!id || !live() || sourceRetired) return snapshot();
    const command: Extract<VndbCommand, { kind: 'page' }> = { kind: 'page', uploadId: id, offset };
    const ticket = generation;
    const response = await run(command, () => port.page(command), { retry });
    if (ticket !== generation) return snapshot();
    if (response && 'status' in response && ['denied', 'not-found', 'conflict'].includes(response.kind)) {
      generation += 1;
      if (response.kind === 'not-found' && !page && !limits) {
        // A missing retained address grants no authority to replace, cancel or discard that upload.
        clearForReplacement();
        notice = response;
      } else {
        retirePrivateReview();
        stage = 'results';
      }
    }
    if (!response || response.kind !== 'page' || !live()) return snapshot();
    if (
      response.value.uploadId !== id ||
      response.value.total > 5000 ||
      new Set(response.value.rows.map((row) => row.ordinal)).size !== response.value.rows.length ||
      response.value.rows.some(
        (row) => row.ordinal < offset || row.ordinal >= offset + 8 || row.ordinal >= response.value.total,
      )
    ) {
      unknown = command;
      notice = { kind: 'unknown', command };
      return snapshot();
    }
    confirmed = [];
    page = response.value;
    pageOffset = offset;
    total = response.value.total;
    for (const source of response.value.rows) {
      restoreRowOutcome(source);
      let row = source;
      const state = row.decision;
      if (
        state &&
        state.reviewId === withdrawnStates.get(row.ordinal) &&
        ['reviewed', 'skipped', 'unsupported'].includes(state.status)
      ) {
        row = { ...row, decision: null };
      }
      const decision = scoreDecision(row);
      const mismatch = decision?.status === 'reviewed' && scoreReviewMismatch(row, decision);
      if (decision?.status === 'reviewed' && decision.reviewId === withdrawnScores.get(row.ordinal)) {
        row = { ...row, scoreDecision: null };
      } else if (decision && mismatch) {
        withdrawnScores.set(row.ordinal, decision.reviewId);
        scoreNotices.set(row.ordinal, {
          ordinal: row.ordinal,
          reason: mismatch,
          reviewId: decision.reviewId,
          targetId: decision.targetId,
        });
        row = { ...row, scoreDecision: null };
      }
      rows.set(row.ordinal, row);
      rememberRowEffects(row);
    }
    page = { ...response.value, rows: response.value.rows.map((row) => rows.get(row.ordinal) ?? row) };
    cancelled = response.value.state === 'cancelled';
    if (cancelled) {
      stage = 'results';
      retirePrivateReview();
    } else stage = 'review';
    return snapshot();
  }

  async function reopen(address: VndbReviewAddress): Promise<VndbJourneySnapshot> {
    if (!live() || cleanupCommand || pending > 0 || unknown) return snapshot();
    generation += 1;
    clearForReplacement(address.uploadId);
    uploadId = address.uploadId;
    stage = 'review';
    return loadPage(address.offset);
  }

  async function sendPreview(
    command: Extract<VndbCommand, { kind: 'preview' }>,
    retry = false,
  ): Promise<VndbJourneySnapshot> {
    pendingPreview = command;
    const response = await run(command, () => port.preview(command), { retry });
    if (!response || response.kind !== 'previewed' || !live()) return snapshot();
    pendingPreview = null;
    sourceRetired = false;
    uploadId = response.value.uploadId;
    total = response.value.rows;
    limits = response.value.limits;
    stage = 'review';
    return loadPage(0);
  }

  function retireForCleanup(): void {
    const id = uploadId;
    const receipts = [...outcomes.values()];
    const references = [...effectReferences.entries()];
    const unsettled = rows.size ? unappliedEffects([...rows.values()], outcomes) : retiredUnattempted;
    generation += 1;
    clearForReplacement();
    uploadId = id;
    sourceRetired = true;
    cleanupReceipts = receipts.length ? receipts : cleanupReceipts;
    receipts.forEach((receipt) => outcomes.set(outcomeKey(receipt), receipt));
    references.forEach(([key, effect]) => effectReferences.set(key, effect));
    retiredUnattempted = unsettled;
  }

  function editReplacement(): VndbJourneySnapshot {
    if (!live()) return snapshot();
    pendingPreview = null;
    return snapshot();
  }

  async function cleanup(retry = false): Promise<VndbJourneySnapshot> {
    const command = cleanupCommand;
    if (!command || !live() || pending > 0) return snapshot();
    const response = await run(command, () => port.delete(command), { retry });
    if (response?.kind !== 'deleted' || !live()) return snapshot();
    const next = pendingPreview;
    const destination = cleanupDestination;
    const unsettled = retiredUnattempted;
    const references = [...effectReferences.entries()];
    clearForReplacement();
    if (next) return sendPreview(next);
    cleanupReceipts.forEach((receipt) => outcomes.set(outcomeKey(receipt), receipt));
    references.forEach(([key, effect]) => effectReferences.set(key, effect));
    retiredUnattempted = unsettled;
    stage = destination;
    return snapshot();
  }

  async function preview(xml: string): Promise<VndbJourneySnapshot> {
    if (!live() || (pending > 0 && !cleanupCommand) || (unknown && !cleanupCommand)) return snapshot();
    if (new TextEncoder().encode(xml).byteLength > VNDB_XML_BYTES) {
      pendingPreview = null;
      if (!cleanupCommand) notice = { kind: 'file-too-large' };
      return snapshot();
    }
    const command: Extract<VndbCommand, { kind: 'preview' }> = Object.freeze({
      kind: 'preview',
      key: newVndbKey(),
      xml,
    });
    if (cleanupCommand) {
      pendingPreview = command;
      cleanupDestination = 'upload';
      return snapshot();
    }
    const id = uploadId;
    if (id) {
      retireForCleanup();
      pendingPreview = command;
      cleanupDestination = 'upload';
      cleanupCommand = Object.freeze({ kind: 'delete', uploadId: id, key: newVndbKey() });
      stage = 'cleanup';
      return cleanup();
    }
    return sendPreview(command);
  }

  async function source(retryCommand?: Extract<VndbCommand, { kind: 'source' }>): Promise<VndbJourneySnapshot> {
    if (!uploadId || !live() || sourceRetired || (pending > 0 && !retryCommand)) return snapshot();
    const command = retryCommand ?? { kind: 'source' as const, uploadId };
    const response = await run(command, () => port.source(command), { retry: !!retryCommand });
    if (response?.kind === 'source' && live()) {
      sourceXML = response.xml;
      sourceVisible = true;
    }
    return snapshot();
  }

  function hideSource(): VndbJourneySnapshot {
    sourceVisible = false;
    return snapshot();
  }

  function replaceSource(): VndbJourneySnapshot {
    if (!live() || cleanupCommand || pending > 0 || unknown) return snapshot();
    retireForCleanup();
    return snapshot();
  }

  function retire(): void {
    retired = true;
    clearForReplacement();
    cleanupReceipts = [];
  }

  async function review(
    body: VndbReviewInput,
    retryCommand?: Extract<VndbCommand, { kind: 'review' }>,
  ): Promise<VndbJourneySnapshot> {
    if (
      !uploadId ||
      !live() ||
      sourceRetired ||
      cancelled ||
      stage === 'applying' ||
      (pending > 0 && !retryCommand) ||
      (unknown && !retryCommand)
    )
      return snapshot();
    const row = rows.get(body.ordinal);
    if (!row || (row.kind === 'retained' && body.action === 'state')) return snapshot();
    if (body.action === 'state' && (typeof body.targetId !== 'string' || !VNDB_ID.test(body.targetId) || !body.state))
      return snapshot();
    const command = retryCommand ?? freezeVndbCommand({ kind: 'review', uploadId, key: newVndbKey(), body });
    // A replacement review withdraws the prior confirmation even if admission is refused.
    stage = 'review';
    confirmed = [];
    const pendingRow: VndbRow = body.action === 'score' ? { ...row, scoreDecision: null } : { ...row, decision: null };
    if (body.action === 'score') {
      const old = scoreDecision(row);
      if (old?.status === 'reviewed') withdrawnScores.set(row.ordinal, old.reviewId);
      scoreNotices.delete(row.ordinal);
    } else if (row.decision) {
      withdrawnStates.set(row.ordinal, row.decision.reviewId);
    }
    rows.set(row.ordinal, pendingRow);
    if (page) page = { ...page, rows: page.rows.map((item) => (item.ordinal === row.ordinal ? pendingRow : item)) };
    const response = await run(command, () => port.review(command), { retry: !!retryCommand });
    if (response?.kind !== 'reviewed' || !live()) return snapshot();
    if (body.action === 'score') {
      if (isScoreDecision(response.value)) {
        // A refreshed vote basis can differ from the preview the reader approved.
        // Require another explicit review before this new basis can be selected.
        const prior = row.nativeScore.currentVote;
        if (!sameVote(prior, response.value.currentVote)) {
          withdrawnScores.set(row.ordinal, response.value.reviewId);
          scoreNotices.set(row.ordinal, {
            ordinal: row.ordinal,
            reason: 'native-current-vote-changed',
            reviewId: response.value.reviewId,
            targetId: response.value.targetId,
          });
          const updated = {
            ...pendingRow,
            nativeScore: { ...row.nativeScore, currentVote: response.value.currentVote },
          };
          rows.set(row.ordinal, updated);
          if (page) page = { ...page, rows: page.rows.map((item) => (item.ordinal === row.ordinal ? updated : item)) };
          return snapshot();
        }
        const updated: VndbRow = { ...row, scoreDecision: response.value };
        rows.set(row.ordinal, updated);
        rememberRowEffects(updated);
        if (page) page = { ...page, rows: page.rows.map((item) => (item.ordinal === row.ordinal ? updated : item)) };
      } else if ('reason' in response.value) {
        scoreNotices.set(row.ordinal, { ordinal: row.ordinal, reason: response.value.reason });
      }
    } else if (!isScoreDecision(response.value) && !('reason' in response.value)) {
      const targetChanged = response.value.targetId !== (row.target?.targetId ?? null);
      if (targetChanged) {
        const old = scoreDecision(row);
        if (old?.status === 'reviewed') withdrawnScores.set(row.ordinal, old.reviewId);
        scoreNotices.delete(row.ordinal);
      }
      const updated: VndbRow = targetChanged
        ? { ...row, decision: response.value, target: null, scoreDecision: null }
        : { ...row, decision: response.value };
      rows.set(row.ordinal, updated);
      rememberRowEffects(updated);
      if (page) page = { ...page, rows: page.rows.map((item) => (item.ordinal === row.ordinal ? updated : item)) };
      // Explicit matching changes the native vote/profile basis. Read it before offering score consent;
      // the review receipt itself is not a current target or vote preview.
      if (targetChanged) {
        return loadPage(pageOffset);
      }
    }
    stage = 'review';
    return snapshot();
  }

  async function applyBatch(command: Extract<VndbCommand, { kind: 'apply' }>, retry = false): Promise<boolean> {
    if (!live()) return false;
    const ticket = generation;
    currentApply = command;
    applying = command.body.rows.reduce((sum, row) => sum + Number(!!row.reviewId) + Number(!!row.scoreReviewId), 0);
    const response = await run(command, () => port.apply(command), { retry });
    applying = 0;
    if (ticket !== generation) return false;
    if (!response || response.kind !== 'applied' || !live()) {
      if (live()) stage = 'results';
      return false;
    }
    const expected = command.body.rows.flatMap((row) => [
      ...(row.reviewId ? [effectKey(row.ordinal, row.reviewId, 'entry-state')] : []),
      ...(row.scoreReviewId ? [effectKey(row.ordinal, row.scoreReviewId, 'score')] : []),
    ]);
    const received = response.value.outcomes.map(outcomeKey);
    if (
      response.value.uploadId !== command.uploadId ||
      new Set(received).size !== received.length ||
      received.some((key, index) => expected[index] !== key) ||
      (!response.value.stopped && received.length !== expected.length)
    ) {
      unknown = command;
      notice = { kind: 'unknown', command };
      stage = 'results';
      return false;
    }
    for (const result of response.value.outcomes) {
      const { ordinal } = result;
      const receipt: VndbOutcome =
        'scoreReviewId' in result
          ? { ordinal, scoreReviewId: result.scoreReviewId, status: result.status }
          : { ordinal, reviewId: result.reviewId, status: result.status };
      outcomes.set(outcomeKey(receipt), receipt);
    }
    stopped = response.value.stopped;
    if (stopped === 'cancelled') {
      cancelled = true;
      stopApply = true;
      retirePrivateReview();
      stage = 'results';
      return false;
    }
    const settled = response.value.outcomes.every(
      ({ status }) => status === 'applied' || status === 'skipped' || status === 'unsupported',
    );
    if (stopped === 'deadline') {
      // Kernel stops between effects. Only a positive, ordered prefix can advance
      // the frozen review. A deadline with no progress stays a deliberate Resume.
      if (!settled || !received.length || stopApply || unknown || sourceRetired) {
        stage = 'results';
        return false;
      }
      advanceDeadline();
      return true;
    }
    applyQueue.shift();
    currentApply = applyQueue[0] ?? null;
    return settled;
  }

  function advanceDeadline() {
    const remaining = pendingBatch().map(effectRow);
    if (remaining.length && currentApply)
      applyQueue[0] = freezeVndbCommand({ ...currentApply, body: { rows: remaining } });
    else applyQueue.shift();
    currentApply = applyQueue[0] ?? null;
    stopped = null;
  }

  async function continueApply(retryCommand?: Extract<VndbCommand, { kind: 'apply' }>): Promise<VndbJourneySnapshot> {
    if (!live() || (stopApply && !retryCommand)) return snapshot();
    const ticket = generation;
    let retry = retryCommand;
    while ((retry || applyQueue.length) && live() && (!stopApply || retry)) {
      const command = retry ?? applyQueue[0]!;
      stage = 'applying';
      const pendingBatchResponse = applyBatch(command, !!retry);
      input.onProgress?.(snapshot());
      const done = await pendingBatchResponse;
      retry = undefined;
      if (!done || !applyQueue.length || ticket !== generation || !live() || stopApply || unknown || sourceRetired)
        break;
      const wait = new AbortController();
      continuation = wait;
      input.onProgress?.(snapshot());
      try {
        await nextVisibleRead(AbortSignal.any([wait.signal, visit.controller.signal]));
      } catch {
        break;
      } finally {
        if (continuation === wait) continuation = undefined;
      }
      if (
        wait.signal.aborted ||
        ticket !== generation ||
        !live() ||
        visit.controller.signal.aborted ||
        unknown ||
        sourceRetired ||
        cancelled
      )
        break;
    }
    if (ticket === generation && live() && stage === 'applying') stage = 'results';
    return snapshot();
  }

  function openConfirm(): VndbJourneySnapshot {
    const effects = unappliedEffects(selection(), outcomes);
    if (stage !== 'review' || cancelled || pending > 0 || unknown || effects.length === 0) return snapshot();
    confirmed = applyBatches(effects).map((batch) =>
      freezeVndbCommand({ kind: 'apply', uploadId: uploadId!, body: { rows: batch } }),
    );
    stage = 'confirm';
    return snapshot();
  }

  async function backToReview(): Promise<VndbJourneySnapshot> {
    if (stage === 'applying' || !uploadId || unknown || sourceRetired || cancelled) return snapshot();
    confirmed = [];
    applyQueue = [];
    currentApply = null;
    stopped = null;
    stage = 'results';
    return loadPage(pageOffset);
  }

  async function confirm(): Promise<VndbJourneySnapshot> {
    if (!uploadId || cancelled || !live() || stage !== 'confirm' || pending > 0 || unknown) return snapshot();
    if (!confirmed.length) return snapshot();
    applyQueue = confirmed;
    confirmed = [];
    currentApply = applyQueue[0] ?? null;
    stopApply = false;
    stopped = null;
    stage = 'applying';
    return continueApply();
  }

  async function retryUnknown(): Promise<VndbJourneySnapshot> {
    if (cleanupCommand) return cleanup(true);
    const command = unknown;
    if (!command || !live() || pending > 0) return snapshot();
    if (command.kind === 'preview') return sendPreview(command, true);
    if (command.kind === 'page') return loadPage(command.offset, true);
    if (command.kind === 'source') return source(command);
    if (command.kind === 'review') return review(command.body, command);
    if (command.kind === 'apply') return continueApply(command);
    if (command.kind === 'cancel') {
      const response = await run(command, () => port.cancel(command), { retry: true, concurrent: true });
      if (response?.kind === 'cancelled') {
        const inFlight = applying > 0 ? currentApply : null;
        generation += 1;
        cancelled = true;
        stopped = 'cancelled';
        stage = 'results';
        retirePrivateReview();
        if (inFlight) {
          currentApply = inFlight;
          applyQueue = [inFlight];
          stopApply = true;
          unknown = inFlight;
          notice = { kind: 'unknown', command: inFlight };
        } else {
          currentApply = null;
          applyQueue = [];
        }
      }
      return snapshot();
    }
    return snapshot();
  }

  async function resume(): Promise<VndbJourneySnapshot> {
    if (
      stage !== 'results' ||
      stopped !== 'deadline' ||
      !currentApply ||
      !live() ||
      sourceRetired ||
      unknown ||
      pending > 0
    )
      return snapshot();
    advanceDeadline();
    stopApply = false;
    stage = 'applying';
    return continueApply();
  }

  async function cancelAdmission(): Promise<VndbJourneySnapshot> {
    if (!uploadId || !live() || sourceRetired || unknown || (pending > 0 && stage !== 'applying')) return snapshot();
    stopApply = true;
    continuation?.abort();
    const command: Extract<VndbCommand, { kind: 'cancel' }> = { kind: 'cancel', uploadId, key: newVndbKey() };
    const response = await run(command, () => port.cancel(command), { concurrent: true });
    if (response?.kind === 'cancelled' && live()) {
      const inFlight = applying > 0 ? currentApply : null;
      generation += 1;
      cancelled = true;
      stopped = 'cancelled';
      stage = 'results';
      retirePrivateReview();
      if (inFlight) {
        currentApply = inFlight;
        applyQueue = [inFlight];
        stopApply = true;
        unknown = inFlight;
        notice = { kind: 'unknown', command: inFlight };
      } else {
        currentApply = null;
        applyQueue = [];
      }
    }
    return snapshot();
  }

  async function discard(): Promise<VndbJourneySnapshot> {
    if (!live()) return snapshot();
    if (cleanupCommand) {
      cleanupDestination = 'removed';
      return editReplacement();
    }
    const id = uploadId;
    if (!id || pending > 0 || unknown) return snapshot();
    retireForCleanup();
    cleanupCommand = Object.freeze({ kind: 'delete', uploadId: id, key: newVndbKey() });
    cleanupDestination = 'removed';
    stage = 'cleanup';
    return cleanup();
  }

  function retryVisibleSource(): Promise<VndbJourneySnapshot> {
    return unknown?.kind === 'source' ? source(unknown) : source();
  }

  function fileReadFailed(): VndbJourneySnapshot {
    notice = { kind: 'file-read' };
    return snapshot();
  }

  return {
    snapshot,
    editReplacement,
    preview,
    reopen,
    loadPage,
    source: retryVisibleSource,
    hideSource,
    replaceSource,
    review,
    openConfirm,
    backToReview,
    confirm,
    resume,
    retryUnknown,
    cancelAdmission,
    discard,
    fileReadFailed,
    retire,
    live,
  };
}

export type VndbJourney = ReturnType<typeof createVndbJourney>;
