import { realmParticipationAnchor } from '../community/participation.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { accessCheck } from './access-port.ts';
import { readManagedAnswerStatus } from './board-question-status.ts';
import {
  classificationGate,
  classificationLabels,
  classificationPolicy,
  classificationRealm,
  disclosedFields,
  prepareClassificationRealm,
  type ClassificationDependencies,
} from './classification-evidence.ts';
import {
  ancestors,
  classificationGroups,
  currentChoices,
  matchesClassification,
  subjectTargets,
  type ClassificationField,
} from './discussion-classification.ts';
import type { DiscussionQuery, DiscussionResponse } from './classification-schemas.ts';
import type { ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  readPublishedThreadOpeningMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { createRealmSubjectCandidates } from './realm-subject-candidates.ts';
import { observeRealmSubjectPopulation } from './realm-subject-lifecycle.ts';
import page from './classification-page.sql';
import source from './classification-source.sql';
import readiness from './classification-ready.sql';

const PAGE_SIZE = 12;
const START_ID = '00000000-0000-0000-0000-000000000000';
const TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;
type Candidate = { thread_id: string; cursor_time: string | null };
type Source = NonNullable<Awaited<ReturnType<typeof source.run>>>;

function invalid(): never {
  throw new ProblemError('invalid_request');
}

function selection(fields: ClassificationField[], query: DiscussionQuery, eligible: ReadonlySet<string>) {
  const filters = query.filters?.split(',').sort() ?? [];
  const descendants = query.descendants === 'yes';
  const emptyField = fields.find((field) => field.id === query.emptyFieldId);
  if (query.emptyFieldId && !emptyField) invalid();
  const available = new Set(
    fields.flatMap((field) =>
      field.options
        .filter((option) =>
          ancestors(field, option).every((value) => !value.subjectId || eligible.has(value.subjectId)),
        )
        .map((value) => value.id),
    ),
  );
  if (filters.length > 32 || new Set(filters).size !== filters.length || filters.some((id) => !available.has(id)))
    invalid();
  if (query.subjectId && !eligible.has(query.subjectId)) throw new ContentNotFoundError();
  if (emptyField?.options.some((option) => !available.has(option.id))) throw new ContentNotFoundError();
  const groups = classificationGroups(fields, filters, available, { descendants, any: query.match === 'any' });
  return {
    filters,
    descendants,
    groups,
    available,
    matches(choices: string[], opening: NativePostMetadata) {
      if (query.subjectId && !opening.subjectIds.includes(query.subjectId)) return false;
      if (emptyField && emptyField.options.some((option) => choices.includes(option.id))) return false;
      if (!filters.length) return true;
      return query.match === 'any'
        ? filters.some((id) => matchesClassification(fields, choices, [id], descendants))
        : matchesClassification(fields, choices, filters, descendants);
    },
  };
}

/** One live source per result. The board index supplies a key, never the decision, approval or title. */
export async function currentOpening(
  deps: ClassificationDependencies,
  context: ReadContext,
  realmId: string,
  boardId: string,
  threadId: string,
) {
  const route = routeOf(threadId);
  if (route === null) return null;
  let retain: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
  const { value: first } = await readPublishedThreadOpeningMetadata(
    deps,
    threadId,
    { ...context, authorRealmId: realmId },
    (current) => {
      retain = current;
    },
  );
  if (!first || first.kind !== 'discussion' || first.documentKind !== 'opening' || !retain) return null;
  let row: Source | null = null;
  const current = await retain(async (client) => {
    row = (await source.run(client, { route, thread_id: threadId })) ?? null;
  });
  const opening = current.value;
  // SQL evidence was gathered inside the retained disclosure, which can also fail closed.
  const assignment = row as Source | null;
  if (
    !opening ||
    !assignment ||
    assignment.publication_place_id !== realmId ||
    assignment.board_id !== boardId ||
    assignment.first_post_id !== opening.id ||
    assignment.head_revision_id !== opening.revisionId ||
    opening.revisionId !== first.revisionId
  )
    return null;
  return { opening, assignment, anchor: current.anchor };
}

/** The Subject index is an optional ordered source. An incomplete population cannot exclude a Thread. */
async function linkedPopulation(deps: ClassificationDependencies, realmId: string, epoch: number, deadline: number) {
  try {
    const coverage = await createRealmSubjectCandidates(deps.pool).observe(realmId, deadline);
    if (!coverage || coverage.ownerEpoch !== epoch || coverage.unresolved !== '0') return null;
    const population = await observeRealmSubjectPopulation(deps.pool, realmId, coverage, deadline);
    return population.complete ? population.revision : null;
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'dependency_unavailable') return null;
    throw error;
  }
}

export async function readDiscussionClassifications(
  deps: ClassificationDependencies,
  realmId: string,
  context: ReadContext,
  query: DiscussionQuery,
  form = false,
): Promise<DiscussionResponse> {
  const { actor, deadline } = context;
  if (actor.kind !== 'account') throw new ProblemError('platform_closed');
  const realm = classificationRealm(realmId);
  const fieldsOnly = query.fieldsOnly === 'yes';
  if ((fieldsOnly || query.threadId) && Object.values(query).filter((value) => value !== undefined).length > 1)
    invalid();
  if (form && !fieldsOnly) invalid();
  if (query.threadId && routeOf(query.threadId) === null) invalid();
  if (query.subjectId && routeOf(query.subjectId) === null) invalid();
  const observe = async () => {
    const verify = await prepareClassificationRealm(deps, realm, context);
    const participate = await accessCheck(
      deps.access,
      actor,
      'realm:participate',
      realmParticipationAnchor(realm).resource,
      { pool: deps.pool, deadline },
    );
    const create = form
      ? await accessCheck(deps.access, actor, 'thread:create', realm, { pool: deps.pool, deadline })
      : undefined;
    return snapshot(deps, realmId, context, async (client) => {
      const { canManage } = await verify(client);
      const canParticipate = await participate(client);
      if (form && (!canParticipate || !(await create?.(client)))) throw new ProblemError('forbidden');
      const policy = await classificationPolicy(client, realm);
      const projection =
        fieldsOnly || query.threadId
          ? { ready: true, generation: null }
          : await readiness.run(client, { route: realm.route, board_id: policy.boardId });
      return {
        ...policy,
        canManage,
        canParticipate,
        ready: projection?.ready === true,
        generation: projection?.generation ?? null,
      };
    });
  };
  const initial = await observe();
  const { boardId, fields, revision } = initial.value;
  const supportsAnswerStatus =
    !fieldsOnly && !query.threadId && fields.length > 0 && deps.acceptedAnswerPlaceId === realmId;
  if (query.answerStatus && !supportsAnswerStatus) invalid();
  const ids = [...new Set([...subjectTargets(fields), ...(query.subjectId ? [query.subjectId] : [])])];
  const labels = await classificationLabels(deps, context, ids);
  const filter = selection(fields, query, labels.eligible);
  const linkedRevision =
    query.subjectId && fields.length && initial.value.ready
      ? await linkedPopulation(deps, realmId, initial.anchor.epoch, deadline)
      : null;
  const ascending = query.sort === 'oldest';
  const binding: ListCursorBinding = {
    route: 'realm.discussion_classifications',
    viewer: actor.accountId,
    query: {
      realmId,
      boardId,
      revision,
      generation: initial.value.generation,
      filters: filter.filters.join(','),
      descendants: filter.descendants,
      match: query.match ?? 'all',
      emptyFieldId: query.emptyFieldId ?? null,
      subjectId: query.subjectId ?? null,
      questionsOnly: query.questionsOnly ?? null,
      answerStatus: query.answerStatus ?? null,
      linkedRevision,
      ascending,
    },
  };
  const now = new Date(deps.cursorNow());
  let after = { created_at: ascending ? '-infinity' : 'infinity', thread_id: START_ID };
  if (query.cursor) {
    const position = await decodeListCursor(deps.tokens, binding, query.cursor, now);
    if (
      !position.ok ||
      position.epoch !== initial.anchor.epoch ||
      position.after.length !== 2 ||
      typeof position.after[0] !== 'string' ||
      !TIMESTAMP.test(position.after[0]) ||
      typeof position.after[1] !== 'string' ||
      routeOf(position.after[1]) === null
    )
      throw new ProblemError('invalid_cursor');
    after = { created_at: position.after[0], thread_id: position.after[1] };
  }
  let rows: Candidate[] = [];
  if (query.threadId) rows.push({ thread_id: query.threadId, cursor_time: null });
  else if (!fieldsOnly && fields.length) {
    // During board repair keep the prior partial-read path. In particular, an
    // unpopulated second group cannot displace a source with verifiable rows.
    const groups = initial.value.ready
      ? filter.groups
      : filter.groups.toSorted((a, b) => a.length - b.length).slice(0, 1);
    const candidates = await snapshot(deps, realmId, context, (client) =>
      page.run(client, {
        route: realm.route,
        board_id: boardId,
        realm_id: realmId,
        subject_id: linkedRevision ? query.subjectId! : null,
        choices: groups.flat(),
        groups: groups.flatMap((group, index) => group.map(() => index + 1)),
        ascending,
        ...after,
        limit: PAGE_SIZE + 1,
      }),
    );
    if (candidates.anchor.epoch !== initial.anchor.epoch) throw new ProblemError('dependency_unavailable');
    rows = candidates.value;
  }
  const discussions: DiscussionResponse['discussions'] = [];
  let thread: DiscussionResponse['thread'] = null;
  for (const { thread_id: id, cursor_time } of rows.slice(0, PAGE_SIZE)) {
    const observed = await currentOpening(deps, context, realmId, boardId, id);
    if (!observed) continue;
    const { opening, assignment } = observed;
    if (query.questionsOnly && !assignment.question) continue;
    if (cursor_time && cursor_time !== assignment.created_at) throw new ProblemError('dependency_unavailable');
    const current = currentChoices(
      fields,
      assignment.classification_choices.filter((id): id is string => id !== null),
      assignment.classification_opening,
      opening.revisionId,
      opening.subjectIds,
    );
    const choices = current.filter((key) => filter.available.has(key));
    if (!filter.matches(choices, opening)) continue;
    if (query.answerStatus && (await readManagedAnswerStatus(deps, boardId, observed, context)) !== query.answerStatus)
      continue;
    const item = { id, boardId, title: opening.title, choices };
    if (query.threadId) {
      const canClassify =
        current.length === choices.length &&
        (initial.value.canManage || (assignment.author_account_id === actor.accountId && initial.value.canParticipate));
      const approvable = fields.flatMap((field) =>
        field.source === 'approval'
          ? field.options.flatMap((value) =>
              value.subjectId && opening.subjectIds.includes(value.subjectId) && filter.available.has(value.id)
                ? [value.id]
                : [],
            )
          : [],
      );
      thread = {
        ...item,
        canClassify,
        approvable,
        revision: assignment.classification_revision,
        openingRevisionId: opening.revisionId,
      };
    } else discussions.push(item);
  }
  if (query.threadId && !thread) throw new ContentNotFoundError();
  await labels.verify();
  if (linkedRevision && (await linkedPopulation(deps, realmId, initial.anchor.epoch, deadline)) !== linkedRevision)
    throw new ProblemError('dependency_unavailable');
  const last = rows[PAGE_SIZE - 1];
  // Advance the raw frontier even when all twelve candidates are obsolete or no longer match.
  const nextCursor =
    rows.length > PAGE_SIZE && last?.cursor_time
      ? await encodeListCursor(
          deps.tokens,
          binding,
          {
            epoch: initial.anchor.epoch,
            after: [last.cursor_time, last.thread_id],
          },
          now,
        )
      : null;
  const end = await observe();
  if (
    end.anchor.epoch !== initial.anchor.epoch ||
    end.value.boardId !== boardId ||
    end.value.revision !== revision ||
    end.value.generation !== initial.value.generation ||
    end.value.ready !== initial.value.ready ||
    end.value.canManage !== initial.value.canManage ||
    end.value.canParticipate !== initial.value.canParticipate
  )
    throw new ProblemError('dependency_unavailable');
  if (!form) await classificationGate(deps, actor, deadline, 'realm:read');
  return {
    realmId,
    canManage: end.value.canManage,
    supportsAnswerStatus,
    policyRevision: revision,
    coverage: initial.value.ready && end.value.ready ? 'current' : 'incomplete',
    fields: disclosedFields(fields, labels.eligible),
    subjects: labels.subjects,
    discussions,
    thread,
    nextCursor,
  };
}
