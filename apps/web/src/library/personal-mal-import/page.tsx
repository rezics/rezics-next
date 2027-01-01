import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ImportPageContent } from '../personal-list-import/catalogue-target';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ImportPageCoordinates, ImportPageReadRecovery } from '../personal-list-import/page-navigation';
import { RetainedUploadDetails, ImportJourney } from '../personal-list-import/presentation';
import { ImportReturn } from '../personal-list-import/return';
import { useEffect, useRef, useState } from 'react';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { sourceAdmissionBlock, sourceAdmissionBody } from '../rich-private-entry/admission';
import {
  captureStageFocusHandoff,
  consumeStageFocusHandoff,
  createStageFocusTracker,
  focusImportSection,
  watchStageFocusMovement,
  type StageFocusTracker,
} from '../personal-import-stage-focus';
import {
  MAL_UPLOAD_BYTES,
  newCommandKey,
  sameCommand,
  type MalApplyPage,
  type MalCommand,
  type MalFailure,
  type MalOutcome,
  type MalPage,
  type MalPreviewRow,
  type MalScoreReviewInput,
  type MalUnknown,
} from './contract';
import { MalConfirmPage, scoreConsentKey } from './confirm';
import { ImportAction } from '../../features/import-review/controls';
import { ImportDeparture } from '../../features/import-review/departure';
import { malFailureLabel, malVoteReadKey } from './meaning';
import { useMalImportPort } from './port';
import { MalResultPage } from './results';
import { MalReviewPage } from './review';
import { draftFromRow, type RowDraft } from './row';
import { malSourcePreview } from './source';
import { MalRetainedSource } from './labels';
import { MalUploadForm } from './upload';
import { ImportRetainedUpload } from '../personal-list-import/retained-upload';
import { useMalVisit, type MalVisit } from './visit';
import type { SourceAdmissionOutcome } from '../rich-private-entry/admission';
import type { MalDeliveryCustody, MalOwnVoteReadback, MalQuestion } from './contract';

type Stage = 'upload' | 'review' | 'confirm' | 'results';
type PageRequest = {
  command: Extract<MalCommand, { kind: 'page' }>;
  switchToReview: boolean;
  preserveFields: boolean;
};

type Notice = MalFailure | MalUnknown | { kind: 'too-large' } | null;

function noticeText(notice: Notice): string | null {
  if (!notice) return null;
  if (notice.kind === 'unknown') return m.library_mal_uncertain();
  if (notice.kind === 'too-large') return m.library_mal_too_large();
  return malFailureLabel(notice.kind, 'detail' in notice ? notice.detail : undefined);
}

function commandUploadId(command: MalCommand | null): string | null {
  if (!command || command.kind === 'preview' || command.kind === 'admit-source') return null;
  return command.id;
}

function commandStage(command: MalCommand | null): Stage {
  if (!command || command.kind === 'preview') return 'upload';
  return command.kind === 'apply' || command.kind === 'admit-source' ? 'results' : 'review';
}

function clickedButton(target: EventTarget | null): HTMLButtonElement | null {
  return target instanceof Element ? target.closest('button') : null;
}

export function PersonalMalImportPage({ visit }: { visit?: MalVisit | null }) {
  const observed = useMalVisit();
  const current = visit === undefined ? observed : visit;
  useOperation('library_entry.put');
  if (!current) {
    return (
      <ImportPageContent className="mx-auto w-full max-w-3xl px-4 py-6">
        <PageHeading>{m.library_mal_title()}</PageHeading>
        <p role="status">{m.library_mal_sign_in()}</p>
      </ImportPageContent>
    );
  }
  return (
    <MalImportSession
      key={`${current.identity ?? ''}:${current.subject}:${current.csrfToken}:${current.locale}`}
      visit={current}
    />
  );
}

function MalImportSession({ visit }: { visit: MalVisit }) {
  const port = useMalImportPort();
  const [restored] = useState<MalDeliveryCustody | null>(() => visit.delivery());
  const [stage, setStage] = useState<Stage>(() => commandStage(restored?.command ?? null));
  const [page, setPage] = useState<MalPage | null>(null);
  const [after, setAfter] = useState(0);
  const [pageRevision, setPageRevision] = useState(0);
  // Keep page-read focus for new pages; a remounted review stage uses the shell handoff.
  const lastFocusPageRevision = useRef(0);
  const reviewPageFocusRevision = pageRevision === lastFocusPageRevision.current ? 0 : pageRevision;
  useEffect(() => {
    lastFocusPageRevision.current = pageRevision;
  }, [pageRevision]);
  const coordinates = useRef(new ImportPageCoordinates(0));
  const [position, setPosition] = useState(() => coordinates.current.position());
  const pageRequest = useRef<PageRequest | null>(null);
  const [pageFailure, setPageFailure] = useState<PageRequest | null>(null);
  const draftReviews = useRef(new Map<number, string | null>());
  const reviewedFields = useRef(new Map<number, { version: string | null; fields: string[] }>());
  const generation = useRef(0);
  const sending = useRef(false);
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({});
  const [result, setResult] = useState<MalApplyPage | null>(restored?.result ?? null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(restored ? { kind: 'unknown', command: restored.command } : null);
  const [unknownCommand, setUnknownCommand] = useState<MalCommand | null>(restored?.command ?? null);
  const [confirmPrivacy, setConfirmPrivacy] = useState(restored?.sourceConsent.privacy ?? false);
  const [confirmTimestamps, setConfirmTimestamps] = useState(restored?.sourceConsent.timestamps ?? false);
  const [question, setQuestion] = useState<MalQuestion | null>(null);
  const [questionLoading, setQuestionLoading] = useState(false);
  const [questionUnavailable, setQuestionUnavailable] = useState(false);
  const [voteReadbacks, setVoteReadbacks] = useState<Map<string, MalOwnVoteReadback>>(() => new Map());
  const [admissions, setAdmissions] = useState<Map<number, SourceAdmissionOutcome | null>>(() => new Map());
  const delivery = useRef<MalDeliveryCustody | null>(restored);
  const unknownRef = useRef<MalCommand | null>(restored?.command ?? null);
  const sender = useRef({ subject: visit.subject, csrfToken: visit.csrfToken });
  const titles = useRef(new Map<number, string>());
  const retiredReviews = useRef(new Map<number, string>());
  const applyCommand = useRef<Extract<MalCommand, { kind: 'apply' }> | null>(
    restored?.command.kind === 'apply' ? restored.command : null,
  );
  const admitQueue = useRef<Extract<MalCommand, { kind: 'admit-source' }>[]>(
    restored?.command.kind === 'admit-source' ? [restored.command] : [],
  );
  const uploadId = useRef<string | null>(commandUploadId(restored?.command ?? null) ?? restored?.uploadId ?? null);
  const lastResult = useRef<MalApplyPage | null>(restored?.result ?? null);
  const voteGeneration = useRef(0);
  const [scoreReceipt, setScoreReceipt] = useState<MalApplyPage | null>(null);
  const confirmFlags = useRef({
    privacy: restored?.sourceConsent.privacy ?? false,
    timestamps: restored?.sourceConsent.timestamps ?? false,
  });
  const stageFocus = useRef<StageFocusTracker>(createStageFocusTracker());
  const uploadFocus = useRef<HTMLDivElement>(null);
  useLoadingFeedback(busy);
  const reviewFocus = useRef<HTMLDivElement>(null);
  const confirmFocus = useRef<HTMLDivElement>(null);
  const resultsFocus = useRef<HTMLDivElement>(null);
  const recoveryFocus = useRef<HTMLParagraphElement>(null);
  const applyUnknown = unknownCommand?.kind === 'apply';

  useVisibleRead(
    page?.id,
    stage === 'review' &&
      page?.rows.length &&
      !page.canceled &&
      !busy &&
      !unknownCommand &&
      !question &&
      !questionLoading &&
      !questionUnavailable
      ? 0
      : null,
    () => void readQuestion(),
  );
  useVisibleRead(
    scoreReceipt,
    scoreReceipt &&
      result === scoreReceipt &&
      stage === 'results' &&
      !busy &&
      !unknownCommand &&
      page?.id === scoreReceipt.id &&
      !page.canceled &&
      scoreReceipt.outcomes.some((outcome) => outcome.score?.status === 'applied')
      ? 0
      : null,
    () => {
      setScoreReceipt(null);
      if (scoreReceipt && page) void observeAppliedScores(scoreReceipt, page, after);
    },
  );

  useEffect(() => watchStageFocusMovement(stageFocus.current), []);
  useEffect(() => {
    if (applyUnknown && busy) return;
    const target =
      stage === 'upload'
        ? uploadFocus.current
        : stage === 'review'
          ? reviewFocus.current
          : stage === 'confirm'
            ? confirmFocus.current
            : stage === 'results'
              ? resultsFocus.current
              : null;
    consumeStageFocusHandoff(stageFocus.current, stage, target, live, applyUnknown ? recoveryFocus.current : null);
  }, [stage, result, applyUnknown, busy, notice]);

  useEffect(
    () => () => {
      coordinates.current.retire();
      pageRequest.current = null;
      visit.retire();
    },
    [visit],
  );

  function live() {
    return visit.current() && sender.current.subject === visit.subject && sender.current.csrfToken === visit.csrfToken;
  }

  function retireCoordinates() {
    coordinates.current.retire();
    pageRequest.current = null;
    setPageFailure(null);
    setPosition(coordinates.current.position());
  }

  function acceptCancellation() {
    generation.current += 1;
    setQuestionLoading(false);
    retireCoordinates();
    setPage((current) => (current ? { ...current, canceled: true } : current));
  }

  function resetPrivate() {
    generation.current += 1;
    retireCoordinates();
    draftReviews.current.clear();
    reviewedFields.current.clear();
    delivery.current = null;
    if (unknownCommand) visit.resolveDelivery(unknownCommand);
    unknownRef.current = null;
    setUnknownCommand(null);
    applyCommand.current = null;
    admitQueue.current = [];
    uploadId.current = null;
    titles.current = new Map();
    retiredReviews.current.clear();
    confirmFlags.current = { privacy: false, timestamps: false };
    setPage(null);
    setDrafts({});
    setAfter(0);
    setPageRevision(0);
    setResult(null);
    lastResult.current = null;
    setScoreReceipt(null);
    setQuestion(null);
    setQuestionLoading(false);
    setQuestionUnavailable(false);
    setVoteReadbacks(new Map());
    setAdmissions(new Map());
    setStage('upload');
    setNotice(null);
    setConfirmPrivacy(false);
    setConfirmTimestamps(false);
  }

  function withPreview(rows: MalPreviewRow[]): MalPreviewRow[] {
    return rows.map((row) => ({
      ...row,
      sourcePreview: row.sourcePreview ?? malSourcePreview(row),
      sourceAdmission: row.sourceAdmission ?? admissions.get(row.index) ?? null,
    }));
  }

  function setRowAdmission(index: number, outcome: SourceAdmissionOutcome | null) {
    setAdmissions((current) => new Map(current).set(index, outcome));
    setPage((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) => (row.index === index ? { ...row, sourceAdmission: outcome } : row)),
          }
        : current,
    );
  }

  function clearCurrentScoreReadings() {
    voteGeneration.current++;
    setScoreReceipt(null);
    setVoteReadbacks(new Map());
    setPage((current) => {
      if (!current) return current;
      return {
        ...current,
        rows: current.rows.map((row) => {
          const next = { ...row };
          Reflect.deleteProperty(next, 'currentScoreVote');
          return next;
        }),
      };
    });
  }

  // The owner page supplies each reviewed vote. Never turn a score receipt into current facts,
  // replace drafts or move the reader to another page to obtain them.
  async function observeAppliedScores(receipt: MalApplyPage, observed: MalPage, cursor: number) {
    if (!live() || receipt !== lastResult.current || receipt.id !== uploadId.current) return;
    const applied = new Set(
      receipt.outcomes.filter((outcome) => outcome.score?.status === 'applied').map((item) => item.row),
    );
    const epoch = generation.current;
    const votes = voteGeneration.current;
    const response = await port.page({ kind: 'page', id: receipt.id, after: cursor }).catch(() => null);
    if (
      !live() ||
      epoch !== generation.current ||
      votes !== voteGeneration.current ||
      lastResult.current !== receipt ||
      unknownRef.current ||
      response?.kind !== 'page' ||
      response.page.id !== receipt.id ||
      response.page.canceled ||
      response.page.total !== observed.total
    )
      return;
    const refreshed = new Map(response.page.rows.map((row) => [row.index, row]));
    setPage((current) => {
      if (current?.id !== receipt.id || current.canceled || votes !== voteGeneration.current) return current;
      return {
        ...current,
        rows: current.rows.map((row) => {
          const latest = refreshed.get(row.index);
          const reviewed = row.review;
          if (
            !applied.has(row.index) ||
            !reviewed?.score ||
            !reviewed.target ||
            !latest?.review?.score ||
            latest.review.version !== reviewed.version ||
            latest.review.target !== reviewed.target ||
            latest.review.score.question.id !== reviewed.score.question.id ||
            latest.review.score.question.revision !== reviewed.score.question.revision ||
            latest.currentScoreVote === undefined
          )
            return row;
          return { ...row, currentScoreVote: latest.currentScoreVote };
        }),
      };
    });
  }

  async function run<T extends { kind: string }>(
    command: MalCommand,
    send: () => Promise<T | MalFailure | MalUnknown>,
    sourceConsent = confirmFlags.current,
    retry = false,
  ) {
    if (!live() || sending.current || (unknownRef.current && (!retry || !sameCommand(unknownRef.current, command))))
      return;
    const token = generation.current;
    sending.current = true;
    setBusy(true);
    let response: T | MalFailure | MalUnknown;
    try {
      response = await send();
    } finally {
      if (token === generation.current) {
        sending.current = false;
        setBusy(false);
      }
    }
    if (token !== generation.current) return;
    if (response.kind === 'unknown') {
      const lost = response as MalUnknown;
      const custody: MalDeliveryCustody = {
        command: lost.command,
        sender: { subject: visit.subject, csrfToken: visit.csrfToken },
        sourceConsent: { ...sourceConsent },
        uploadId: uploadId.current,
        ...(lastResult.current ? { result: lastResult.current } : {}),
      };
      delivery.current = custody;
      unknownRef.current = lost.command;
      if (lost.command.kind === 'admit-source') {
        const lostAdmit = lost.command;
        const queuedIndex = admitQueue.current.findIndex((item) => item.key === lostAdmit.key);
        if (queuedIndex >= 0) {
          admitQueue.current = admitQueue.current.map((item, index) =>
            index === queuedIndex ? (lost.command as Extract<MalCommand, { kind: 'admit-source' }>) : item,
          );
        }
      }
      visit.retainDelivery(custody);
      if (live()) {
        setUnknownCommand(lost.command);
        setNotice(lost);
      }
      return response;
    }
    visit.resolveDelivery(command);
    if (delivery.current && sameCommand(delivery.current.command, command)) delivery.current = null;
    if (unknownRef.current && sameCommand(unknownRef.current, command)) unknownRef.current = null;
    if (!live()) return;
    setUnknownCommand(null);
    if (
      response.kind === 'previewed' ||
      response.kind === 'page' ||
      response.kind === 'reviewed' ||
      response.kind === 'applied' ||
      response.kind === 'done' ||
      response.kind === 'admitted' ||
      response.kind === 'conflict'
    ) {
      setNotice(null);
      return response;
    }
    setNotice(response as MalFailure);
    return response;
  }

  function acceptPage(nextPage: MalPage, cursor: number, switchToReview: boolean, preserveFields: boolean) {
    voteGeneration.current++;
    setScoreReceipt(null);
    const rows = withPreview(nextPage.rows).map((row) => {
      const review = row.review?.version === retiredReviews.current.get(row.index) ? null : row.review;
      const fields = reviewedFields.current.get(row.index);
      if (!review || (fields?.version && fields.version !== review.version)) {
        reviewedFields.current.delete(row.index);
      } else if (fields) {
        fields.version = review.version;
        return { ...row, review, selectedFields: [...fields.fields] };
      }
      return { ...row, review };
    });
    uploadId.current = nextPage.id;
    for (const row of rows) titles.current.set(row.index, row.title);
    setPage({ ...nextPage, rows });
    setAfter(cursor);
    setPageRevision((current) => current + 1);
    if (nextPage.canceled) retireCoordinates();
    else {
      coordinates.current.observe(cursor);
      setPosition(coordinates.current.position());
    }
    pageRequest.current = null;
    setPageFailure(null);
    // Keep only draft state across pages. Native rereads supply every row and review again.
    const priorVersions = new Map(draftReviews.current);
    for (const row of rows) draftReviews.current.set(row.index, row.review?.version ?? null);
    setDrafts((current) => {
      const next = { ...current };
      for (const row of rows) {
        const prior = current[row.index];
        const sameReview =
          priorVersions.has(row.index) && priorVersions.get(row.index) === (row.review?.version ?? null);
        next[row.index] =
          prior && sameReview
            ? prior
            : {
                ...draftFromRow(row, prior),
                ...(row.selectedFields ? { fields: [...row.selectedFields] } : {}),
                ...(preserveFields && prior ? { fields: prior.fields } : {}),
              };
      }
      return next;
    });
    if (switchToReview) setStage('review');
  }

  async function loadPage(
    id: string,
    cursor: number,
    switchToReview = true,
    preserveFields = false,
    retry = false,
    originalCommand?: Extract<MalCommand, { kind: 'page' }>,
  ): Promise<MalPage | null> {
    if (!live() || sending.current || (unknownRef.current && !retry)) return null;
    const token = generation.current;
    const command: Extract<MalCommand, { kind: 'page' }> = originalCommand ?? { kind: 'page', id, after: cursor };
    const request = { command, switchToReview, preserveFields };
    pageRequest.current = request;
    setPageFailure(null);
    const response = await run(command, () => port.page(command), confirmFlags.current, retry);
    if (!live() || token !== generation.current) return null;
    if (response?.kind !== 'page') {
      if (response && response.kind !== 'unknown') setPageFailure(request);
      return null;
    }
    if (!preserveFields) {
      setVoteReadbacks(new Map());
    } else {
      const refreshedKeys = response.page.rows.flatMap((row) => {
        if (row.currentScoreVote === undefined) return [];
        const target = row.review?.target ?? row.target;
        const questionId = question?.id ?? row.review?.score?.question.id;
        return target && questionId ? [malVoteReadKey(row.index, target, questionId)] : [];
      });
      if (refreshedKeys.length) {
        setVoteReadbacks((current) => {
          const next = new Map(current);
          for (const key of refreshedKeys) next.delete(key);
          return next;
        });
      }
    }
    acceptPage(response.page, cursor, switchToReview, preserveFields);
    if (!lastResult.current) {
      const outcomes = response.page.rows.flatMap((row) => (row.outcome ? [row.outcome] : []));
      if (outcomes.length) {
        const reopened: MalApplyPage = {
          id: response.page.id,
          outcomes,
          remaining: [],
          stopped: response.page.canceled,
        };
        lastResult.current = reopened;
        setResult(reopened);
      }
    }
    return response.page;
  }

  async function upload(xml: string) {
    if (!xml || new TextEncoder().encode(xml).length > MAL_UPLOAD_BYTES) {
      setNotice({ kind: 'too-large' });
      return;
    }
    if (!live() || sending.current || unknownRef.current) return;
    const previous = uploadId.current;
    resetPrivate();
    // Only the identifier remains while native replacement cleanup is unresolved.
    uploadId.current = previous;
    if (previous) {
      const remove: Extract<MalCommand, { kind: 'delete' }> = {
        kind: 'delete',
        id: previous,
        key: newCommandKey(),
      };
      const deleted = await run(remove, () => port.delete(remove));
      if (!deleted || deleted.kind !== 'done' || !live()) return;
      uploadId.current = null;
    }
    const command: Extract<MalCommand, { kind: 'preview' }> = { kind: 'preview', key: newCommandKey(), xml };
    const response = await run(command, () => port.preview(command));
    if (!response || response.kind !== 'previewed' || !live()) return;
    uploadId.current = response.id;
    await loadPage(response.id, 0);
  }

  async function saveReview(draft: RowDraft) {
    const id = uploadId.current;
    if (!id || !page || busy || unknownRef.current || !live()) return;
    if (draft.score?.action === 'adopt' && draft.score.units === undefined) return;
    const score: MalScoreReviewInput | undefined =
      draft.score?.action === 'adopt'
        ? {
            action: 'adopt',
            questionId: draft.score.questionId,
            questionRevision: draft.score.questionRevision,
            units: draft.score.units!,
            ...(draft.score.replaceCurrent ? { replaceCurrent: true } : {}),
          }
        : draft.score?.action === 'clear'
          ? draft.score
          : undefined;
    const command: Extract<MalCommand, { kind: 'review' }> = {
      kind: 'review',
      key: newCommandKey(),
      id,
      input: {
        row: draft.row,
        target: draft.target,
        skip: draft.skip,
        replace: draft.replace,
        ...(draft.labels === undefined ? {} : { labels: draft.labels }),
        ...(draft.skip || !score ? {} : { score }),
      },
    };
    const previous = page.rows.find((row) => row.index === draft.row)?.review;
    if (previous) retiredReviews.current.set(draft.row, previous.version);
    setPage((current) =>
      current
        ? { ...current, rows: current.rows.map((row) => (row.index === draft.row ? { ...row, review: null } : row)) }
        : current,
    );
    const response = await run(command, () => port.review(command));
    if (!response || response.kind !== 'reviewed' || !live()) return;
    reviewedFields.current.set(draft.row, { version: null, fields: [...draft.fields] });
    if (command.input.score && command.input.target) {
      const key = malVoteReadKey(command.input.row, command.input.target, command.input.score.questionId);
      setVoteReadbacks((current) => {
        const next = new Map(current);
        next.delete(key);
        return next;
      });
    }
    const refreshed = await loadPage(id, after, true, true);
    if (!refreshed || !live()) return;
    setDrafts((current) => ({
      ...current,
      [draft.row]: { ...(current[draft.row] ?? draft), fields: [...draft.fields] },
    }));
  }

  function queueSourceAdmissions(currentPage: MalPage, outcomes: MalOutcome[]) {
    if (!confirmFlags.current.privacy || !confirmFlags.current.timestamps) return;
    const stateApplied = new Set(outcomes.filter((item) => item.applied.includes('status')).map((item) => item.row));
    for (const row of currentPage.rows) {
      if (row.review?.skip || !stateApplied.has(row.index) || row.sourceAdmission) continue;
      const preview = row.sourcePreview ?? malSourcePreview(row);
      const body = sourceAdmissionBody(preview);
      const blocked = sourceAdmissionBlock(preview);
      const target = row.review?.target ?? row.target;
      if (!body || !target) {
        setRowAdmission(row.index, {
          status: 'unsupported',
          reason: target
            ? (blocked ?? m.library_import_source_record_unidentified())
            : m.library_import_source_subject_unmatched(),
        });
        continue;
      }
      admitQueue.current.push({
        kind: 'admit-source',
        key: newCommandKey(),
        subjectId: target,
        ordinal: row.index,
        body,
      });
    }
  }

  async function admitQueued(): Promise<boolean> {
    while (admitQueue.current.length) {
      if (!live()) return false;
      const command = admitQueue.current[0]!;
      const response = await run(command, () => port.admitSource(command));
      if (!response || response.kind === 'unknown') return false;
      if (response.kind === 'admitted' || response.kind === 'conflict') {
        setRowAdmission(command.ordinal, { status: response.kind === 'admitted' ? 'admitted' : 'conflict' });
        setNotice(null);
        admitQueue.current.shift();
        continue;
      }
      setRowAdmission(command.ordinal, { status: 'failed' });
      setNotice(response);
      return false;
    }
    return true;
  }

  async function confirm(scoreConsents: Set<string>) {
    const id = uploadId.current;
    if (!id || !page) return;
    const rows = page.rows.flatMap((row) => {
      const review = row.review;
      if (!review) return [];
      const draft = drafts[row.index] ?? draftFromRow(row);
      const fields: string[] = review.skip
        ? []
        : draft.fields.filter((field) => field === 'status' || field === 'tags');
      const consentKey = scoreConsentKey(row);
      const scoreCurrent =
        row.scoreReviewState === 'observations-match' &&
        review.score?.support.status === 'supported' &&
        review.score.admission.status === 'conditional';
      if (scoreCurrent && consentKey && scoreConsents.has(consentKey) && !review.skip) fields.push('score');
      return [{ row: row.index, version: review.version, fields }];
    });
    if (!rows.length) return;
    const command: Extract<MalCommand, { kind: 'apply' }> = { kind: 'apply', id, body: { confirm: true, rows } };
    applyCommand.current = command;
    const consent = { ...confirmFlags.current };
    const response = await run(command, () => port.apply(command), consent);
    if (!response || response.kind !== 'applied' || !live()) return;
    clearCurrentScoreReadings();
    lastResult.current = response.result;
    setResult(response.result);
    setScoreReceipt(response.result);
    setStage('results');
    queueSourceAdmissions(page, response.result.outcomes);
    await admitQueued();
  }

  async function readQuestion() {
    if (busy || questionLoading || unknownCommand || !live()) return;
    const token = generation.current;
    setQuestionLoading(true);
    const response = await port.readQuestion().catch(() => ({ kind: 'unavailable' as const }));
    if (!live() || token !== generation.current) return;
    setQuestionLoading(false);
    if (response.kind === 'question') {
      setQuestion(response.question);
      setQuestionUnavailable(false);
    } else {
      setQuestion(null);
      setQuestionUnavailable(true);
    }
  }

  async function readVote(row: MalPreviewRow, targetOverride?: string | null) {
    const targetId = targetOverride ?? row.review?.target ?? row.target;
    const questionId = question?.id ?? row.review?.score?.question.id;
    if (!targetId || !questionId || busy || unknownCommand || !live()) return;
    const token = generation.current;
    const key = malVoteReadKey(row.index, targetId, questionId);
    const votes = voteGeneration.current;
    const response = await port.readVote({ targetId, questionId });
    if (!live() || token !== generation.current || votes !== voteGeneration.current) return;
    const value = response.kind === 'vote' ? response.value : { kind: 'unavailable' as const };
    setVoteReadbacks((current) => new Map(current).set(key, value));
  }

  async function recoverApply(command: Extract<MalCommand, { kind: 'apply' }>, applied: MalApplyPage) {
    clearCurrentScoreReadings();
    lastResult.current = applied;
    setResult(applied);
    setStage('results');
    const firstRow = command.body.rows[0]?.row ?? 0;
    const cursor = Math.floor(firstRow / 20) * 20;
    const recoveredPage = await loadPage(command.id, cursor, false, true);
    if (!live() || !recoveredPage) return;
    queueSourceAdmissions(recoveredPage, applied.outcomes);
    await admitQueued();
  }

  async function retryUnknown() {
    const command = unknownCommand;
    const sourceConsent = delivery.current?.sourceConsent ?? confirmFlags.current;
    if (!command || !live()) return;
    if (command.kind === 'preview') {
      const response = await run(command, () => port.preview(command), sourceConsent, true);
      if (response?.kind === 'previewed' && live()) {
        uploadId.current = response.id;
        await loadPage(response.id, 0);
      }
    } else if (command.kind === 'page') {
      const request = pageRequest.current;
      await loadPage(
        command.id,
        command.after,
        request?.switchToReview ?? true,
        request?.preserveFields ?? false,
        true,
        command,
      );
    } else if (command.kind === 'review') {
      const response = await run(command, () => port.review(command), sourceConsent, true);
      if (response?.kind === 'reviewed' && live()) {
        reviewedFields.current.set(command.input.row, {
          version: null,
          fields: [...(drafts[command.input.row]?.fields ?? [])],
        });
        await loadPage(command.id, after, true, true);
      }
    } else if (command.kind === 'apply') {
      applyCommand.current = command;
      const response = await run(command, () => port.apply(command), sourceConsent, true);
      if (response?.kind === 'applied' && live()) await recoverApply(command, response.result);
    } else if (command.kind === 'admit-source') {
      const knownResult = delivery.current?.result;
      const knownUploadId = delivery.current?.uploadId ?? uploadId.current;
      const response = await run(command, () => port.admitSource(command), sourceConsent, true);
      if (!response || !live()) return;
      if (response.kind === 'admitted' || response.kind === 'conflict') {
        setRowAdmission(command.ordinal, { status: response.kind === 'admitted' ? 'admitted' : 'conflict' });
        admitQueue.current = admitQueue.current.filter((item) => !sameCommand(item, command));
        setNotice(null);
        if (knownResult) {
          lastResult.current = knownResult;
          setResult(knownResult);
          setStage('results');
          if (knownUploadId) {
            uploadId.current = knownUploadId;
            const cursor = Math.floor(command.ordinal / 20) * 20;
            await loadPage(knownUploadId, cursor, false, false);
          }
        }
        await admitQueued();
      }
    } else if (command.kind === 'cancel') {
      const response = await run(command, () => port.cancel(command), sourceConsent, true);
      if (response?.kind === 'done' && live()) {
        acceptCancellation();
        await loadPage(command.id, after);
      }
    } else {
      const response = await run(command, () => port.delete(command), sourceConsent, true);
      if (response?.kind === 'done' && live()) resetPrivate();
    }
  }

  async function discard() {
    const id = uploadId.current;
    if (!id || unknownCommand) return;
    const command: Extract<MalCommand, { kind: 'delete' }> = { kind: 'delete', id, key: newCommandKey() };
    const response = await run(command, () => port.delete(command));
    if (response?.kind === 'done' && live()) resetPrivate();
  }

  const locked = busy || unknownCommand !== null;
  const currentRows = page?.rows ?? [];
  const rowByIndex = new Map(currentRows.map((row) => [row.index, row]));

  function movePage(cursor: number | null) {
    const id = uploadId.current;
    if (id && cursor !== null && !locked && !page?.canceled) void loadPage(id, cursor);
  }

  function retryPage() {
    if (!pageFailure) return;
    const { command, switchToReview, preserveFields } = pageFailure;
    void loadPage(command.id, command.after, switchToReview, preserveFields, true, command);
  }

  function captureStageAction(target: EventTarget | null) {
    const button = clickedButton(target);
    const label = button?.textContent?.replace(/\s+/g, ' ').trim();
    if (!button || !label) return;

    let next: Stage | null = null;
    if (stage === 'review' && label === m.library_mal_continue_confirm()) next = 'confirm';
    else if (stage === 'review' && label === m.library_mal_label_results()) next = 'results';
    else if (stage === 'confirm' && label === m.library_mal_return_review()) next = 'review';
    else if (stage === 'confirm' && label === m.library_mal_confirm()) next = 'results';
    else if (stage === 'results' && label === m.library_mal_return_review()) next = 'review';
    else if (
      stage === 'results' &&
      !result &&
      unknownCommand?.kind === 'apply' &&
      label === m.library_mal_retry_command()
    ) {
      next = 'results';
    } else if (stage !== 'upload' && label === m.library_mal_discard()) next = 'upload';
    else if (stage !== 'upload' && unknownCommand?.kind === 'delete' && label === m.library_mal_retry_command()) {
      next = 'upload';
    } else if (stage === 'confirm' && unknownCommand?.kind === 'apply' && label === m.library_mal_retry_command()) {
      next = 'results';
    }

    const recoveryResult = next === 'results' && stage === 'results' && !result && unknownCommand?.kind === 'apply';
    if (next && (next !== stage || recoveryResult)) {
      captureStageFocusHandoff(stageFocus.current, stage, next, button);
    }
  }

  return (
    <ImportPageContent
      upload={uploadId.current}
      className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6"
      onClickCapture={(event) => captureStageAction(event.target)}
    >
      <PageHeading>{m.library_mal_title()}</PageHeading>
      <ImportJourney stage={stage} allowSourceChange={!locked && !uploadId.current} />
      {noticeText(notice) ? (
        <p role="status" ref={recoveryFocus} tabIndex={applyUnknown ? -1 : undefined} className="scroll-mt-20">
          {noticeText(notice)}
        </p>
      ) : null}
      {unknownCommand ? (
        <div className="space-y-2 rounded-md border p-3" role="group" aria-label={m.library_mal_uncertain()}>
          <p>{m.library_mal_retry_original_help()}</p>
          <ImportAction type="button" disabled={busy} onClick={() => void retryUnknown()}>
            {m.library_mal_retry_command()}
          </ImportAction>
        </div>
      ) : null}
      {pageFailure && !unknownCommand ? <ImportPageReadRecovery busy={locked} onRetry={retryPage} /> : null}
      {stage === 'upload' ? (
        <>
          <div ref={uploadFocus} tabIndex={-1} role="region" aria-label={m.library_import_upload()}>
            <MalUploadForm busy={busy} disabled={locked} onUpload={(xml) => void upload(xml)} />
          </div>
          <ImportRetainedUpload
            label={m.library_mal_label_upload_id()}
            action={m.library_mal_label_reopen()}
            disabled={locked}
            onOpen={(id) => {
              uploadId.current = id;
              void loadPage(id, 0);
            }}
          />
        </>
      ) : null}
      {stage === 'review' && page ? (
        <div ref={reviewFocus} tabIndex={-1} role="region" aria-label={m.library_import_review()}>
          <MalReviewPage
            page={page}
            drafts={drafts}
            question={question}
            questionLoading={questionLoading}
            questionUnavailable={questionUnavailable}
            voteReadbacks={voteReadbacks}
            after={after}
            pageRevision={reviewPageFocusRevision}
            position={position}
            busy={locked}
            onReadQuestion={() => void readQuestion()}
            onReadVote={(row, draft) => void readVote(row, draft.target)}
            onChangeDraft={(draft) => {
              const previous = drafts[draft.row] ?? draftFromRow(rowByIndex.get(draft.row)!);
              if (previous.target !== draft.target) {
                voteGeneration.current++;
                setVoteReadbacks(new Map());
                setDrafts((current) => ({
                  ...current,
                  [draft.row]: {
                    ...draft,
                    replace: false,
                    score: undefined,
                    labels: [],
                    pickedLabels: [],
                    fields: draft.fields.filter((field) => field !== 'tags'),
                  },
                }));
              } else {
                setDrafts((current) => ({ ...current, [draft.row]: draft }));
              }
            }}
            onSave={(draft) => void saveReview(draft)}
            onOffset={movePage}
            onNext={() => movePage(page.next)}
            onPrevious={() => movePage(position.previous)}
            onFirst={() => movePage(position.canFirst ? coordinates.current.first : null)}
            onConfirm={() => {
              confirmFlags.current = { privacy: false, timestamps: false };
              setConfirmPrivacy(false);
              setConfirmTimestamps(false);
              setStage('confirm');
            }}
          />
        </div>
      ) : null}
      {stage === 'review' && !page && uploadId.current ? (
        <div ref={reviewFocus} tabIndex={-1} role="region" aria-label={m.library_import_review()}>
          <p role="status">{m.library_mal_retry_original_help()}</p>
        </div>
      ) : null}
      {stage === 'confirm' && page ? (
        <div
          ref={confirmFocus}
          className="scroll-mt-20"
          tabIndex={-1}
          role="region"
          aria-label={applyUnknown ? m.library_mal_submitted_changes() : m.library_import_confirm()}
        >
          <MalConfirmPage
            rows={page.rows}
            drafts={drafts}
            busy={locked}
            confirmPrivacy={confirmPrivacy}
            confirmTimestamps={confirmTimestamps}
            question={question}
            voteReadbacks={voteReadbacks}
            onBack={() => setStage('review')}
            onShowRetry={
              applyUnknown
                ? () => {
                    if (live() && recoveryFocus.current) focusImportSection(recoveryFocus.current);
                  }
                : undefined
            }
            onConfirm={(consents) => void confirm(consents)}
            onConfirmSource={(choice) => {
              if (choice.privacy !== undefined) {
                confirmFlags.current.privacy = choice.privacy;
                setConfirmPrivacy(choice.privacy);
              }
              if (choice.timestamps !== undefined) {
                confirmFlags.current.timestamps = choice.timestamps;
                setConfirmTimestamps(choice.timestamps);
              }
            }}
          />
        </div>
      ) : null}
      {stage === 'results' && result ? (
        <div
          ref={resultsFocus}
          className="scroll-mt-20"
          tabIndex={-1}
          role="region"
          aria-label={m.library_import_results()}
        >
          <MalResultPage
            result={result}
            titles={titles.current}
            admissions={admissions}
            rows={currentRows}
            questionId={question?.id ?? null}
            voteReadbacks={voteReadbacks}
            busy={locked}
            canRetry={
              !!applyCommand.current &&
              result.outcomes.some(
                (item) =>
                  item.status === 'failed' ||
                  item.score?.status === 'failed' ||
                  item.labels?.some((label) => label.status === 'failed'),
              )
            }
            canRetrySource={admitQueue.current.length > 0 && !unknownCommand && notice !== null}
            onRetrySource={() => void admitQueued()}
            onRetry={() => {
              const command = applyCommand.current;
              if (!command || unknownCommand) return;
              void run(command, () => port.apply(command), delivery.current?.sourceConsent).then(async (response) => {
                if (response?.kind === 'applied' && live()) {
                  clearCurrentScoreReadings();
                  lastResult.current = response.result;
                  setResult(response.result);
                  setScoreReceipt(response.result);
                  if (page) queueSourceAdmissions(page, response.result.outcomes);
                  await admitQueued();
                }
              });
            }}
            onReview={() => {
              voteGeneration.current++;
              setScoreReceipt(null);
              setStage('review');
            }}
            onReadVote={(row) => void readVote(row)}
          />
        </div>
      ) : null}
      {stage === 'results' && !result ? (
        <div ref={resultsFocus} tabIndex={-1} role="region" aria-label={m.library_import_results()}>
          <p role="status">{m.library_mal_retry_original_help()}</p>
        </div>
      ) : null}
      {stage === 'review' && result ? (
        <ImportAction type="button" onClick={() => setStage('results')}>
          {m.library_mal_label_results()}
        </ImportAction>
      ) : null}
      {page ? (
        <RetainedUploadDetails value={page.id} label={m.library_mal_label_upload_id()}>
          <MalRetainedSource key={page.id} id={page.id} />
        </RetainedUploadDetails>
      ) : null}
      {uploadId.current ? (
        <ImportAction
          type="button"
          variant="outline"
          disabled={locked}
          onClick={async () => {
            const id = uploadId.current!;
            const command: Extract<MalCommand, { kind: 'cancel' }> = {
              kind: 'cancel',
              id,
              key: newCommandKey(),
            };
            const response = await run(command, () => port.cancel(command));
            if (response?.kind === 'done' && live()) {
              acceptCancellation();
              await loadPage(id, after);
            }
          }}
        >
          {m.library_mal_label_cancel()}
        </ImportAction>
      ) : null}
      {uploadId.current ? (
        <ImportAction type="button" variant="outline" disabled={locked} onClick={() => void discard()}>
          {m.library_mal_discard()}
        </ImportAction>
      ) : null}
      {stage !== 'results' ? <ImportReturn /> : null}
      <ImportDeparture
        title={m.library_mal_leave_title()}
        description={locked ? m.library_mal_leave_pending() : m.library_mal_leave_help()}
        stayLabel={m.library_mal_stay()}
        leaveLabel={m.library_mal_leave()}
        active={!!uploadId.current}
        locked={locked}
        onDiscard={() => void discard()}
      />
    </ImportPageContent>
  );
}
