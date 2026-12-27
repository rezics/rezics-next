import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { accountStandingCheck, classificationWatchAdmission } from './access-port.ts';
import { classificationLabels, classificationPolicy, classificationRealm } from './classification-evidence.ts';
import { selection } from './classification-reader.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { publicationSelection, selectionSubjects } from './discussion-view-selection.ts';
import { storedSelection } from './discussion-view-store.ts';
import { finalizeDiscussionViewNotice, withWritableNoticeRoute } from './notices.ts';
import { ContentNotFoundError, postReadableByAccount, snapshot } from './reads.ts';
import progress from './discussion-view-progress.sql';
import recipients from './discussion-view-recipients.sql';
import candidates from './discussion-view-candidates.sql';
import active from './discussion-view-active.sql';
import advance from './discussion-view-advance.sql';

export const VIEW_ENROLLMENT_BUDGET = 8;
type Input = {
  route: number;
  source: { threadId: string; itemId: string; revisionId: string; actorId: string };
  time: Date;
  eventId: string;
  epoch: number;
  position: string;
};
export type ViewOpening = {
  board_id: string;
  realm_id: string;
  question: boolean;
  choices: string[];
  subjectIds: string[];
};
type ReadOpening = () => Promise<ViewOpening | null>;
type Enrollment = { viewId: string; revision: number };

/** Recheck the actual account, never an invented session. No Access work runs in the delivery transaction. */
async function qualifying(
  deps: ContentCommandDependencies,
  input: Input,
  opening: ViewOpening,
  readOpening: ReadOpening,
  recipientId: string,
  rows: Awaited<ReturnType<typeof candidates.run>>,
  deadline: number,
): Promise<Enrollment[]> {
  const { actorId, threadId, itemId } = input.source;
  const admitted = () => classificationWatchAdmission(recipientId, deps.pool, deps.clock(), deadline);
  if (recipientId === actorId || !(await admitted())) return [];
  const realm = classificationRealm(opening.realm_id);
  const observe = () => snapshot(deps, realm.id, { deadline }, (client) => classificationPolicy(client, realm));
  try {
    const first = await observe();
    const { boardId, fields, revision } = first.value;
    if (boardId !== opening.board_id) return [];
    const matches = rows.flatMap((row) => {
      const query = storedSelection(row.selection);
      if (!publicationSelection(fields, query) || (query.questionsOnly && !opening.question)) return [];
      const ids = selectionSubjects(fields, query);
      const filter = selection(fields, query, new Set(ids), false);
      const accepts = (current: ViewOpening) =>
        (!query.questionsOnly || current.question) && filter.matches(current.choices, current);
      return accepts(opening) ? [{ viewId: row.view_id, revision: row.revision, ids, accepts }] : [];
    });
    if (!matches.length) return [];
    // At most 64 Subject-backed choices plus one explicit Subject per saved view.
    const ids = [...new Set(matches.flatMap((match) => match.ids))];
    const labels = await classificationLabels(deps, { actor: { kind: 'anonymous' }, deadline }, ids);
    const eligible = new Set<string>();
    for (const id of labels.eligible) {
      const resource = { id, route: routeOf(id)! };
      const decisions = await accountStandingCheck(deps.access, {
        accountId: recipientId,
        action: 'subject:read',
        target: { ...resource, eligibility: subjectReadEligibility(resource) },
        context: { pool: deps.pool, deadline },
      });
      if (decisions[id]) eligible.add(id);
    }
    const allowed = matches.filter((match) => match.ids.every((id) => eligible.has(id)));
    if (!allowed.length || !(await postReadableByAccount(deps, recipientId, threadId, itemId, { deadline }))) return [];
    await labels.verify();
    const end = await observe();
    if (end.anchor.epoch !== first.anchor.epoch || end.value.boardId !== boardId || end.value.revision !== revision)
      throw new ProblemError('dependency_unavailable');
    if (!(await admitted())) return [];
    const current = await readOpening();
    if (!current || current.board_id !== boardId || current.realm_id !== realm.id) return [];
    return allowed.filter((match) => match.accepts(current));
  } catch (error) {
    if (error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found'))
      return [];
    throw error;
  }
}

/** An independent cursor on the original publication receipt. The board pass has already pinned its exact source. */
export async function dispatchDiscussionViewPage(
  deps: ContentCommandDependencies,
  input: Input,
  readOpening: ReadOpening,
  deadline: number,
) {
  const { pool, clock } = deps;
  const { itemId: postId, threadId, actorId } = input.source;
  const key = { route: input.route, post_id: postId, event_id: input.eventId };
  const opening = await readOpening();
  const page = await withWritableNoticeRoute(
    pool,
    input.route,
    async (client) => {
      const work = await progress.run(client, { ...key, epoch: input.epoch, position: BigInt(input.position) });
      if (!work) return null;
      const cursor = { ...key, cursor_time: work.cursor_time, cursor_id: work.view_cursor_id };
      if (!opening || work.board_id !== opening.board_id) {
        await advance.run(client, { ...cursor, done: true, next_time: null, next_id: null });
        return null;
      }
      const { choices, subjectIds } = opening;
      if (choices.length > 32 || subjectIds.length > 128) throw new ProblemError('dependency_unavailable');
      const rows = await recipients.run(client, {
        board_id: work.board_id,
        anchors: [...new Set([work.board_id, ...choices, ...subjectIds])],
        published_at: work.published_at,
        cursor_time: cursor.cursor_time,
        cursor_id: cursor.cursor_id,
        limit: VIEW_ENROLLMENT_BUDGET,
      });
      return { cursor, rows, publishedAt: work.published_at, opening };
    },
    deadline,
  );
  if (!page) return { done: true, scanned: 0 };
  // One owner's matching views can straddle several raw pages. Fetch the full bounded set at first contact.
  const seen = new Set<string>();
  for (const row of page.rows) {
    const recipientId = row.account_id;
    if (seen.has(recipientId)) continue;
    seen.add(recipientId);
    if (row.route !== routeOf(recipientId) || row.route !== routeOf(row.view_id))
      throw new TypeError('Invalid discussion view route');
    const range = {
      owner: recipientId,
      route: row.route,
      board_id: page.opening.board_id,
      published_at: page.publishedAt,
    };
    const { value: views } = await snapshot(deps, recipientId, { deadline }, (client) =>
      candidates.run(client, { ...range, realm_id: page.opening.realm_id, post_id: postId }),
    );
    if (!views.length) continue;
    const matched = await qualifying(deps, input, page.opening, readOpening, recipientId, views, deadline);
    await finalizeDiscussionViewNotice(
      pool,
      { recipientId, actorId, threadId, postId, createdAt: input.time, readable: matched.length > 0 },
      deadline,
      async (client) =>
        !!(await active.run(client, {
          ...range,
          views: matched.map((view) => view.viewId),
          revisions: matched.map((view) => view.revision),
        })),
      clock,
    );
  }
  const last = page.rows.at(-1);
  const done = page.rows.length < VIEW_ENROLLMENT_BUDGET;
  await withWritableNoticeRoute(
    pool,
    input.route,
    (client) =>
      advance.run(client, {
        ...page.cursor,
        next_time: last?.cursor_time ?? null,
        next_id: last?.view_id ?? null,
        done,
      }),
    deadline,
  );
  return { done, scanned: page.rows.length };
}
