import { createHash } from 'node:crypto';
import { discussionCursorReader } from './discussion-cursor.ts';
import { realmParticipationAnchor } from '../community/participation.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { accessCheck } from './access-port.ts';
import { discussionActivity, visibleReplies, type ReplyResume } from './discussion-activity.ts';
import { orderedDiscussions } from './discussion-order.ts';
import { readManagedAnswerStatus } from './board-question-status.ts';
import { discoveryText, discussionTitleLabel } from './document.ts';
import {
  CLASSIFY_THREAD_ACTION,
  READ_CLASSIFICATIONS_ACTION,
  classificationGate,
  classificationLabels,
  classificationPolicy,
  classificationRealm,
  disclosedFields,
  prepareClassificationRealm,
  prepareClassificationRead,
  requireClassificationReadScope,
  requireOpenDiscussionDirectory,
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
import type {
  DiscussionQuery,
  DiscussionResponse,
  PublicDiscussionQuery,
  PublicDiscussionResponse,
  PublicDiscussionLabels,
} from './classification-schemas.ts';
import { searchSourceInput, type SearchSourceInput } from './selection-search-start.ts';
import type { ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  observeBoardRecords,
  readPublishedThreadOpeningMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { realmSubjectHome } from './realm-subject-candidates.ts';
import { observeRealmSubjectPopulation } from './realm-subject-lifecycle.ts';
import linked from './classification-linked.sql';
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

export function openingTerm(value?: string) {
  if (value === undefined) return '';
  if (value.length > 256 || !value.isWellFormed() || /\p{Cc}/u.test(value)) invalid();
  return discoveryText(value) || invalid();
}

export function selection(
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
  const groups = classificationGroups(fields, filters, available, { descendants, any: query.match === 'any' });
  return {
    filters,
    descendants,
    groups,
    available,
    matches(choices: string[], opening: Pick<NativePostMetadata, 'subjectIds'>) {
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
  term = '',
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
    const headline = term && first.fullTitle ? discoveryText(first.fullTitle) : '';
    row = (await source.run(client, { route, thread_id: threadId, term, headline })) ?? null;
  });
  const opening = current.value;
  // SQL evidence was gathered inside the retained disclosure, which can also fail closed.
  const assignment = row as Source | null;
  if (
    !opening ||
    !assignment ||
    !assignment.published_at ||
    assignment.publication_place_id !== realmId ||
    assignment.board_id !== boardId ||
    assignment.first_post_id !== opening.id ||
    assignment.head_revision_id !== opening.revisionId ||
    opening.revisionId !== first.revisionId ||
    (term && (opening.fullTitle !== first.fullTitle || !assignment.text_matches))
  )
    return null;
  return { opening, assignment, publishedAt: assignment.published_at, anchor: current.anchor };
}

/** The Subject index is an optional ordered source. An incomplete population cannot exclude a Thread. */
async function linkedPopulation(
  deps: ClassificationDependencies,
  input: {
    route: number;
    realm_id: string;
    board_id: string;
    subject_id: string;
    through_time: string;
    through_id: string;
  },
  epoch: number,
  deadline: number,
  previous?: string,
) {
  const row = await realmSubjectHome(deps.pool, input.route, deadline, false, (client, home) => {
    if (home.epoch !== epoch) throw new ProblemError('dependency_unavailable');
    return nativeSourceQuery(client, linked, input);
  });
  if (!row?.bounded || !row.placement || !row.mutations) return null;
  // Native changes must invalidate a cursor even if the census has never
  // run. Settled appends do not change this token as the backlog drains.
  const native = createHash('sha256')
    .update(row.placement + '/' + row.mutations)
    .digest('hex');
  const fallback = { token: native, ordered: false };
  if (previous === native || !row.covered || !row.generation || !row.revision || row.unresolved !== '0')
    return fallback;
  const coverage = {
    generation: row.generation,
    revision: row.revision,
    unresolved: row.unresolved,
    ownerEpoch: epoch,
  };
  try {
    const population = await observeRealmSubjectPopulation(deps.pool, input.realm_id, coverage, deadline);
    // An unrelated open receipt can suspend use of the optimization. The
    // captured source range and selected generation still fence prior pages.
    if (!population.populated || (!population.complete && previous === undefined)) return fallback;
    return { token: native + '/' + population.revision, ordered: population.complete };
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'dependency_unavailable') return fallback;
    throw error;
  }
}

/** The audience is fixed by the mounted route. Only the private reader can request management evidence. */
async function readClassificationWindow(
  deps: ClassificationDependencies,
  realmId: string,
  context: ReadContext,
  request: SearchSourceInput<DiscussionQuery>,
  mode: 'private' | 'form' | 'public',
  expectedOpeningRevisionId?: string,
) {
  const { input: query, start } = searchSourceInput(request);
  const { actor, deadline } = context;
  const directory = mode === 'public';
  const form = mode === 'form';
  if (directory) await requireOpenDiscussionDirectory(deps, deadline);
  else requireClassificationReadScope(actor);
  const realm = classificationRealm(realmId);
  const fieldsOnly = query.fieldsOnly === 'yes';
  if ((fieldsOnly || query.threadId) && Object.values(query).filter((value) => value !== undefined).length > 1)
    invalid();
  if (form && !fieldsOnly) invalid();
  if (directory && !!query.threadId !== !!expectedOpeningRevisionId) invalid();
  if (query.threadId && routeOf(query.threadId) === null) invalid();
  if (query.subjectId && routeOf(query.subjectId) === null) invalid();
  const term = openingTerm(query.query);
  const observe = async () => {
    const verify = directory
      ? await prepareClassificationRead(deps, realm, context, 'public')
      : await prepareClassificationRealm(deps, realm, { ...context, checkDelegation: !!query.threadId });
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
      const listing = !fieldsOnly && !query.threadId;
      const projection = listing ? await readiness.run(client, { route: realm.route, board_id: policy.boardId }) : null;
      return {
        ...policy,
        visibility: authority.visibility,
        canManage,
        canParticipate,
        canFileForOthers: 'canFileForOthers' in authority && authority.canFileForOthers,
        ready: !listing || projection?.ready === true,
        generation: projection?.generation ?? null,
        continuation: projection?.continuation ?? null,
        highTime: projection?.high_time ?? null,
        highId: projection?.high_thread_id ?? null,
      };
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
  const active = query.sort === 'active';
  if (query.answerStatus && query.replyStatus) invalid();
  const supportsAnswerStatus = !fieldsOnly && !query.threadId && initial.value.answerMode !== 'off';
  if ((query.answerStatus || query.replyStatus === 'answered') && !supportsAnswerStatus) invalid();
  const ascending = query.sort === 'oldest';
  const binding: ListCursorBinding = {
    route: directory ? 'realm.public_discussion_classifications' : 'realm.discussion_classifications',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: {
      reader: discussionCursorReader(actor),
      realmId,
      boardId,
      revision,
      protected: initial.value.visibility === 'protected',
      ready: initial.value.ready,
      generation: initial.value.ready ? initial.value.continuation : initial.value.generation,
      filters: createHash('sha256').update(filter.filters.join(',')).digest('hex'),
      queryDigest: term ? createHash('sha256').update(term).digest('hex') : null,
      descendants: filter.descendants,
      match: query.match ?? 'all',
      emptyFieldId: query.emptyFieldId ?? null,
      subjectId: query.subjectId ?? null,
      questionsOnly: query.questionsOnly ?? null,
      answerStatus: query.answerStatus ?? null,
      answerRevision: initial.value.answerRevision,
      replyStatus: query.replyStatus ?? null,
      sort: query.sort ?? 'newest',
    },
  };
  const now = new Date(deps.cursorNow());
  let after = { published_at: ascending ? '-infinity' : 'infinity', thread_id: START_ID };
  // A complete read owns a finite publication prefix, including on its first
  // request. Incomplete reads may still disclose live rows during repair.
  let through = {
    through_time: initial.value.ready ? (initial.value.highTime ?? '-infinity') : 'infinity',
    through_id: initial.value.ready ? (initial.value.highId ?? START_ID) : START_ID,
  };
  let previousLink: string | undefined;
  let resume: ReplyResume | undefined;
  if (!active && query.cursor) {
    const position = await decodeListCursor(deps.tokens, binding, query.cursor, now);
    if (
      !position.ok ||
      position.epoch !== initial.anchor.epoch ||
      (position.after.length !== 5 && position.after.length !== 8) ||
      typeof position.after[0] !== 'string' ||
      (!TIMESTAMP.test(position.after[0]) && position.after[0] !== after.published_at) ||
      typeof position.after[1] !== 'string' ||
      (position.after[1] !== START_ID && routeOf(position.after[1]) === null) ||
      typeof position.after[2] !== 'string' ||
      typeof position.after[3] !== 'string' ||
      typeof position.after[4] !== 'string' ||
      (initial.value.ready
        ? !TIMESTAMP.test(position.after[2]) || routeOf(position.after[3]) === null
        : position.after[2] !== 'infinity' || position.after[3] !== START_ID)
    )
      throw new ProblemError('invalid_cursor');
    after = { published_at: position.after[0], thread_id: position.after[1] };
    through = { through_time: position.after[2], through_id: position.after[3] };
    previousLink = position.after[4];
    if (position.after.length === 8) {
      const [, , , , , threadId, postId, marker] = position.after;
      const [at, source, extra] = typeof marker === 'string' ? marker.split('/') : [];
      if (
        typeof threadId !== 'string' ||
        typeof postId !== 'string' ||
        !at ||
        !TIMESTAMP.test(at) ||
        !source ||
        !/^\d{1,10}\.\d{1,19}$/.test(source) ||
        extra !== undefined
      )
        throw new ProblemError('invalid_cursor');
      resume = { threadId, postId, at, source };
    }
    if (start) start.renew = () => encodeListCursor(deps.tokens, binding, position, now);
  }
  // Capture native edits on both paths, including a traversal begun without census authority.
  const link =
    query.subjectId && !active && !fieldsOnly
      ? { route: realm.route, realm_id: realmId, board_id: boardId, subject_id: query.subjectId, ...through }
      : null;
  const linkedState = link ? await linkedPopulation(deps, link, initial.anchor.epoch, deadline, previousLink) : null;
  if (previousLink !== undefined && previousLink !== (linkedState?.token ?? ''))
    throw new ProblemError('invalid_cursor');
  const bounded = !link || linkedState !== null;
  const ordered = active
    ? await orderedDiscussions(deps, context, { boardId }, binding, initial.anchor.epoch, now, PAGE_SIZE, query.cursor)
    : null;
  let rows: Candidate[] = [];
  if (query.threadId) rows.push({ thread_id: query.threadId, cursor_time: null });
  else if (ordered)
    rows = ordered.candidates.map(({ id, publishedAt }) => ({ thread_id: id, cursor_time: publishedAt }));
  else if (!fieldsOnly) {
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
        subject_id: initial.value.ready && linkedState?.ordered ? query.subjectId! : null,
        choices: groups.flat(),
        groups: groups.flatMap((group, index) => group.map(() => index + 1)),
        ascending,
        ...after,
        ...through,
        limit: PAGE_SIZE + 1,
      }),
    );
    if (candidates.anchor.epoch !== initial.anchor.epoch) throw new ProblemError('dependency_unavailable');
    rows = candidates.value;
  }
  if (resume && rows[0]?.thread_id !== resume.threadId) throw new ProblemError('invalid_cursor');
  const replies =
    ordered?.evidence ??
    (await visibleReplies(
      deps,
      context,
      query.threadId ? [] : rows.slice(0, resume ? 1 : PAGE_SIZE).map(({ thread_id }) => thread_id),
      resume,
    ));
  const windowSize = resume ? 1 : PAGE_SIZE;
  let walked = 0;
  let continuation: ReplyResume | undefined;
  let incomplete = false;
  const discussions: DiscussionResponse['discussions'] = [];
  let thread: DiscussionResponse['thread'] = null;
  for (const { thread_id: id, cursor_time } of rows.slice(0, windowSize)) {
    walked++;
    const observed = await currentOpening(deps, context, realmId, boardId, id, term);
    if (!observed) continue;
    const { opening, assignment } = observed;
    if (query.questionsOnly && !assignment.question) continue;
    if (cursor_time && cursor_time !== assignment.published_at) throw new ProblemError('dependency_unavailable');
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
    // The native selection bit never establishes that this reader can see the selected revision.
    const answer =
      supportsAnswerStatus && (query.answerStatus || assignment.has_selection)
        ? await readManagedAnswerStatus(deps, boardId, observed, context, initial.value.answerMode)
        : undefined;
    if (query.answerStatus && answer !== query.answerStatus) continue;
    const evidence = replies.get(id) ?? {};
    const activity = discussionActivity(evidence, answer === 'accepted');
    if (query.replyStatus) {
      if (activity.replyStatus === 'unknown') {
        continuation = evidence.resume;
        walked--;
        break;
      }
      if (activity.replyStatus !== query.replyStatus) continue;
    }
    if (activity.replyStatus === 'unknown') incomplete = true;
    const item = { id, boardId, title: discussionTitleLabel(opening.fullTitle), choices };
    if (query.threadId && !directory && actor.kind === 'account') {
      let filingAs: NonNullable<DiscussionResponse['thread']>['filingAs'] = null;
      if (actor.scopes.includes(CLASSIFY_THREAD_ACTION) && current.length === choices.length) {
        if (initial.value.canManage) filingAs = 'manager';
        else if (initial.value.canParticipate) {
          if (assignment.author_account_id === actor.accountId) filingAs = 'author';
          else if (initial.value.canFileForOthers) filingAs = 'delegate';
        }
      }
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
        filingAs,
        approvable,
        revision: assignment.classification_revision,
        openingRevisionId: opening.revisionId,
      };
    } else {
      discussions.push({
        ...item,
        authorId: opening.authorId,
        ...(opening.publishedByDelegate ? { publishedByDelegate: true } : {}),
        publishedAt: observed.publishedAt,
        question: assignment.question,
        activity,
        ...(answer === 'accepted'
          ? {
              hasAcceptedAnswer: true as const,
              acceptedAnswer: {
                postId: assignment.accepted_answer_post_id!,
                revisionId: assignment.accepted_answer_revision_id!,
              },
            }
          : {}),
      });
    }
  }
  if (query.threadId && !thread && !discussions.length) throw new ContentNotFoundError();
  await labels.verify();
  if (link && linkedState) {
    const final = await linkedPopulation(deps, link, initial.anchor.epoch, deadline, linkedState.token);
    if (final?.token !== linkedState.token) throw new ProblemError('dependency_unavailable');
  }
  await ordered?.confirm();
  const last = rows[walked - 1];
  // Advance the raw frontier even when all twelve candidates are obsolete or no longer match.
  const nextCursor = ordered
    ? ordered.next
    : bounded && (continuation || (rows.length > walked && last?.cursor_time))
      ? await encodeListCursor(
          deps.tokens,
          binding,
          {
            epoch: initial.anchor.epoch,
            after: [
              last?.cursor_time ?? after.published_at,
              last?.thread_id ?? after.thread_id,
              through.through_time,
              through.through_id,
              linkedState?.token ?? '',
              ...(continuation
                ? [continuation.threadId, continuation.postId, continuation.at + '/' + continuation.source]
                : []),
            ],
          },
          now,
        )
      : null;
  const end = await observe();
  // Only a strict extension of the sealed prefix can change the full
  // generation between two complete observations. Preserve microseconds.
  const extended =
    initial.value.ready &&
    end.value.ready &&
    !!initial.value.continuation &&
    !!end.value.highTime &&
    !!end.value.highId &&
    (!initial.value.highTime ||
      end.value.highTime > initial.value.highTime ||
      (end.value.highTime === initial.value.highTime && end.value.highId > (initial.value.highId ?? START_ID)));
  if (
    end.anchor.epoch !== initial.anchor.epoch ||
    end.value.boardId !== boardId ||
    end.value.visibility !== initial.value.visibility ||
    end.value.revision !== revision ||
    end.value.answerRevision !== initial.value.answerRevision ||
    end.value.continuation !== initial.value.continuation ||
    (end.value.generation !== initial.value.generation && !extended) ||
    end.value.ready !== initial.value.ready ||
    end.value.canManage !== initial.value.canManage ||
    end.value.canFileForOthers !== initial.value.canFileForOthers ||
    end.value.canParticipate !== initial.value.canParticipate
  )
    throw new ProblemError('dependency_unavailable');
  if (board && !(await board.current())) throw new ProblemError('dependency_unavailable');
  if (directory) await requireOpenDiscussionDirectory(deps, deadline);
  else if (!form) await classificationGate(deps, actor, deadline, READ_CLASSIFICATIONS_ACTION);
  const coverage: DiscussionResponse['coverage'] =
    initial.value.ready && end.value.ready && bounded && !incomplete ? 'current' : 'incomplete';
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
  query: SearchSourceInput<DiscussionQuery>,
  form = false,
): Promise<DiscussionResponse> {
  const {
    canManage,
    revision,
    coverage,
    fields,
    eligible,
    available,
    subjects,
    discussions,
    thread,
    nextCursor,
    supportsAnswerStatus,
  } = await readClassificationWindow(deps, realmId, context, query, form ? 'form' : 'private');
  if (canManage === undefined) throw new ProblemError('dependency_unavailable');
  return {
    realmId,
    canManage,
    supportsAnswerStatus,
    policyRevision: revision,
    coverage,
    fields: disclosedFields(fields, eligible, available, canManage && !form && query.fieldsOnly === 'yes'),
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
  query: SearchSourceInput<PublicDiscussionQuery>,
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
        .map(({ id, parentId, label, subjectId, description }) => ({
          id,
          ...(parentId ? { parentId } : {}),
          ...(description ? { description } : {}),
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
    discussions: discussions.map(
      ({
        id,
        title,
        choices,
        authorId,
        publishedByDelegate,
        publishedAt,
        question,
        activity,
        acceptedAnswer,
        hasAcceptedAnswer,
      }) => ({
        id,
        title,
        choices,
        authorId,
        ...(publishedByDelegate ? { publishedByDelegate } : {}),
        publishedAt,
        question,
        activity,
        ...(hasAcceptedAnswer && acceptedAnswer ? { hasAcceptedAnswer, acceptedAnswer } : {}),
      }),
    ),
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
