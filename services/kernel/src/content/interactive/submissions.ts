import type {
  InteractiveRequest,
  InteractiveSummary,
  InteractiveSubmission,
  InteractiveTarget,
  InteractiveResponse,
} from '@rezics/operations/interactive-post';
import { INTERACTIVE_PAGE_SIZE } from '@rezics/operations/interactive-post';
import { exposureGrantPrincipalId } from '../../access/contract/index.ts';
import type { AuthoritativeTime, CommandTransaction } from '../../command/command.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccountActor } from '../../request/access.ts';
import { newId } from '../../route/route.ts';
import { readCanonicalBody, validateContentDocument } from '../document.ts';
import { readNoticePostContexts, readPostMetadata } from '../reads.ts';
import { epoch, query, read, videoCoverage } from '../video/database.ts';
import { continuation, destination } from '../video/locator.ts';
import { conflict, denied, invalid, missing, route, unavailable } from '../video/model.ts';
import { withTime } from '../video/authority.ts';
import { independent, preparePlace, type Dependencies, type Destination } from './authority.ts';
import { authorGates, prepareInteractiveGates, reviewGates } from './gates.ts';
import { candidateText, lockVersion } from './publication.ts';
import { getPackage } from './objects/model.ts';
import candidateMedia from './candidate-media.sql';
import decide from './decide.sql';
import queue from './queue.sql';
import selected from './submission.sql';
import submit from './submit.sql';

type SummaryRow = {
  approval_id: string;
  package_version_id: string;
  author_id: string;
  author_principal_id: string | null;
  thread_id: string;
  place_id: string;
  state: InteractiveSummary['state'];
  version: number;
  title: string | null;
  excerpt: string;
  reason: string | null;
  post_id: string | null;
  revision_id: string | null;
  created_at: Date;
  updated_at: Date;
  source_bytes: number;
  source_sha256: string;
  output_bytes: number;
  output_sha256: string;
};
export type Submission = SummaryRow & {
  target: InteractiveTarget;
  draft: boolean;
  earlier: boolean;
  body: Buffer | null;
  body_sha256: Buffer;
  licence: string;
  subject_id: string | null;
  subject_ids: string[];
  media_ids: string[];
  cover_image_id: string | null;
};
export type Role = InteractiveRequest['list']['role'];
export const roleGates = (role: Role) => (role === 'author' ? authorGates : reviewGates);
export function summary(row: SummaryRow): InteractiveSummary {
  return {
    approvalId: row.approval_id,
    packageVersionId: row.package_version_id,
    authorId: row.author_id,
    threadId: row.thread_id,
    placeId: row.place_id,
    state: row.state,
    version: row.version,
    title: row.title,
    excerpt: row.excerpt,
    reason: row.reason,
    postId: row.post_id,
    revisionId: row.revision_id,
    source: { byteCount: row.source_bytes, sha256: row.source_sha256 },
    output: { byteCount: row.output_bytes, sha256: row.output_sha256 },
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
export function inspect(row: Submission, role: Role): InteractiveSubmission {
  const body = row.body && readCanonicalBody(row.body, row.body_sha256.toString('hex'));
  if (!body) unavailable();
  const target =
    role === 'reviewer' && row.target.kind === 'opening'
      ? { kind: 'opening' as const, placeId: row.place_id }
      : row.target;
  return {
    ...summary(row),
    body,
    target,
    licence: row.licence,
    subjectIds: row.subject_ids,
    mediaIds: row.media_ids,
    ...(row.subject_id ? { subjectId: row.subject_id } : {}),
    ...(row.cover_image_id ? { coverImageId: row.cover_image_id } : {}),
    ...(row.draft ? { draft: true as const } : {}),
    ...(role === 'author' && row.earlier ? { earlier: true as const } : {}),
  };
}
export async function submission(db: CommandTransaction, approval: string, detail = false) {
  await epoch(db, approval);
  return (await query<Submission>(db)(selected, { route: route(approval), approval, detail })).rows[0] ?? missing();
}

export async function prepareSelection(
  deps: Dependencies,
  actor: AccountActor,
  role: Role,
  approval: string,
  deadline: number,
  time: AuthoritativeTime,
) {
  const first = await read(deps.pool, deadline, (db) => submission(db, approval));
  if (
    role === 'author'
      ? first.author_id !== actor.accountId
      : first.author_id === actor.accountId || first.state === 'withdrawn'
  )
    missing();
  if (first.post_id && first.revision_id) {
    const published = (
      await readPostMetadata(deps, first.thread_id, first.post_id, { actor, deadline }, first.revision_id)
    ).value;
    if (!published?.interactivePilot || published.authorId !== first.author_id || published.visibility !== 'published')
      missing();
  }
  const allow = role === 'reviewer' ? await preparePlace(deps, actor, first.place_id, deadline, time, true) : null;
  return async (db: CommandTransaction, detail = false) => {
    const row = await submission(db, approval, detail);
    if (
      row.author_id !== first.author_id ||
      row.place_id !== first.place_id ||
      row.post_id !== first.post_id ||
      row.revision_id !== first.revision_id ||
      (allow &&
        (row.state === 'withdrawn' ||
          !(await allow(db)) ||
          !(await independent(db, actor, row.author_id, row.author_principal_id))))
    )
      missing();
    return row;
  };
}

export async function readSelection<T>(
  deps: Dependencies,
  actor: AccountActor,
  role: Role,
  approval: string,
  deadline: number,
  detail: boolean,
  project: (row: Submission, db: CommandTransaction) => T | Promise<T>,
  run = false,
) {
  return withTime(deps, deadline, undefined, async (time) => {
    const gate = await prepareInteractiveGates(
      deps,
      actor,
      run ? [...roleGates(role), 'interactive_post_run'] : roleGates(role),
      deadline,
      time,
    );
    const get = await prepareSelection(deps, actor, role, approval, deadline, time);
    return read(deps.pool, deadline, async (db) => {
      await gate(db);
      return project(await get(db, detail), db);
    });
  });
}

/** The encrypted boundary consumes raw rows, including a fully hidden page.
 * Only the final, currently authorized snapshot supplies labels and counts. */
export function listSubmissions(
  deps: Dependencies,
  actor: AccountActor,
  input: InteractiveRequest['list'],
  deadline: number,
): Promise<InteractiveResponse['list']> {
  const { role, cursor, state } = input;
  const scope = 'interactive.queue.' + role + '.' + (state ?? '*');
  const boundary = cursor ? destination<{ id: string; generation: string }>(deps, actor, scope, cursor) : undefined;
  const params = {
    owner: role === 'author' ? actor.accountId : null,
    state: state ?? null,
    before: boundary?.id ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
  };
  const select = async (db: CommandTransaction) => {
    const generation = await videoCoverage(db);
    if (boundary && generation !== boundary.generation) throw new ProblemError('stale_cursor');
    return { generation, rows: (await query<SummaryRow & { live: boolean }>(db)(queue, params)).rows };
  };
  return withTime(deps, deadline, undefined, async (time) => {
    const gate = await prepareInteractiveGates(deps, actor, roleGates(role), deadline, time);
    const places = new Map<string, Awaited<ReturnType<typeof preparePlace>>>();
    const before = await read(deps.pool, deadline, select);
    const window = before.rows.slice(0, INTERACTIVE_PAGE_SIZE);
    // Apply the ordinary header and ancestry checks to released work in a batch.
    // Sight of a submission never authorizes a hidden parent or Thread.
    const published = await readNoticePostContexts(
      deps,
      window.filter((row) => row.live && row.post_id).map((row) => ({ threadId: row.thread_id, postId: row.post_id })),
      { actor, deadline },
    );
    for (const row of window) {
      const visible =
        role === 'reviewer' ? row.state !== 'withdrawn' && row.author_id !== actor.accountId : !!row.post_id;
      if (row.live && visible && !places.has(row.place_id))
        places.set(row.place_id, await preparePlace(deps, actor, row.place_id, deadline, time, role === 'reviewer'));
    }
    return read(deps.pool, deadline, async (db) => {
      await gate(db);
      const { rows, generation } = await select(db);
      if (generation !== before.generation) throw new ProblemError('stale_cursor');
      const items: InteractiveSummary[] = [];
      const placesAllowed = new Map<string, boolean>();
      for (const row of rows.slice(0, INTERACTIVE_PAGE_SIZE)) {
        if (!row.live || (row.post_id && !published.has(`${row.thread_id}/${row.post_id}`))) continue;
        if (role === 'reviewer' || row.post_id) {
          if (role === 'reviewer' && (row.state === 'withdrawn' || row.author_id === actor.accountId)) continue;
          const allow = places.get(row.place_id);
          if (!allow) throw new ProblemError('stale_cursor');
          if (!placesAllowed.has(row.place_id)) placesAllowed.set(row.place_id, await allow(db));
          if (
            !placesAllowed.get(row.place_id) ||
            (role === 'reviewer' && !(await independent(db, actor, row.author_id, row.author_principal_id)))
          )
            continue;
        }
        items.push(summary(row));
      }
      const next =
        rows.length > INTERACTIVE_PAGE_SIZE
          ? continuation(deps, actor, scope, {
              id: rows[INTERACTIVE_PAGE_SIZE - 1]!.approval_id,
              generation,
            })
          : null;
      return { items, next };
    });
  });
}

export async function submitPair(
  db: CommandTransaction,
  actor: AccountActor,
  input: InteractiveRequest['submit'],
  place: Destination,
  at: string,
) {
  const { target, packageVersionId: id, coverImageId: cover } = input;
  const author = actor.accountId;
  const principal = actor.requestedBy ? (exposureGrantPrincipalId(actor.requestedBy) ?? denied()) : null;
  const { held } = await lockVersion(db, id, author, place.threadId, target);
  if (held) conflict('Withdraw or finish the previous review first');
  const title = input.title ?? place.title;
  if (place.opening ? !title?.trim() || title.includes('\0') : !!title) invalid('Only the opening has a title');
  if (target.kind !== 'opening' && input.subjectId && input.subjectId !== place.subjectId) invalid();
  const subject = input.subjectId ?? place.subjectId;
  const references = input.subjectIds ?? place.subjectIds;
  const subjectIds = subject ? [subject, ...references.filter((id) => id !== subject)] : references;
  if (subjectIds.length > 128) invalid();
  const media = (input.mediaIds ?? place.mediaIds).map((id) => id ?? invalid());
  if (media.some((id) => !id || route(id) !== route(place.threadId)) || new Set(media).size !== media.length) invalid();
  if (
    media.length &&
    (
      await query(db)(candidateMedia, {
        route: route(id),
        ids: media,
        thread: place.threadId,
        author,
        post: target.kind === 'edit' ? target.postId : null,
        place: place.placeId,
        opening: target.kind === 'opening',
        subject,
      })
    ).rowCount !== media.length
  )
    throw new ProblemError('media_unavailable');
  const validated = validateContentDocument({ body: input.body, licence: input.licence, subjectIds });
  const excerpt = candidateText(validated, media, cover);
  const approval = newId(route(id));
  const res = await query(db)(submit, {
    route: route(id),
    id,
    approval,
    author,
    principal,
    place: place.placeId,
    target: jsonObjectParameter(target),
    title,
    body: Buffer.from(validated.canonicalBytes),
    excerpt,
    licence: validated.licence,
    media: media,
    cover: cover ?? null,
    subject,
    subjects: validated.subjectIds,
    draft: place.draft,
    at,
  });
  if (res.rowCount !== 1) conflict('Reserve another package to continue');
  return approval;
}

const transitions = {
  approve: ['pending', 'approved'],
  reject: ['pending', 'rejected'],
  suspend: ['published', 'suspended'],
  restore: ['suspended', 'published'],
} as const;
export async function decidePair(
  db: CommandTransaction,
  actor: AccountActor,
  row: Submission,
  input: InteractiveRequest['decide'] | InteractiveRequest['withdraw'],
  at: string,
) {
  const approval = input.approvalId;
  const decision = 'decision' in input ? input.decision : 'withdraw';
  const reason = 'reason' in input ? input.reason.trim() : null;
  if (reason !== null && (!reason || reason.includes('\0'))) invalid();
  if (
    row.version !== input.expectedVersion ||
    (decision === 'withdraw' ? !['pending', 'approved'].includes(row.state) : transitions[decision][0] !== row.state)
  )
    conflict('This review has changed');
  const version = await getPackage(db, row.package_version_id, row.author_id, true);
  if (version.state !== 'sealed') missing();
  const state = decision === 'withdraw' ? 'withdrawn' : transitions[decision][1];
  const res = await query(db)(decide, {
    route: route(approval),
    approval,
    expected: input.expectedVersion,
    previous: row.state,
    state,
    reason,
    reviewer: decision === 'withdraw' ? null : actor.accountId,
    decision,
    at,
  });
  if (res.rowCount !== 1) conflict();
  return approval;
}
