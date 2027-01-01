import { readSparseWindows } from '../../search/read-sparse-windows';
import * as v from 'valibot';
import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import type { HomeFeedResult } from './home-feed-read';

/** Metadata identity comes from the existing exact native point route. */
export type HomeQuestion = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['rating-questions']>['get']>>['data']
>;
export const HOME_QUESTION_LIMIT = 20;
export const QUESTION_CURSOR_LIMIT = 4096;
const integer = v.pipe(v.number(), v.integer());
const revision = v.pipe(integer, v.minValue(1), v.maxValue(2_147_483_647));
const lifecycleSchema = v.strictObject({
  state: v.picklist(['active', 'retired']),
  revision,
});
const questionSchema = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  revision,
  label: v.pipe(v.string(), v.minLength(1), v.maxCodePoints(200)),
  grain: v.picklist(['work', 'release', 'episode', 'character']),
  scale: v.strictObject({ min: integer, max: integer, displayStep: v.pipe(integer, v.minValue(1)) }),
  realmId: v.optional(v.string()),
  canonicalLabel: v.optional(v.string()),
  labelRevision: v.optional(revision),
  meaning: v.optional(v.string()),
  lifecycle: v.optional(lifecycleSchema),
});
type ParsedQuestion = v.InferOutput<typeof questionSchema>;
function projectQuestion(question: ParsedQuestion): HomeQuestion {
  return {
    id: question.id,
    revision: question.revision,
    label: question.label,
    grain: question.grain,
    scale: question.scale,
    ...(question.realmId === undefined ? {} : { realmId: question.realmId }),
    ...(question.canonicalLabel === undefined ? {} : { canonicalLabel: question.canonicalLabel }),
    ...(question.labelRevision === undefined ? {} : { labelRevision: question.labelRevision }),
    ...(question.meaning === undefined ? {} : { meaning: question.meaning }),
    ...(question.lifecycle === undefined ? {} : { lifecycle: question.lifecycle }),
  };
}
export type HomeQuestionPage = NonNullable<Awaited<ReturnType<KernelClient['rating-questions']['get']>>['data']>;
const directorySchema = v.strictObject({
  ratingQuestions: v.pipe(v.array(questionSchema), v.maxLength(HOME_QUESTION_LIMIT)),
  next: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(QUESTION_CURSOR_LIMIT))),
});
export type QuestionFailure = {
  status: 'auth' | 'denied' | 'closed' | 'restart' | 'invalid' | 'lost' | 'unavailable';
  code: string;
};
export type QuestionPageResult = { status: 'ready'; page: HomeQuestionPage } | QuestionFailure;
export type QuestionPointResult = { status: 'ready'; question: HomeQuestion } | QuestionFailure;
export type HomeQuestionsReader = (cursor: string | undefined, signal: AbortSignal) => Promise<QuestionPageResult>;
export type HomeQuestionReader = (id: string, signal: AbortSignal) => Promise<QuestionPointResult>;

export function homeQuestionId(value: unknown): string | undefined {
  if (value === undefined) return;
  return v.parse(v.pipe(v.string(), v.uuid()), value);
}
function refused(status: number, error: unknown): QuestionFailure {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
      ? error.code
      : 'dependency_unavailable';
  return {
    code,
    status:
      code === 'platform_closed'
        ? 'closed'
        : ['stale_cursor', 'search_restart_required'].includes(code)
          ? 'restart'
          : code === 'invalid_cursor' || status === 400 || status === 422
            ? 'invalid'
            : status === 401
              ? 'auth'
              : status === 403
                ? 'denied'
                : status === 404
                  ? 'lost'
                  : 'unavailable',
  };
}
function failed(error: unknown): QuestionFailure {
  return isPlatformClosedError(error)
    ? { status: 'closed', code: 'platform_closed' }
    : { status: 'unavailable', code: 'dependency_unavailable' };
}
export function questionFeedFailure(result: QuestionFailure): HomeFeedResult {
  return {
    state:
      result.status === 'auth'
        ? 'auth'
        : result.status === 'denied'
          ? 'denied'
          : result.status === 'closed'
            ? 'closed'
            : 'unavailable',
    code: result.code,
  };
}

/** One explicit bounded directory read. No option hydration, counts or eligibility inference. */
export async function readHomeQuestionPage(
  client: KernelClient,
  cursor?: string,
  authorization?: string,
  signal?: AbortSignal,
): Promise<QuestionPageResult> {
  return readQuestionDirectory(client, cursor, authorization, signal);
}

/** A selected Realm uses its own native cursor. Its rows must never enter the Global selector. */
export async function readQuestionDirectory(
  client: KernelClient,
  cursor: string | undefined,
  authorization: string | undefined,
  signal: AbortSignal | undefined,
  realm?: string,
  filter?: { grain: 'work' | 'release'; prefix?: string },
): Promise<QuestionPageResult> {
  if (cursor !== undefined && (!cursor || cursor.length > QUESTION_CURSOR_LIMIT))
    return { status: 'invalid', code: 'invalid_cursor' };
  try {
    const result = await client['rating-questions'].get({
      query: {
        limit: HOME_QUESTION_LIMIT,
        ...(cursor === undefined ? {} : { cursor }),
        ...(realm === undefined ? {} : { realm }),
        ...filter,
      },
      ...(authorization ? { headers: { authorization } } : {}),
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (result.status !== 200 || result.error || !result.data) {
      const problem = refused(result.status, result.error?.value);
      // Directory failure does not establish loss of the separately selected identity.
      return problem.status === 'lost' ? { ...problem, status: 'unavailable' } : problem;
    }
    const parsed = v.safeParse(directorySchema, result.data);
    if (
      !parsed.success ||
      new Set(parsed.output.ratingQuestions.map((question) => question.id)).size !==
        parsed.output.ratingQuestions.length ||
      parsed.output.ratingQuestions.some(
        (question) =>
          question.realmId !== realm ||
          (filter && question.grain !== filter.grain) ||
          (realm === undefined && question.lifecycle?.state === 'retired'),
      )
    )
      return { status: 'unavailable', code: 'invalid_question_response' };
    if (cursor !== undefined && parsed.output.next === cursor)
      return { status: 'unavailable', code: 'repeated_question_cursor' };
    return {
      status: 'ready',
      page: {
        ratingQuestions: parsed.output.ratingQuestions.map(projectQuestion),
        next: parsed.output.next,
      },
    };
  } catch (error) {
    return failed(error);
  }
}

/** Selection/refresh only; a lost identity never becomes an unselected successful feed. */
export async function readHomeQuestion(
  client: KernelClient,
  id: string,
  authorization?: string,
  signal?: AbortSignal,
): Promise<QuestionPointResult> {
  const result = await readQuestionPoint(client, id, authorization, signal);
  if (result.status === 'ready' && result.question.realmId !== undefined)
    return { status: 'denied', code: 'question_not_global' };
  return result;
}

/** The point read establishes visibility. Each caller also binds the question to its own source. */
export async function readQuestionPoint(
  client: KernelClient,
  id: string,
  authorization: string | undefined,
  signal: AbortSignal | undefined,
): Promise<QuestionPointResult> {
  try {
    homeQuestionId(id);
    const result = await client['rating-questions']({ questionId: id }).get({
      ...(authorization ? { headers: { authorization } } : {}),
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (result.status !== 200 || result.error || !result.data) return refused(result.status, result.error?.value);
    const parsed = v.safeParse(questionSchema, result.data);
    if (!parsed.success || parsed.output.id !== id) return { status: 'unavailable', code: 'invalid_question_response' };
    if (parsed.output.lifecycle?.state === 'retired') return { status: 'lost', code: 'question_retired' };
    return { status: 'ready', question: projectQuestion(parsed.output) };
  } catch (error) {
    return failed(error);
  }
}

type Snapshot = {
  status: 'idle' | 'loading' | QuestionPageResult['status'];
  page?: HomeQuestionPage;
  laterPage?: boolean;
  selected?: HomeQuestion | undefined;
  selection: 'none' | 'loading' | QuestionPointResult['status'];
  failure?: QuestionFailure | undefined;
};
/** One page plus selected metadata, with independent abortable directory and selected-point reads. */
export function createHomeQuestionChoices(
  read: HomeQuestionsReader,
  point: HomeQuestionReader,
  changed: (question: HomeQuestion | undefined, result?: QuestionPointResult) => void,
) {
  let snapshot: Snapshot = { status: 'idle', selection: 'none' };
  let generation = 0;
  let pending: AbortController | undefined;
  let selectedPending: AbortController | undefined;
  let attempted: string | undefined;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const retire = () => {
    generation++;
    if (selectedPending)
      snapshot = {
        ...snapshot,
        selection: 'unavailable',
        failure: { status: 'unavailable', code: 'question_refresh_retired' },
      };
    pending?.abort();
    selectedPending?.abort();
    pending = selectedPending = undefined;
    snapshot = {
      ...snapshot,
      status: snapshot.status === 'loading' ? (snapshot.page ? 'ready' : 'idle') : snapshot.status,
    };
  };
  const readSelection = async (
    id: string,
    previous: HomeQuestion | undefined,
    mode: 'select' | 'restore' | 'revalidate',
  ): Promise<QuestionPointResult | undefined> => {
    const current = generation;
    const controller = new AbortController();
    selectedPending = controller;
    snapshot = { ...snapshot, selected: previous, selection: 'loading', failure: undefined };
    if (mode === 'select') changed(previous);
    emit();
    let result: QuestionPointResult;
    try {
      result = await point(id, controller.signal);
    } catch {
      result = { status: 'unavailable', code: 'dependency_unavailable' };
    }
    if (current !== generation || controller.signal.aborted) return;
    if (result.status === 'ready' && result.question.id !== id)
      result = { status: 'unavailable', code: 'invalid_question_response' };
    selectedPending = undefined;
    snapshot = {
      ...snapshot,
      selected: result.status === 'ready' ? result.question : previous,
      selection: result.status,
      failure: result.status === 'ready' ? undefined : result,
    };
    if (mode !== 'restore') changed(snapshot.selected, result);
    emit();
    return result;
  };
  const select = async (question: HomeQuestion | undefined) => {
    retire();
    if (question) return readSelection(question.id, question, 'select');
    snapshot = { ...snapshot, selected: undefined, selection: 'none', failure: undefined };
    changed(undefined);
    emit();
  };
  return {
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async restore(id?: string): Promise<QuestionPointResult | undefined> {
      retire();
      if (!id) {
        snapshot = { ...snapshot, selected: undefined, selection: 'none', failure: undefined };
        emit();
        return;
      }
      try {
        homeQuestionId(id);
      } catch {
        const result: QuestionFailure = { status: 'invalid', code: 'invalid_question_id' };
        snapshot = { ...snapshot, selected: undefined, selection: result.status, failure: result };
        emit();
        return result;
      }
      return readSelection(id, undefined, 'restore');
    },
    retire() {
      retire();
      emit();
    },
    select,
    refresh: () => select(snapshot.selected),
    async load(cursor?: string) {
      // A directory request never cancels a selected identity refresh.
      pending?.abort();
      const current = generation;
      const controller = new AbortController();
      pending = controller;
      attempted = cursor;
      snapshot = { ...snapshot, status: 'loading' };
      emit();
      let result: QuestionPageResult;
      try {
        const window = await readSparseWindows({
          cursor: cursor ?? null,
          signal: controller.signal,
          read: (address, signal) => {
            attempted = address ?? undefined;
            return read(attempted, signal);
          },
          next: (result) =>
            result.status === 'ready' && !result.page.ratingQuestions.length ? result.page.next : null,
        });
        result = window.reason === 'cycle' ? { status: 'restart', code: 'repeated_question_cursor' } : window.value;
      } catch {
        result = { status: 'unavailable', code: 'dependency_unavailable' };
      }
      if (current !== generation || controller.signal.aborted) return;
      pending = undefined;
      // Replace the old page even on failure; it is never an option history/cache.
      snapshot = {
        selected: snapshot.selected,
        selection: snapshot.selection,
        failure: snapshot.failure,
        status: result.status,
        ...(result.status === 'ready' ? { page: result.page } : {}),
        laterPage:
          !!(result.status === 'ready' ? cursor : attempted) &&
          result.status !== 'restart' &&
          result.status !== 'invalid',
      };
      const selected = snapshot.selection === 'ready' ? snapshot.selected : undefined;
      if (result.status === 'ready' && selected) {
        const newer = result.page.ratingQuestions.some(
          (question) => question.id === selected.id && question.revision > selected.revision,
        );
        if (newer) {
          await readSelection(selected.id, selected, 'revalidate');
          return;
        }
      }
      emit();
    },
    retryCursor: () => (snapshot.status === 'restart' || snapshot.status === 'invalid' ? undefined : attempted),
  };
}
