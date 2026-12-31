import { Value } from 'typebox/value';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { classificationWatchAdmission } from './access-port.ts';
import { recipientEligibleSubjects } from './board-watch-choice.ts';
import { ContentNotFoundError as CommandNotFoundError } from './command-errors.ts';
import {
  ancestors,
  currentChoices,
  DiscussionChoices,
  selectedSubjects,
  type ClassificationField,
} from './discussion-classification.ts';
import { classificationLabels, classificationPolicy, classificationRealm } from './classification-evidence.ts';
import { openingTerm, selection } from './classification-reader.ts';
import type { ContentCommandDependencies } from './commands.ts';
import type { ReplyResume } from './discussion-activity.ts';
import { readViewActivity } from './discussion-view-activity.ts';
import { viewSignals, selectionSubjects, type ViewSignal } from './discussion-view-selection.ts';
import { storedSelection } from './discussion-view-store.ts';
import { finalizeDiscussionViewNotice, NOTICE_RETENTION_MS, withWritableNoticeRoute } from './notices.ts';
import { ContentNotFoundError, postReadableByAccount, snapshot } from './reads.ts';
import start from './discussion-view-start.sql';
import progress from './discussion-view-progress.sql';
import recipients from './discussion-view-recipients.sql';
import candidates from './discussion-view-candidates.sql';
import active from './discussion-view-active.sql';
import advance from './discussion-view-advance.sql';

export const VIEW_ENROLLMENT_BUDGET = 8;
type Input = {
  route: number;
  source: { threadId: string; itemId: string; actorId: string };
  time: string;
  eventId: string;
  epoch: number;
  position: string;
};
export type ViewOpening = {
  signal: ViewSignal;
  viewStep: bigint | null;
  id: string;
  authorId: string;
  published_at: string;
  source: string | null;
  reply?: { postId: string; revisionId: string };
  added: string[];
  earlierApprovals: string[];
  approvalLineage: ReadonlyMap<string, string>;
  approvedRevision: string | null;
  headSubjectIds: string[];
  answerPostId: string | null;
  answerRevisionId: string | null;
  selectionId: string | null;
  classificationRevision: number;
  board_id: string;
  realm_id: string;
  question: boolean;
  revisionId: string;
  headline: string;
  matchedTerms: ReadonlySet<string>;
  lineage: ReadonlyMap<string, string>;
  assigned: string[];
  choices: string[];
  subjectIds: string[];
};
type ReadOpening<T = ViewOpening> = (terms?: string[], headline?: string) => Promise<T | null>;
type Enrollment = { viewId: string; revision: number };

export function publicationLineage(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ProblemError('dependency_unavailable');
  const lineage = new Map<string, string>();
  for (const [child, parent] of Object.entries(value)) {
    if (
      lineage.size >= 64 ||
      !Value.Check(DiscussionChoices.items, child) ||
      !Value.Check(DiscussionChoices.items, parent)
    )
      throw new ProblemError('dependency_unavailable');
    lineage.set(child, parent);
  }
  return lineage;
}

/** Walk only still-visible original choices and edges present both then and now.
 * A later reparenting cannot make an earlier publication qualify for a new section. */
function visibleChoices(
  fields: ClassificationField[],
  opening: ViewOpening,
  available: ReadonlySet<string>,
  descendants: boolean,
  approvalIds?: readonly string[],
) {
  const approvals =
    opening.signal === 'opening'
      ? []
      : currentChoices(
          fields.filter((field) => field.source === 'approval'),
          opening.assigned,
          opening.approvedRevision,
          opening.revisionId,
          opening.subjectIds,
        );
  const visible = new Set<string>();
  for (const field of fields) {
    for (const option of field.options) {
      const approval = field.source === 'approval';
      const lineage = approval ? opening.approvalLineage : opening.lineage;
      if (!available.has(option.id) || !lineage.has(option.id)) continue;
      if (
        approval
          ? !approvals.includes(option.id) || (approvalIds && !approvalIds.includes(option.id))
          : !opening.choices.includes(option.id)
      )
        continue;
      visible.add(option.id);
      if (!descendants) continue;
      let child = option;
      for (const parent of ancestors(field, option).slice(1)) {
        if (lineage.get(child.id) !== parent.id) break;
        visible.add(parent.id);
        child = parent;
      }
    }
  }
  return [...visible];
}

/** Recheck the actual account, never an invented session. No Access work runs in the delivery transaction. */
async function qualifying(
  deps: ContentCommandDependencies,
  input: Input,
  opening: ViewOpening,
  readOpening: ReadOpening,
  recipientId: string,
  rows: Awaited<ReturnType<typeof candidates.run>>,
  step: bigint,
  deadline: number,
  resume?: ReplyResume,
): Promise<Enrollment[] | ReplyResume | 'superseded'> {
  const { actorId, threadId } = input.source;
  const admitted = () => classificationWatchAdmission(recipientId, deps.pool, deps.clock(), deadline);
  if (recipientId === actorId || recipientId === opening.authorId || !(await admitted())) return [];
  const realm = classificationRealm(opening.realm_id);
  const observe = () => snapshot(deps, realm.id, { deadline }, (client) => classificationPolicy(client, realm));
  try {
    const first = await observe();
    const { boardId, fields, revision, answerMode, answerRevision } = first.value;
    if (boardId !== opening.board_id) return [];
    const possible = rows.flatMap((row) => {
      const query = storedSelection(row.selection);
      if (
        !viewSignals(fields, query, answerMode).includes(opening.signal) ||
        (query.questionsOnly && !opening.question)
      )
        return [];
      if (query.subjectId && !opening.subjectIds.includes(query.subjectId)) return [];
      return [{ viewId: row.view_id, revision: row.revision, query, ids: selectionSubjects(fields, query) }];
    });
    if (!possible.length) return [];
    // A parent can qualify through a child only when that child is visible. Check direct paths as well as the requested paths.
    const branches = possible.some(({ query }) => query.descendants) ? selectedSubjects(fields, opening.assigned) : [];
    const ids = [...new Set([...branches, ...possible.flatMap((match) => match.ids)])];
    const labels = await classificationLabels(deps, { actor: { kind: 'anonymous' }, deadline }, ids);
    const eligible = await recipientEligibleSubjects(deps, recipientId, labels.eligible, deadline);
    const allowed = possible.flatMap(({ viewId, revision, ids, query }) => {
      if (!ids.every((id) => eligible.has(id))) return [];
      // Expand surviving paths once. The common list matcher still owns AND, ANY and Subject semantics.
      const { descendants, ...direct } = query;
      const filter = selection(fields, direct, eligible, false);
      const empty = fields.find((field) => field.id === query.emptyFieldId);
      const accepts = (current: ViewOpening) => {
        if (query.questionsOnly && !current.question) return false;
        if (
          empty &&
          ([...current.lineage.values()].includes(empty.id) ||
            currentChoices(
              [empty],
              current.assigned,
              current.approvedRevision,
              current.revisionId,
              current.headSubjectIds,
            ).length > 0)
        )
          return false;
        const matches = (approvalIds?: readonly string[]) =>
          filter.matches(visibleChoices(fields, current, filter.available, !!descendants, approvalIds), current);
        if (!matches()) return false;
        if (current.signal !== 'approval') return true;
        // A delayed event can only use surviving approvals through its own revision.
        // ANY first qualifies on the first alternative, ALL on the last required approval.
        return !matches(current.earlierApprovals) && matches([...current.earlierApprovals, ...current.added]);
      };
      return accepts(opening) ? [{ viewId, revision, query, accepts, term: openingTerm(query.query) }] : [];
    });
    if (!allowed.length || !(await postReadableByAccount(deps, recipientId, threadId, opening.id, { deadline })))
      return [];
    const activity = allowed.some(({ query }) => query.replyStatus || query.answerStatus)
      ? await readViewActivity(
          deps,
          recipientId,
          threadId,
          {
            question: opening.question,
            answerMode,
            answerPostId: opening.answerPostId,
            answerRevisionId: opening.answerRevisionId,
            needReplies: allowed.some(
              ({ query }) => query.replyStatus === 'no-replies' || query.replyStatus === 'unaccepted',
            ),
            ...(opening.reply ? { reply: opening.reply } : {}),
          },
          deadline,
          resume,
        )
      : undefined;
    if (opening.reply && !activity?.hasReply) return [];
    await labels.verify();
    const end = await observe();
    if (
      end.anchor.epoch !== first.anchor.epoch ||
      end.value.boardId !== boardId ||
      end.value.revision !== revision ||
      end.value.answerRevision !== answerRevision
    )
      throw new ProblemError('dependency_unavailable');
    if (!(await admitted())) return [];
    const terms = [...new Set(allowed.flatMap(({ term }) => (term ? [term] : [])))];
    const current = await readOpening(terms, opening.headline);
    if (!current || current.board_id !== boardId || current.realm_id !== realm.id) return [];
    if (current.viewStep !== step) return 'superseded';
    if (
      current.revisionId !== opening.revisionId ||
      current.headline !== opening.headline ||
      current.classificationRevision !== opening.classificationRevision ||
      current.selectionId !== opening.selectionId ||
      (activity && current.source !== activity.source)
    )
      throw new ProblemError('dependency_unavailable');
    const consistent = allowed.filter(
      (match) => (!match.term || current.matchedTerms.has(match.term)) && match.accepts(current),
    );
    const matched = consistent.filter(({ query }) => {
      if (query.answerStatus) return activity && (query.answerStatus === 'accepted') === activity.accepted;
      if (query.replyStatus) return activity?.replyStatus === query.replyStatus;
      return true;
    });
    if (!matched.length && activity?.resume && consistent.some(({ query }) => query.replyStatus))
      return activity.resume;
    return matched;
  } catch (error) {
    if (
      error instanceof CommandNotFoundError ||
      error instanceof ContentNotFoundError ||
      (error instanceof ProblemError && error.code === 'not_found')
    )
      return [];
    throw error;
  }
}

/** Event progress is independent. Recipient finalization is shared across the entire Thread. */
export async function dispatchDiscussionViewPage(
  deps: ContentCommandDependencies,
  input: Input,
  readSource: ReadOpening<ViewOpening & { active: boolean }>,
  deadline: number,
) {
  const { pool, clock } = deps;
  const { threadId } = input.source;
  const event = { route: input.route, event_id: input.eventId };
  const keyFor = (postId: string) => ({
    ...event,
    post_id: postId,
    epoch: input.epoch,
    position: BigInt(input.position),
  });
  const original = (opening: ViewOpening) => ({
    ...keyFor(opening.id),
    board_id: opening.board_id,
    thread_id: threadId,
    published_at: opening.published_at,
  });
  let refused = false;
  const readOpening: ReadOpening = async (...args) => {
    if (refused) return null;
    const source = await readSource(...args);
    if (!source || Date.parse(source.published_at) < clock().getTime() - NOTICE_RETENTION_MS) return null;
    if (source.active) return source;
    // Only a verified event can close work. This includes a withdrawal observed during a recipient recheck.
    await withWritableNoticeRoute(
      pool,
      input.route,
      (client) => nativeSourceQuery(client, start, { ...original(source), refused: true }),
      deadline,
    );
    refused = true;
    return null;
  };
  const opening = await readOpening();
  if (!opening) return { done: true, scanned: 0 };
  const { id: postId, authorId: actorId, choices, lineage, approvalLineage, subjectIds, signal } = opening;
  if (choices.length > 32 || subjectIds.length > 128 || choices.some((id) => !lineage.has(id)))
    throw new ProblemError('dependency_unavailable');
  const page = await withWritableNoticeRoute(
    pool,
    input.route,
    async (client) => {
      const work = await nativeSourceQuery(client, progress, keyFor(postId));
      if (work ? !work.done || work.views_done || work.board_id !== opening.board_id : signal === 'opening')
        return null;
      const rows = await nativeSourceQuery(client, recipients, {
        board_id: opening.board_id,
        anchors: [...new Set([opening.board_id, ...lineage.keys(), ...approvalLineage.keys(), ...subjectIds])],
        signal,
        published_at: opening.published_at,
        cursor_time: work?.cursor_time ?? null,
        cursor_id: work?.view_cursor_id ?? null,
        limit: VIEW_ENROLLMENT_BUDGET,
      });
      if (!work) {
        if (!rows.length) return null;
        const started = await nativeSourceQuery(client, start, { ...original(opening), refused: false });
        // A racing refusal or page won the insert. Read its durable state before touching any recipient.
        if (!started) return 'retry' as const;
      }
      return { work, rows };
    },
    deadline,
  );
  if (!page) return { done: true, scanned: 0 };
  if (page === 'retry') return { done: false, scanned: 0 };
  // One owner's matching views can straddle several raw pages. Fetch the full bounded set at first contact.
  const { work, rows } = page;
  const step = work?.view_step ?? 0n;
  const seen = new Set<string>();
  let pending: (ReplyResume & { viewId: string }) | undefined;
  let index = 0;
  for (; index < rows.length; index++) {
    const row = rows[index]!;
    const recipientId = row.account_id;
    if (seen.has(recipientId)) continue;
    seen.add(recipientId);
    if (row.route !== routeOf(recipientId) || row.route !== routeOf(row.view_id))
      throw new TypeError('Invalid discussion view route');
    const range = {
      owner: recipientId,
      route: row.route,
      board_id: opening.board_id,
      published_at: opening.published_at,
    };
    const { value: views } = await snapshot(deps, recipientId, { deadline }, (client) =>
      nativeSourceQuery(client, candidates, { ...range, realm_id: opening.realm_id, post_id: postId }),
    );
    if (!views.length) continue;
    const resume =
      work?.view_resume_id === row.view_id && work.reply_source && work.reply_before_at && work.reply_before_id
        ? { threadId, source: work.reply_source, at: work.reply_before_at, postId: work.reply_before_id }
        : undefined;
    const matched = await qualifying(deps, input, opening, readOpening, recipientId, views, step, deadline, resume);
    if (refused) return { done: true, scanned: index + 1 };
    if (matched === 'superseded') return { done: false, scanned: index + 1 };
    if (!Array.isArray(matched)) {
      pending = { ...matched, viewId: row.view_id };
      break;
    }
    // A later positive event may supply the first match. Only a proven match can spend the shared guard.
    if (!matched.length) continue;
    const decision = await finalizeDiscussionViewNotice(
      pool,
      { recipientId, actorId, threadId, postId, createdAt: input.time, readable: true },
      deadline,
      async (client) =>
        !!(await nativeSourceQuery(client, active, {
          ...range,
          views: matched.map((view) => view.viewId),
          revisions: matched.map((view) => view.revision),
        })),
      clock,
    );
    // Leave the cursor and any reply window intact. A still-enrolled view may need more evidence.
    if (decision === 'reconsider') return { done: false, scanned: index + 1 };
  }
  const last = rows[index - 1];
  const done = !pending && rows.length < VIEW_ENROLLMENT_BUDGET;
  const advanced = await withWritableNoticeRoute(
    pool,
    input.route,
    (client) =>
      nativeSourceQuery(client, advance, {
        ...event,
        post_id: postId,
        step,
        next_time: last?.cursor_time ?? null,
        next_id: last?.view_id ?? null,
        resume_id: pending?.viewId ?? null,
        before_at: pending?.at ?? null,
        before_id: pending?.postId ?? null,
        source: pending?.source ?? null,
        done,
      }),
    deadline,
  );
  return { done: done && !!advanced, scanned: index + Number(!!pending) };
}
