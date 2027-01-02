import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { accessClock } from './access-port.ts';
import { AccessUnavailableError, classifyUnavailability, throwAccessUnavailable } from '../access/unavailable.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access } from '../request/access.ts';
import { deadlineFor } from '../request/deadline.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { CONTENT_EVENTS, type ContentEventData } from './events.ts';
import { finalizeOptionalNotice, NOTICE_RETENTION_MS, withWritableNoticeRoute } from './notices.ts';
import { dispatchDiscussionViewPage, publicationLineage, type ViewOpening } from './discussion-view-notices.ts';
import { discoveryText } from './document.ts';
import { postReadableByAccount } from './reads.ts';
import { storedWatchChoices, watchScope } from './board-watch-choice.ts';
import recipients from './board-watch-recipients.sql';
import openingSource from './board-watch-source.sql';

const approved = 'com.rezics.content.thread.classified.v1';
const answered = 'com.rezics.content.thread.accepted-answer.changed.v1';
const published = 'com.rezics.content.post.published.v1';
// Match the native Inbox's default presentation page; larger fanouts continue durably.
export const BOARD_WATCH_RECIPIENT_BUDGET = 20;
export const BOARD_WATCH_STEP_DEADLINE_MS = 30_000;

function boundedReadOptions(deadline: number) {
  return {
    deadlineError: () => new AccessUnavailableError('deadline'),
    mapError(error: unknown) {
      try {
        throwAccessUnavailable(error, deadline);
      } catch (mapped) {
        return mapped;
      }
      return error;
    },
    isUncertainError: (error: unknown) => classifyUnavailability(error) !== undefined,
    isUncertainSettledQueryError: () => true,
  };
}

type Trigger = typeof published | typeof approved | typeof answered;
type Source = { threadId: string; itemId: string; actorId: string; revisionId?: string };
type Input = {
  type: Trigger;
  subject: string;
  payload: ContentEventData<Trigger>;
  source: Source;
  route: number;
  epoch: number;
  position: string;
  eventId: string;
  time: string;
};
type Opening = ViewOpening & { active: boolean; published_at: string };
type Recipient = {
  scoped: boolean;
  choice_ids: (string | null)[] | null;
  duplicate: boolean | null;
  route: number;
  watch_id: string;
  watcher_account_id: string;
  created_at: string;
};
type Work = {
  board_id: string;
  source_epoch: number;
  source_position: string;
  source_id: string;
  cursor_created_at: string | null;
  cursor_watch_id: string | null;
  done: boolean;
};

function sourceInput(event: CloudEvent): Input {
  const { type, subject } = event;
  if (
    (type !== published && type !== approved && type !== answered) ||
    !subject ||
    !Value.Check(CONTENT_EVENTS()[type], event.data)
  )
    throw new TypeError('Invalid discussion notice event');
  const payload = event.data as ContentEventData<Trigger>;
  const source: Source =
    'threadId' in payload ? payload : { threadId: subject, itemId: subject, actorId: payload.actorId };
  const route = routeOf(source.itemId);
  const origin = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
  const epoch = Number(origin?.[2]);
  const time = event.time;
  if (
    route === null ||
    routeOf(source.threadId) !== route ||
    subject !== (type === published ? source.itemId : source.threadId) ||
    routeOf('revisionId' in payload ? payload.revisionId : payload.selectionId) !== route ||
    !origin ||
    Number(origin[1]) !== partitionOf(route) ||
    !Number.isSafeInteger(epoch) ||
    epoch < 1 ||
    !/^[0-9]{1,19}$/.test(event.sequence) ||
    BigInt(event.sequence) < 1n ||
    BigInt(event.sequence) > 9223372036854775807n ||
    routeOf(event.id) === null ||
    !Number.isFinite(Date.parse(time))
  )
    throw new TypeError('Invalid board-watch publication position');
  return {
    type,
    subject,
    payload,
    source,
    route,
    epoch,
    position: BigInt(event.sequence).toString(),
    eventId: event.id,
    time,
  };
}

/** Exact original log position plus current originals, never board index/event presentation. */
async function readOpening(
  pool: Pool,
  input: Input,
  deadline: number,
  forViews = false,
  terms: string[] = [],
  headline = '',
): Promise<Opening | null> {
  return withBoundedReadConnection(
    pool,
    deadline,
    async (client) => {
      const partition = await readPartition(client, partitionOf(input.route));
      if (!partition || partition.writeState === 'moved') throw new Error('Content partition is unavailable');
      const row = await openingSource.run(client, {
        for_views: forViews,
        terms,
        headline,
        route: input.route,
        thread_id: input.source.threadId,
        subject: input.subject,
        event_type: input.type,
        payload: jsonObjectParameter(input.payload),
        partition_no: partitionOf(input.route),
        epoch: input.epoch,
        position: BigInt(input.position),
        event_id: input.eventId,
        // The source query checks the millisecond envelope witness. Delivery uses the full event time.
        occurred_at: new Date(input.time).toISOString(),
      });
      if (!row?.board_id || !row.realm_id || !row.published_at) return null;
      const signal =
        input.type === approved
          ? 'approval'
          : input.type === answered
            ? 'answer'
            : input.source.itemId === row.opening_id
              ? 'opening'
              : 'reply';
      const approvalLineage = publicationLineage(row.approval_lineage);
      const added = (row.new_approvals ?? []).filter((id): id is string => id !== null && approvalLineage.has(id));
      // Ordinary filings are not approval signals. A removed approval cannot regain its original revision.
      if (signal === 'approval' && !added.length) return null;
      // A withdrawn original still identifies the work to close.
      const viewEligible = row.classified && row.current_opening && row.current_signal;
      return {
        signal,
        added,
        earlierApprovals: (row.earlier_approvals ?? []).filter((id): id is string => id !== null),
        approvalLineage,
        viewStep: row.live_view_step,
        source: row.activity_source,
        ...(signal === 'reply' ? { reply: { postId: input.source.itemId, revisionId: input.source.revisionId! } } : {}),
        id: row.opening_id,
        authorId: row.opening_author,
        answerPostId: row.accepted_answer_post_id,
        answerRevisionId: row.accepted_answer_revision_id,
        selectionId: row.answer_selection_id,
        classificationRevision: row.classification_revision,
        approvedRevision: row.classification_opening,
        headSubjectIds: (row.head_subjects ?? []).filter((id): id is string => id !== null),
        question: row.question,
        revisionId: row.head_revision_id,
        headline: discoveryText(row.title ?? ''),
        matchedTerms: new Set((row.matches ?? []).flatMap((n) => (n && terms[n - 1] ? [terms[n - 1]!] : []))),
        lineage: publicationLineage(row.lineage),
        assigned: (row.assigned ?? []).filter((id): id is string => id !== null),
        subjectIds: (row.subjects ?? []).filter((id): id is string => id !== null),
        board_id: row.board_id,
        realm_id: row.realm_id,
        published_at: row.published_at,
        choices: row.classified ? row.publication_choices.filter((id): id is string => id !== null) : [],
        active: row.active === true && (!forViews || viewEligible === true),
      };
    },
    boundedReadOptions(deadline),
  );
}

async function loadPage(pool: Pool, input: Input, opening: Opening, deadline: number) {
  return withWritableNoticeRoute(
    pool,
    input.route,
    async (client) => {
      await client.query(
        `INSERT INTO content.publication_watch_notice_work
       (route,post_id,board_id,thread_id,source_epoch,source_position,source_id,published_at,done,views_done)
       VALUES($1,$2,$3,$4,$5,$6::bigint,$7,$8::timestamptz,$9,$9) ON CONFLICT(route,source_id) DO NOTHING`,
        [
          input.route,
          input.source.itemId,
          opening.board_id,
          input.source.threadId,
          input.epoch,
          input.position,
          input.eventId,
          opening.published_at,
          !opening.active,
        ],
      );
      const result = await client.query<Work>(
        `SELECT board_id::text,source_epoch,source_position::text,source_id::text,cursor_created_at::text,cursor_watch_id::text,done
       FROM content.publication_watch_notice_work WHERE route=$1 AND post_id=$2 AND source_id=$3 FOR UPDATE`,
        [input.route, input.source.itemId, input.eventId],
      );
      const work = result.rows[0];
      if (
        !work ||
        work.board_id !== opening.board_id ||
        work.source_epoch !== input.epoch ||
        work.source_position !== input.position ||
        work.source_id !== input.eventId
      )
        throw new TypeError('Board-watch progress does not match its original publication');
      if (work.done) return { done: true, rows: [] as Recipient[] };
      if (!opening.active) {
        // A withdrawn source closes already-started work too; restore cannot resume its old opening.
        await client.query(
          'UPDATE content.publication_watch_notice_work SET done=true,views_done=true WHERE route=$1 AND post_id=$2 AND source_id=$3',
          [input.route, input.source.itemId, input.eventId],
        );
        return { done: true, rows: [] as Recipient[] };
      }
      const rows = await recipients.run(client, {
        board_id: opening.board_id,
        published_at: opening.published_at,
        choices: opening.choices,
        cursor_time: work.cursor_created_at,
        cursor_id: work.cursor_watch_id,
        limit: BOARD_WATCH_RECIPIENT_BUDGET,
      });
      return { done: false, rows };
    },
    deadline,
  );
}

/** One finite native page; its range checkout is released before any recipient Access. */
export async function processBoardWatchNoticePage(pool: Pool, access: Access, event: CloudEvent, routeKey: Uint8Array) {
  return (await boardPage(pool, access, sourceInput(event), routeKey)) ?? { done: true, scanned: 0 };
}

async function boardPage(pool: Pool, access: Access, input: Input, routeKey: Uint8Array) {
  const clock = accessClock(access);
  const deadline = deadlineFor(BOARD_WATCH_STEP_DEADLINE_MS);
  if (input.type !== published || Date.parse(input.time) < clock().getTime() - NOTICE_RETENTION_MS) return null;
  const opening = await readOpening(pool, input, deadline);
  if (!opening) return null;
  const page = await loadPage(pool, input, opening, deadline);
  if (page.done) return { done: true, scanned: 0 };
  for (const row of page.rows) {
    if (row.route !== routeOf(row.watcher_account_id) || row.route !== routeOf(row.watch_id))
      throw new TypeError('Board-watch recipient route mismatch');
    if (row.duplicate) continue;
    if (typeof row.scoped !== 'boolean' || (row.scoped && !row.choice_ids?.length))
      throw new TypeError('Missing publication watch scope');
    const allowed =
      row.watcher_account_id !== input.source.actorId &&
      (await postReadableByAccount(
        { pool, access },
        row.watcher_account_id,
        input.source.threadId,
        input.source.itemId,
        { deadline },
      ));
    const scope =
      allowed && row.scoped
        ? await watchScope(
            { pool, access, routeKey, clock },
            { recipientId: row.watcher_account_id },
            { realmId: opening.realm_id, boardId: opening.board_id, choiceIds: storedWatchChoices(row.choice_ids!) },
            deadline,
          )
        : null;
    // Only the same direct IDs may survive recipient, current source and enrollment checks.
    const current = allowed && (!row.scoped || scope) ? await readOpening(pool, input, deadline) : null;
    const choiceIds = row.scoped
      ? (scope?.choices ?? []).flatMap(({ choiceId }) => (current?.choices.includes(choiceId) ? [choiceId] : []))
      : null;
    const readable =
      !!current &&
      current.active &&
      current.board_id === opening.board_id &&
      current.realm_id === opening.realm_id &&
      (choiceIds === null || choiceIds.length > 0);
    await finalizeOptionalNotice(
      pool,
      {
        recipientId: row.watcher_account_id,
        noticeId: newId(row.route),
        kind: 'publication_activity',
        actorId: input.source.actorId,
        threadId: input.source.threadId,
        postId: input.source.itemId,
        decisionId: null,
        reportId: null,
        sourceId: input.source.itemId,
        createdAt: input.time,
      },
      readable,
      deadline,
      clock,
      { watchId: row.watch_id, boardId: opening.board_id, publishedAt: opening.published_at, choiceIds },
    );
  }
  const last = page.rows.at(-1);
  const done = page.rows.length < BOARD_WATCH_RECIPIENT_BUDGET;
  await withWritableNoticeRoute(
    pool,
    input.route,
    async (client) => {
      if (last) {
        await client.query(
          `UPDATE content.publication_watch_notice_work SET cursor_created_at=$3::timestamptz,cursor_watch_id=$4,done=$5
         WHERE route=$1 AND post_id=$2 AND source_id=$6 AND NOT done
           AND (cursor_created_at IS NULL OR (cursor_created_at,cursor_watch_id)<=($3::timestamptz,$4::uuid))`,
          [input.route, input.source.itemId, last.created_at, last.watch_id, done, input.eventId],
        );
      } else {
        await client.query(
          'UPDATE content.publication_watch_notice_work SET done=true WHERE route=$1 AND post_id=$2 AND source_id=$3 AND NOT done',
          [input.route, input.source.itemId, input.eventId],
        );
      }
    },
    deadline,
  );
  return { done, scanned: page.rows.length };
}

/** The existing default effects worker durably retries the original event until native progress is complete. */
export function createBoardWatchNoticeEffect(pool: Pool, access: Access, routeKey: Uint8Array): Effect {
  return {
    name: 'content_board_watch_notice',
    types: [published, approved, answered],
    async run(event) {
      const input = sourceInput(event);
      while (input.type === published) {
        const page = await boardPage(pool, access, input, routeKey);
        if (!page || page.done) break;
      }
      const deps = { pool, access, routeKey, clock: accessClock(access) };
      while (Date.parse(input.time) >= deps.clock().getTime() - NOTICE_RETENTION_MS) {
        const deadline = deadlineFor(BOARD_WATCH_STEP_DEADLINE_MS);
        const read = (terms?: string[], headline?: string) => readOpening(pool, input, deadline, true, terms, headline);
        if ((await dispatchDiscussionViewPage(deps, input, read, deadline)).done) return;
      }
    },
  };
}
