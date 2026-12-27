import { realmParticipationAnchor } from '../community/participation.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { accessCheck } from './access-port.ts';
import {
  classificationGate,
  classificationLabels,
  classificationPolicy,
  classificationRealm,
  disclosedFields,
  prepareClassificationRealm,
  prepareClassificationRead,
  requireOpenDiscussionDirectory,
  type ClassificationDependencies,
} from './classification-evidence.ts';
import {
  ancestors,
  classificationSeeds,
  currentChoices,
  matchesClassification,
  subjectTargets,
  type ClassificationField,
} from './discussion-classification.ts';
import type {
  DiscussionQuery,
  DiscussionResponse,
  PublicDiscussionQuery,
  PublicDiscussionResponse,
  PublicDiscussionLabels,
} from './classification-schemas.ts';
import type { ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  observeBoardRecords,
  readPublishedThreadOpeningMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import page from './classification-page.sql';
import source from './classification-source.sql';
import readiness from './classification-ready.sql';
import { BOARD_THREAD_EFFECT } from './board-projection.ts';

const PAGE_SIZE = 12;
const START_ID = '00000000-0000-0000-0000-000000000000';
const TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;
type Candidate = { thread_id: string; cursor_time: string | null };
type Source = NonNullable<Awaited<ReturnType<typeof source.run>>>;

function invalid(): never {
  throw new ProblemError('invalid_request');
}

function selection(
  fields: ClassificationField[],
  query: DiscussionQuery,
  eligible: ReadonlySet<string>,
  directory: boolean,
) {
  const filters = query.filters?.split(',').sort() ?? [];
  const descendants = query.descendants === 'yes';
  const emptyField = fields.find((field) => field.id === query.emptyFieldId);
  if (query.emptyFieldId && !emptyField) {
    if (directory) throw new ContentNotFoundError();
    invalid();
  }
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
  const sets = filters.map((key) => classificationSeeds(fields, key, descendants).filter((id) => available.has(id)));
  const seeds =
    query.match === 'any'
      ? [...new Set(sets.flat())]
      : (sets.sort((left, right) => left.length - right.length)[0] ?? []);
  return {
    filters,
    descendants,
    seeds,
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
  return { opening, assignment };
}

/** The audience is fixed by the mounted route. Only the private reader can request management evidence. */
async function readClassificationWindow(
  deps: ClassificationDependencies,
  realmId: string,
  context: ReadContext,
  query: DiscussionQuery,
  mode: 'private' | 'form' | 'public',
  expectedOpeningRevisionId?: string,
) {
  const { actor, deadline } = context;
  const directory = mode === 'public';
  const form = mode === 'form';
  if (directory) await requireOpenDiscussionDirectory(deps, deadline);
  else if (actor.kind !== 'account') throw new ProblemError('platform_closed');
  const realm = classificationRealm(realmId);
  const fieldsOnly = query.fieldsOnly === 'yes';
  if ((fieldsOnly || query.threadId) && Object.values(query).filter((value) => value !== undefined).length > 1)
    invalid();
  if (form && !fieldsOnly) invalid();
  if (directory && (fieldsOnly || !!query.threadId !== !!expectedOpeningRevisionId)) invalid();
  if (query.threadId && routeOf(query.threadId) === null) invalid();
  if (query.subjectId && routeOf(query.subjectId) === null) invalid();
  const observe = async () => {
    const verify = directory
      ? await prepareClassificationRead(deps, realm, context)
      : await prepareClassificationRealm(deps, realm, context);
    const participate = directory
      ? undefined
      : await accessCheck(deps.access, actor, 'realm:participate', realmParticipationAnchor(realm).resource, {
          pool: deps.pool,
          deadline,
        });
    const create = form
      ? await accessCheck(deps.access, actor, 'thread:create', realm, { pool: deps.pool, deadline })
      : undefined;
    return snapshot(deps, realmId, context, async (client) => {
      const authority = await verify(client);
      const canManage = 'canManage' in authority ? authority.canManage : undefined;
      const canParticipate = await participate?.(client);
      if (form && (!canParticipate || !(await create?.(client)))) throw new ProblemError('forbidden');
      const policy = await classificationPolicy(client, realm);
      const ready =
        fieldsOnly ||
        !!query.threadId ||
        (await readiness.run(client, { consumer: BOARD_THREAD_EFFECT }))?.ready === true;
      return { ...policy, canManage, canParticipate, ready };
    });
  };
  const initial = await observe();
  const { boardId, fields, revision } = initial.value;
  const board = directory ? await observeBoardRecords(deps, [boardId], context) : undefined;
  if (board) {
    const policy = board.records[0]?.value;
    if (
      !policy ||
      policy.realmId !== realmId ||
      policy.purpose !== 'discussion' ||
      policy.visibility !== 'published' ||
      policy.availability !== 'available'
    )
      throw new ContentNotFoundError();
  }
  const ids = [...new Set([...subjectTargets(fields), ...(query.subjectId ? [query.subjectId] : [])])];
  const labels = await classificationLabels(deps, context, ids, directory ? 'public' : 'private');
  const filter = selection(fields, query, labels.eligible, directory);
  const hasFields = directory ? filter.available.size > 0 : fields.length > 0;
  const supportsAnswerStatus = !fieldsOnly && !query.threadId && hasFields && deps.acceptedAnswerPlaceId === realmId;
  if (query.answerStatus && !supportsAnswerStatus) invalid();
  const ascending = query.sort === 'oldest';
  const binding: ListCursorBinding = {
    route: directory ? 'realm.public_discussion_classifications' : 'realm.discussion_classifications',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: {
      realmId,
      boardId,
      revision,
      filters: filter.filters.join(','),
      descendants: filter.descendants,
      match: query.match ?? 'all',
      emptyFieldId: query.emptyFieldId ?? null,
      subjectId: query.subjectId ?? null,
      questionsOnly: query.questionsOnly ?? null,
      answerStatus: query.answerStatus ?? null,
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
  else if (!fieldsOnly && hasFields) {
    const candidates = await snapshot(deps, realmId, context, (client) =>
      page.run(client, {
        route: realm.route,
        board_id: boardId,
        choices: filter.seeds,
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
  for (const { thread_id: id } of rows.slice(0, PAGE_SIZE)) {
    const observed = await currentOpening(deps, context, realmId, boardId, id);
    if (!observed) continue;
    const { opening, assignment } = observed;
    if (expectedOpeningRevisionId && expectedOpeningRevisionId !== opening.revisionId) throw new ContentNotFoundError();
    const current = currentChoices(
      fields,
      assignment.classification_choices.filter((id): id is string => id !== null),
      assignment.classification_opening,
      opening.revisionId,
      opening.subjectIds,
    );
    const choices = current.filter((key) => filter.available.has(key));
    if (!filter.matches(choices, opening)) continue;
    const item = { id, boardId, title: opening.title, choices };
    if (query.threadId && !directory && actor.kind === 'account') {
      const canClassify =
        current.length === choices.length &&
        (initial.value.canManage === true ||
          (assignment.author_account_id === actor.accountId && initial.value.canParticipate === true));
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
  if (query.threadId && !thread && !discussions.length) throw new ContentNotFoundError();
  await labels.verify();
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
    end.value.canManage !== initial.value.canManage ||
    end.value.canParticipate !== initial.value.canParticipate
  )
    throw new ProblemError('dependency_unavailable');
  if (board && !(await board.current())) throw new ProblemError('dependency_unavailable');
  if (directory) await requireOpenDiscussionDirectory(deps, deadline);
  else if (!form) await classificationGate(deps, actor, deadline, 'realm:read');
  const coverage: DiscussionResponse['coverage'] = initial.value.ready && end.value.ready ? 'current' : 'incomplete';
  return {
    fields,
    revision,
    canManage: end.value.canManage,
    coverage,
    subjects: labels.subjects,
    eligible: labels.eligible,
    available: filter.available,
    discussions,
    thread,
    nextCursor,
    supportsAnswerStatus,
  };
}

export async function readDiscussionClassifications(
  deps: ClassificationDependencies,
  realmId: string,
  context: ReadContext,
  query: DiscussionQuery,
  form = false,
): Promise<DiscussionResponse> {
  const { canManage, revision, coverage, fields, eligible, subjects, discussions, thread, nextCursor } =
    await readClassificationWindow(deps, realmId, context, query, form ? 'form' : 'private');
  if (canManage === undefined) throw new ProblemError('dependency_unavailable');
  return {
    realmId,
    canManage,
    policyRevision: revision,
    coverage,
    fields: disclosedFields(fields, eligible),
    subjects,
    discussions,
    thread,
    nextCursor,
  };
}

/** Construct the reading surface only from eligible paths. Repair slots and write rules remain private. */
export async function readPublicDiscussionClassifications(
  deps: ClassificationDependencies,
  realmId: string,
  context: ReadContext,
  query: PublicDiscussionQuery,
): Promise<PublicDiscussionResponse> {
  const { fields, coverage, subjects, available, discussions, nextCursor, supportsAnswerStatus } =
    await readClassificationWindow(deps, realmId, context, query, 'public');
  const retained = new Set(subjectTargets(fields, available));
  if (query.subjectId) retained.add(query.subjectId);
  return {
    realmId,
    coverage,
    supportsAnswerStatus,
    fields: fields.flatMap((field) => {
      const options = field.options
        .filter((option) => available.has(option.id))
        .map(({ id, parentId, label, subjectId }) => ({
          id,
          ...(parentId ? { parentId } : {}),
          ...(subjectId ? { subjectId } : { label: label! }),
        }));
      return options.length
        ? [
            {
              id: field.id,
              name: field.name,
              source: field.source,
              canFilterEmpty: options.length === field.options.length,
              options,
            },
          ]
        : [];
    }),
    subjects: subjects.filter((subject) => retained.has(subject.id)),
    discussions: discussions.map(({ id, title, choices }) => ({ id, title, choices })),
    nextCursor,
  };
}

export async function readPublicDiscussionLabels(
  deps: ClassificationDependencies,
  realmId: string,
  context: ReadContext,
  threadId: string,
  openingRevisionId: string,
): Promise<PublicDiscussionLabels> {
  const { fields, subjects, discussions } = await readClassificationWindow(
    deps,
    realmId,
    context,
    { threadId },
    'public',
    openingRevisionId,
  );
  const selected = new Set(discussions[0]!.choices);
  const labels: PublicDiscussionLabels['labels'] = [];
  for (const field of fields) {
    for (const option of field.options) {
      if (!selected.has(option.id)) continue;
      const name = option.subjectId ? subjects.find((item) => item.id === option.subjectId)?.name : option.label;
      if (!name) throw new ProblemError('dependency_unavailable');
      labels.push({ choiceId: option.id, fieldName: field.name, source: field.source, name });
    }
  }
  return { realmId, threadId, openingRevisionId, labels };
}
