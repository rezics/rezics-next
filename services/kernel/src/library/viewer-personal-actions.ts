import type { OperationCatalogue } from '@rezics/operations';
import type { Pool } from 'pg';
import type { Access, Actor } from '../request/access.ts';
import { withReadTransaction } from '../semantic/read.ts';
import type {
  ViewerActionBinding,
  ViewerActionBindings,
  ViewerActionResource,
  ViewerActionResources,
} from '../access/viewer-actions.ts';
import { readViewerActions } from './access-port.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { routeOf } from '../route/route.ts';
import type {
  ViewerFactsPage,
  ViewerPersonalAction,
  ViewerPersonalActionInput,
  ViewerPersonalActionState,
  ViewerPersonalActionsPage,
  ViewerQuestion,
} from './contract/index.ts';
export type {
  ViewerPersonalAction,
  ViewerPersonalActionInput,
  ViewerPersonalActionState,
  ViewerPersonalActionsPage,
  ViewerPersonalFact,
} from './contract/index.ts';
import {
  MAX_VIEWER_FACTS_INPUT_BYTES,
  MAX_VIEWER_FACTS_RESPONSE_BYTES,
  MAX_VIEWER_FACTS_ROWS,
} from './viewer-facts-schema.ts';
import {
  attachViewerBookCompletion,
  prepareViewerFactsForRecheck,
  readViewerFacts,
  viewerFactsCurrent,
  type PreparedViewerFacts,
} from './viewer-facts.ts';

const SUBJECT_TYPE = /^[A-Za-z][A-Za-z0-9_.-]*(?::[A-Za-z][A-Za-z0-9_.-]*)?$/;
const SEMANTIC_SUBJECT_RESOURCE_TYPE = 'semantic.subject';
const PERSONAL_OPERATIONS = new Map([
  ['library_entry.put', 'library_entry:update'],
  ['library_entry.delete', 'library_entry:delete'],
  ['progress_session.create', 'progress_session:create'],
  ['progress_session.record', 'progress_session:update'],
  ['rating.vote_put', 'rating:vote'],
  ['rating.vote_delete', 'rating:vote'],
]);

/** Project only commands the private row can offer. Progress and vote writers carry no
 * resource declaration. Bind their native account or token checks here, without
 * adding grants or changing the public viewer-actions catalogue. */
export function compilePersonalActionBindings(
  mounted: ViewerActionBindings,
  operations: OperationCatalogue,
): ViewerActionBindings {
  const result = new Map<string, readonly ViewerActionBinding[]>();
  for (const [type, bindings] of mounted) {
    const entries = bindings.filter(
      ({ action, operationId, authority }) =>
        authority === 'own-account' &&
        (operationId === 'library_entry.put' || operationId === 'library_entry.delete') &&
        PERSONAL_OPERATIONS.get(operationId) === action,
    );
    if (entries.length) result.set(type, Object.freeze(entries));
  }
  const subject = [...(result.get(SEMANTIC_SUBJECT_RESOURCE_TYPE) ?? [])];
  for (const [operationId, action] of PERSONAL_OPERATIONS) {
    if (action.startsWith('library_entry:')) continue;
    const operation = operations.get(operationId);
    const vote = action === 'rating:vote';
    const group = vote ? 'personal_library' : 'reading_progress';
    if (
      operation?.action !== action ||
      operation.audience !== 'account' ||
      operation.exposure !== `gate:${group}` ||
      operation.resourceTypes.length ||
      operation.authority ||
      operation.requiredActions?.length ||
      operation.requiredExposures?.length
    )
      continue;
    subject.push({
      operationId,
      action,
      authority: vote ? 'token-scope' : 'own-account',
      exposure: { kind: 'gate', group },
    });
  }
  result.set(SEMANTIC_SUBJECT_RESOURCE_TYPE, Object.freeze(subject));
  return result;
}

export type ViewerPersonalActionRuntime = Readonly<{
  access: Access;
  resources: ViewerActionResources;
  bindings: ViewerActionBindings;
  clock: () => Date;
}>;
export type ViewerPersonalActionsReader = (
  actor: Actor,
  rows: readonly ViewerPersonalActionInput[],
  questionId: string,
  deadline: number,
  bookCompletion?: true,
) => Promise<ViewerPersonalActionsPage>;

export type ViewerPersonalActionsDependencies = Readonly<{
  pool: Pool;
  viewerActionRuntime: () => ViewerPersonalActionRuntime;
  /** This physical pool covers all requested Subject and identity control homes. */
  coLocatedHomes?: true;
}>;

type ActionReference = Readonly<{ type: string; id: string }>;
type ActionResult = Awaited<ReturnType<typeof readViewerActions>>['resources'][number];
type InternalActionState = ViewerPersonalActionState;
type ActionRuntimeSnapshot = Readonly<{
  runtime: ViewerPersonalActionRuntime;
  resourceTypes: readonly string[];
  resources: readonly (ViewerActionResource | undefined)[];
  bindings: string;
}>;

function refKey(reference: ActionReference): string {
  return `${reference.type}/${reference.id}`;
}

function validateRows(rows: readonly ViewerPersonalActionInput[], questionId: string): ViewerPersonalActionInput[] {
  if (!Array.isArray(rows) || rows.length > MAX_VIEWER_FACTS_ROWS || routeOf(questionId) === null)
    throw new RangeError('Viewer facts require an explicit routed question and at most 100 rows');
  const copied = Array.from(rows, (row) => {
    if (
      !row ||
      typeof row.rowKey !== 'string' ||
      row.rowKey.length === 0 ||
      typeof row.subjectId !== 'string' ||
      routeOf(row.subjectId) === null ||
      typeof row.resourceType !== 'string' ||
      !SUBJECT_TYPE.test(row.resourceType)
    )
      throw new TypeError('Viewer personal action rows require a key, routed Subject and resource type');
    return Object.freeze({ rowKey: row.rowKey, subjectId: row.subjectId, resourceType: row.resourceType });
  });
  const bytes = new TextEncoder().encode(JSON.stringify({ questionId, rows: copied })).byteLength;
  if (bytes > MAX_VIEWER_FACTS_INPUT_BYTES)
    throw new RangeError(`Viewer personal action input exceeds ${MAX_VIEWER_FACTS_INPUT_BYTES} encoded bytes`);
  return copied;
}

function unavailablePage(reason: 'identity' | 'currentness' | 'response_limit'): ViewerPersonalActionsPage {
  return { state: 'unavailable', reason, retryable: reason !== 'response_limit' };
}

function standardQuestionCurrent(questionId: string, question: ViewerQuestion | null): boolean {
  return (
    questionId === STANDARD_QUESTION_ID &&
    question?.id === STANDARD_QUESTION_ID &&
    question.revision === 1 &&
    question.scale.min === 0 &&
    question.scale.max === 20 &&
    question.scale.displayStep === 1 &&
    question.meaning.length > 0
  );
}

function personalOperation(action: string, operation: string, allowManualScore: boolean) {
  return PERSONAL_OPERATIONS.get(operation) === action && (action !== 'rating:vote' || allowManualScore);
}

function personalActions(
  actions: readonly Readonly<{ action: string; operations: readonly string[] }>[],
  allowManualScore: boolean,
): readonly ViewerPersonalAction[] {
  const projected: ViewerPersonalAction[] = [];
  for (const entry of actions) {
    const operations = entry.operations.filter((operation) =>
      personalOperation(entry.action, operation, allowManualScore),
    );
    if (operations.length) projected.push({ action: entry.action, operations });
  }
  return projected;
}

function sameActionRuntime(left: ActionRuntimeSnapshot, right: ActionRuntimeSnapshot): boolean {
  return (
    left.runtime.access === right.runtime.access &&
    left.runtime.clock === right.runtime.clock &&
    left.resourceTypes.length === right.resourceTypes.length &&
    left.resourceTypes.every((type, index) => type === right.resourceTypes[index]) &&
    left.resources.length === right.resources.length &&
    left.resources.every((resource, index) => resource === right.resources[index]) &&
    left.bindings === right.bindings
  );
}

function snapshotActionRuntime(
  runtime: ViewerPersonalActionRuntime,
  resourceTypes: readonly string[],
): ActionRuntimeSnapshot {
  const types = [...resourceTypes];
  return {
    runtime,
    resourceTypes: types,
    resources: types.map((type) => runtime.resources.get(type)),
    bindings: JSON.stringify(types.map((type) => [type, runtime.bindings.get(type) ?? []])),
  };
}

function personalActionReferences(rows: readonly ViewerPersonalActionInput[]): ActionReference[] {
  const unique = new Map<string, ActionReference>();
  for (const row of rows) {
    for (const type of [SEMANTIC_SUBJECT_RESOURCE_TYPE, row.resourceType]) {
      const reference = { type, id: row.subjectId };
      unique.set(refKey(reference), reference);
    }
  }
  return [...unique.values()];
}

function combineActionStates(
  rows: readonly ViewerPersonalActionInput[],
  observed: ReadonlyMap<string, InternalActionState>,
): Map<string, InternalActionState> {
  const unique = new Map<string, ActionReference>();
  for (const row of rows) {
    const reference = { type: row.resourceType, id: row.subjectId };
    unique.set(refKey(reference), reference);
  }
  const result = new Map<string, InternalActionState>();
  for (const reference of unique.values()) {
    const subjectState = observed.get(refKey({ type: SEMANTIC_SUBJECT_RESOURCE_TYPE, id: reference.id }));
    const typedState = observed.get(refKey(reference));
    if (!subjectState || !typedState) {
      result.set(refKey(reference), { state: 'unavailable', reason: 'dependency' });
      continue;
    }
    if (subjectState.state === 'unavailable' || typedState.state === 'unavailable') {
      result.set(refKey(reference), subjectState.state === 'unavailable' ? subjectState : typedState);
      continue;
    }
    const merged = new Map<string, Set<string>>();
    for (const action of [...subjectState.allowed, ...typedState.allowed]) {
      const operations = merged.get(action.action) ?? new Set<string>();
      for (const operation of action.operations) operations.add(operation);
      merged.set(action.action, operations);
    }
    result.set(refKey(reference), {
      state: 'current',
      allowed: [...merged]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([action, operations]) => ({ action, operations: [...operations].sort() })),
    });
  }
  return result;
}

async function readActionProjection(
  dependencies: ViewerPersonalActionsDependencies,
  runtime: ViewerPersonalActionRuntime,
  actor: Actor,
  references: readonly ActionReference[],
  rows: readonly ViewerPersonalActionInput[],
  deadline: number,
  questionId: string,
  question: ViewerQuestion | null,
): Promise<Map<string, InternalActionState>> {
  const observed = new Map<string, InternalActionState>();
  // The mounted reader handles mixed resource types. Each occurrence still needs
  // both its generic Subject and its exact type before either can offer actions.
  for (let start = 0; start < references.length; start += MAX_VIEWER_FACTS_ROWS) {
    const batch = references.slice(start, start + MAX_VIEWER_FACTS_ROWS);
    const page = await readActionBatch(dependencies, runtime, actor, batch, deadline, questionId, question);
    for (const [key, state] of page) observed.set(key, state);
  }
  return combineActionStates(rows, observed);
}

async function readActionBatch(
  dependencies: ViewerPersonalActionsDependencies,
  runtime: ViewerPersonalActionRuntime,
  actor: Actor,
  references: readonly ActionReference[],
  deadline: number,
  questionId: string,
  question: ViewerQuestion | null,
): Promise<Map<string, InternalActionState>> {
  const results = new Map<string, InternalActionState>();
  const admitted = references.filter(({ type }) => runtime.resources.has(type));
  for (const reference of references) {
    if (!runtime.resources.has(reference.type))
      results.set(refKey(reference), { state: 'unavailable', reason: 'admission' });
  }
  if (admitted.length === 0) return results;

  const allowManualScore = standardQuestionCurrent(questionId, question);
  const bindings: ViewerActionBindings = new Map(
    [...new Set(admitted.map(({ type }) => type))].map((type) => [
      type,
      (runtime.bindings.get(type) ?? []).filter(({ action, operationId }) =>
        personalOperation(action, operationId, allowManualScore),
      ),
    ]),
  );
  const page = await readViewerActions(
    {
      pool: dependencies.pool,
      access: runtime.access,
      resources: runtime.resources,
      bindings,
      clock: runtime.clock,
    },
    actor,
    admitted,
    deadline,
  );
  for (const result of page.resources as readonly ActionResult[]) {
    const key = refKey({ type: result.type, id: result.id });
    if ('error' in result) {
      results.set(key, { state: 'unavailable', reason: 'admission' });
      continue;
    }
    results.set(key, {
      state: 'current',
      allowed: personalActions(result.viewerActions, allowManualScore),
    });
  }
  return results;
}

function unavailableStates(
  references: readonly ActionReference[],
  reason: Extract<ViewerPersonalActionState, { state: 'unavailable' }>['reason'],
): Map<string, InternalActionState> {
  return new Map(references.map((reference) => [refKey(reference), { state: 'unavailable', reason }]));
}

function matchingActionStates(
  first: ReadonlyMap<string, InternalActionState>,
  final: ReadonlyMap<string, InternalActionState>,
  references: readonly ActionReference[],
): Map<string, InternalActionState> {
  const result = new Map<string, InternalActionState>();
  for (const reference of references) {
    const key = refKey(reference);
    const before = first.get(key);
    const after = final.get(key);
    if (!before || !after) {
      result.set(key, { state: 'unavailable', reason: 'dependency' });
      continue;
    }
    result.set(
      key,
      JSON.stringify(before) === JSON.stringify(after) ? after : { state: 'unavailable', reason: 'currentness' },
    );
  }
  return result;
}

async function currentFacts(
  dependencies: ViewerPersonalActionsDependencies,
  actor: Actor,
  prepared: PreparedViewerFacts,
  runtime: ViewerPersonalActionRuntime,
  deadline: number,
): Promise<boolean> {
  try {
    return await viewerFactsCurrent(
      { pool: dependencies.pool, access: runtime.access, ...(dependencies.coLocatedHomes && { coLocatedHomes: true }) },
      actor,
      prepared,
      deadline,
    );
  } catch {
    return false;
  }
}

/**
 * Compose exact Entry and standard-score facts with the current mounted Access actions.
 * Rows are already source-admitted by the caller; this helper preserves their original Subject IDs.
 */
export async function readViewerPersonalActionsPage(
  dependencies: ViewerPersonalActionsDependencies,
  actor: Actor,
  inputRows: readonly ViewerPersonalActionInput[],
  questionId: string,
  deadline: number,
  bookCompletion?: true,
): Promise<ViewerPersonalActionsPage> {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const accountActor = actor;
  const rows = validateRows(inputRows, questionId);
  let initialRuntime: ViewerPersonalActionRuntime;
  try {
    initialRuntime = dependencies.viewerActionRuntime();
  } catch {
    return unavailablePage('currentness');
  }
  const prepared = await prepareViewerFactsForRecheck(
    {
      pool: dependencies.pool,
      access: initialRuntime.access,
      ...(dependencies.coLocatedHomes && { coLocatedHomes: true }),
      bookCompletion: bookCompletion === true,
    },
    accountActor,
    rows.map(({ rowKey, subjectId }) => ({ rowKey, subjectId })),
    questionId,
    deadline,
  );
  const observed = await withReadTransaction(
    dependencies.pool,
    (client) => readViewerFacts(client, accountActor, prepared),
    deadline,
  );
  if (observed.state !== 'current') return observed;
  const facts = bookCompletion
    ? await attachViewerBookCompletion(
        dependencies.pool,
        prepared,
        observed,
        rows.map(({ resourceType }) => resourceType),
        deadline,
      )
    : observed;

  const actionReferences = personalActionReferences(rows);
  if (actionReferences.length === 0) {
    if (!(await currentFacts(dependencies, accountActor, prepared, initialRuntime, deadline)))
      return unavailablePage('currentness');
    const result: ViewerPersonalActionsPage = {
      state: 'current',
      question: facts.question,
      rows: [],
    };
    return new TextEncoder().encode(JSON.stringify(result)).byteLength <= MAX_VIEWER_FACTS_RESPONSE_BYTES
      ? result
      : unavailablePage('response_limit');
  }

  const resourceTypes = [...new Set(actionReferences.map(({ type }) => type))];
  let firstRuntime: ViewerPersonalActionRuntime;
  let firstRuntimeSnapshot: ActionRuntimeSnapshot;
  let first: Map<string, InternalActionState>;
  try {
    firstRuntime = dependencies.viewerActionRuntime();
    firstRuntimeSnapshot = snapshotActionRuntime(firstRuntime, resourceTypes);
    first = await readActionProjection(
      dependencies,
      firstRuntime,
      accountActor,
      actionReferences,
      rows,
      deadline,
      questionId,
      facts.question,
    );
  } catch {
    if (!(await currentFacts(dependencies, accountActor, prepared, initialRuntime, deadline)))
      return unavailablePage('currentness');
    const unavailable = unavailableStates(actionReferences, 'dependency');
    const actions = combineActionStates(rows, unavailable);
    return pageWithActions(facts, rows, actions);
  }
  if (!(await currentFacts(dependencies, accountActor, prepared, firstRuntime, deadline)))
    return unavailablePage('currentness');

  let finalRuntime: ViewerPersonalActionRuntime;
  let finalRuntimeSnapshot: ActionRuntimeSnapshot;
  let final: Map<string, InternalActionState>;
  try {
    finalRuntime = dependencies.viewerActionRuntime();
    finalRuntimeSnapshot = snapshotActionRuntime(finalRuntime, resourceTypes);
    final = await readActionProjection(
      dependencies,
      finalRuntime,
      accountActor,
      actionReferences,
      rows,
      deadline,
      questionId,
      facts.question,
    );
  } catch {
    if (!(await currentFacts(dependencies, accountActor, prepared, firstRuntime, deadline)))
      return unavailablePage('currentness');
    const unavailable = unavailableStates(actionReferences, 'dependency');
    return pageWithActions(facts, rows, combineActionStates(rows, unavailable));
  }
  if (!(await currentFacts(dependencies, accountActor, prepared, finalRuntime, deadline)))
    return unavailablePage('currentness');

  let afterFinalization: ViewerPersonalActionRuntime;
  try {
    afterFinalization = dependencies.viewerActionRuntime();
  } catch {
    return pageWithActions(facts, rows, unavailableStates(actionReferences, 'dependency'));
  }
  const afterFinalizationSnapshot = snapshotActionRuntime(afterFinalization, resourceTypes);
  const actions =
    sameActionRuntime(firstRuntimeSnapshot, finalRuntimeSnapshot) &&
    sameActionRuntime(finalRuntimeSnapshot, afterFinalizationSnapshot)
      ? matchingActionStates(first, final, actionReferences)
      : unavailableStates(actionReferences, 'currentness');
  return pageWithActions(facts, rows, actions);
}

function pageWithActions(
  facts: Extract<ViewerFactsPage, { state: 'current' }>,
  inputs: readonly ViewerPersonalActionInput[],
  actions: ReadonlyMap<string, InternalActionState>,
): ViewerPersonalActionsPage {
  const rows = facts.rows.map((fact, index) => ({
    ...fact,
    actions: actions.get(refKey({ type: inputs[index]!.resourceType, id: fact.subjectId })) ?? {
      state: 'unavailable' as const,
      reason: 'dependency' as const,
    },
  }));
  const result: ViewerPersonalActionsPage = { state: 'current', question: facts.question, rows };
  return new TextEncoder().encode(JSON.stringify(result)).byteLength <= MAX_VIEWER_FACTS_RESPONSE_BYTES
    ? result
    : unavailablePage('response_limit');
}
