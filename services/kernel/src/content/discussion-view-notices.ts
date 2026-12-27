import { Value } from 'typebox/value';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { classificationWatchAdmission } from './access-port.ts';
import { recipientEligibleSubjects } from './board-watch-choice.ts';
import { ContentNotFoundError as CommandNotFoundError } from './command-errors.ts';
import {
  ancestors,
  DiscussionChoices,
  selectedSubjects,
  type ClassificationField,
} from './discussion-classification.ts';
import { classificationLabels, classificationPolicy, classificationRealm } from './classification-evidence.ts';
import { openingTerm, selection } from './classification-reader.ts';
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
  source: { threadId: string; itemId: string; actorId: string };
  time: Date;
  eventId: string;
  epoch: number;
  position: string;
};
export type ViewOpening = {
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
type ReadOpening = (terms?: string[], headline?: string) => Promise<ViewOpening | null>;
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
) {
  const visible = new Set<string>();
  for (const field of fields) {
    for (const option of field.options) {
      if (!opening.choices.includes(option.id) || !available.has(option.id)) continue;
      visible.add(option.id);
      if (!descendants) continue;
      let child = option;
      for (const parent of ancestors(field, option).slice(1)) {
        if (opening.lineage.get(child.id) !== parent.id) break;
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
    const possible = rows.flatMap((row) => {
      const query = storedSelection(row.selection);
      if (!publicationSelection(fields, query) || (query.questionsOnly && !opening.question)) return [];
      if (query.subjectId && !opening.subjectIds.includes(query.subjectId)) return [];
      return [{ viewId: row.view_id, revision: row.revision, query, ids: selectionSubjects(fields, query) }];
    });
    if (!possible.length) return [];
    // A parent can qualify through a child only when that child is visible. Check direct paths as well as the requested paths.
    const branches = possible.some(({ query }) => query.descendants) ? selectedSubjects(fields, opening.choices) : [];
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
            empty.options.some((option) => current.assigned.includes(option.id)))
        )
          return false;
        return filter.matches(visibleChoices(fields, current, filter.available, !!descendants), current);
      };
      return accepts(opening) ? [{ viewId, revision, accepts, term: openingTerm(query.query) }] : [];
    });
    if (!allowed.length || !(await postReadableByAccount(deps, recipientId, threadId, itemId, { deadline }))) return [];
    await labels.verify();
    const end = await observe();
    if (end.anchor.epoch !== first.anchor.epoch || end.value.boardId !== boardId || end.value.revision !== revision)
      throw new ProblemError('dependency_unavailable');
    if (!(await admitted())) return [];
    const terms = [...new Set(allowed.flatMap(({ term }) => (term ? [term] : [])))];
    const current = await readOpening(terms, opening.headline);
    if (!current || current.board_id !== boardId || current.realm_id !== realm.id) return [];
    if (current.revisionId !== opening.revisionId || current.headline !== opening.headline)
      throw new ProblemError('dependency_unavailable');
    return allowed.filter((match) => (!match.term || current.matchedTerms.has(match.term)) && match.accepts(current));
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
      const work = await nativeSourceQuery(client, progress, {
        ...key,
        epoch: input.epoch,
        position: BigInt(input.position),
      });
      if (!work) return null;
      const cursor = { ...key, cursor_time: work.cursor_time, cursor_id: work.view_cursor_id };
      if (!opening || work.board_id !== opening.board_id) {
        await nativeSourceQuery(client, advance, { ...cursor, done: true, next_time: null, next_id: null });
        return null;
      }
      const { choices, lineage, subjectIds } = opening;
      if (choices.length > 32 || subjectIds.length > 128 || choices.some((id) => !lineage.has(id)))
        throw new ProblemError('dependency_unavailable');
      const rows = await nativeSourceQuery(client, recipients, {
        board_id: work.board_id,
        anchors: [...new Set([work.board_id, ...lineage.keys(), ...subjectIds])],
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
      nativeSourceQuery(client, candidates, { ...range, realm_id: page.opening.realm_id, post_id: postId }),
    );
    if (!views.length) continue;
    const matched = await qualifying(deps, input, page.opening, readOpening, recipientId, views, deadline);
    await finalizeDiscussionViewNotice(
      pool,
      { recipientId, actorId, threadId, postId, createdAt: input.time, readable: matched.length > 0 },
      deadline,
      async (client) =>
        !!(await nativeSourceQuery(client, active, {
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
      nativeSourceQuery(client, advance, {
        ...page.cursor,
        next_time: last?.cursor_time ?? null,
        next_id: last?.view_id ?? null,
        done,
      }),
    deadline,
  );
  return { done, scanned: page.rows.length };
}
