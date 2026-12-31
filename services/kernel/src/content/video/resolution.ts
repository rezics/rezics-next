import { limit, orderBy, where } from 'reylo';
import {
  videoPartName,
  videoTerritoryMatches,
  videoDestinations,
  type VideoRequest,
  type VideoResponse,
  type VideoResolution,
  type VideoTarget,
} from '@rezics/definitions/video';
import type { AccountActor, Actor } from '../../request/access.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { activeContentActors } from '../access-port.ts';
import { canReadVideoTarget, canVideo, readVideoTarget, requireHostedMedia, showVideoPosters } from './authority.ts';
import { epoch, query, read, readDirectory, requireServingHomes } from './database.ts';
import { continuation, destination } from './locator.ts';
import { missing, type Policy, type Release, type Submission, type VideoDependencies } from './model.ts';
import { address, chapterSheet, targetPoint, rightsCurrent, visibleTracks } from './playback-selection.ts';
import { canReadVideoPost, readVideoPostAppearances } from './posts.ts';
import { GLOBAL_CONTEXT } from '../../semantic/contract/global-context.ts';
import { releaseState } from './publication.ts';
import { checkTarget, fitsTarget } from './rules.ts';
import choices from './choices.sql';
import currentFeatured from './current-featured.sql';
import candidates from './candidates.sql';
import work from './work.sql';
const zero = '00000000-0000-0000-0000-000000000000';
const first = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const empty = (blocked: boolean): VideoResolution => ({ sources: [], watch: [], nextCursor: null, blocked });
type Page = { id: string; epoch: number };

type Candidate = Pick<
  Submission,
  'id' | 'route' | 'owner_id' | 'gallery_purpose' | 'subject_id' | 'timeline_id' | 'draft' | 'plan'
> & {
  epoch: number;
};
function targetScope(target: VideoRequest['resolve'], country?: string | null) {
  const { reference: r, context, realmId, use, occurrence } = target;
  return JSON.stringify([
    'video.resolve',
    country,
    target.spoilerLevel ?? 0,
    r.subjectId,
    r.sourceId,
    r.timelineId,
    r.packageRevisionId,
    r.startMs,
    r.endMs,
    context,
    realmId,
    use,
    occurrence?.subjectId,
    occurrence?.statementId,
    target.post?.threadId,
    target.post?.postId,
    target.post?.revisionId,
    target.post?.nodeId,
  ]);
}
function choicesFor(target: VideoTarget, ids?: string[]) {
  const order = orderBy`${choices.$featured} DESC,${choices.$id} DESC`;
  // An immutable publication ID already identifies the selected cut and package.
  if (ids) return choices.extend(where`${choices.$id}=ANY(${ids}::uuid[])`, order, limit(12));
  const { sourceId, timelineId, packageRevisionId } = target.reference;
  if (sourceId) return choices.extend(where`${choices.$id}=${sourceId}::uuid`, order, limit(1));
  const ordinary = where`NOT ${choices.$featured}`;
  if (packageRevisionId)
    return choices.extend(ordinary, where`${choices.$package_id}=${packageRevisionId}::uuid`, order, limit(13));
  if (timelineId) return choices.extend(ordinary, where`${choices.$timeline_id}=${timelineId}::uuid`, order, limit(13));
  return choices.extend(ordinary, order, limit(13));
}
async function policy(db: CommandTransaction, subject: string) {
  const generation = await epoch(db, subject);
  const state = (await query<Policy>(db)(work, { subject })).rows[0] ?? { work_suspended: false, work_revision: 0 };
  return { ...state, generation };
}

export async function videoWorkPolicy(
  deps: VideoDependencies,
  actor: AccountActor,
  input: VideoRequest['policy'],
  deadline: number,
): Promise<VideoResponse['policy']> {
  await requireHostedMedia(deps, actor, 'video:moderate', deadline);
  if (!(await canReadVideoTarget(deps, actor, input, deadline))) missing();
  const work = await read(deps.pool, deadline, (db) => policy(db, input.subjectId));
  return { subjectId: input.subjectId, workSuspended: work.work_suspended, workRevision: work.work_revision };
}

export async function videoAppearances(
  deps: VideoDependencies,
  actor: Actor,
  input: VideoRequest['appearances'],
  deadline: number,
): Promise<VideoResponse['appearances']> {
  // Citations follow independently disclosed Subject and Post facts. A package
  // takedown prevents delivery and never turns hidden text into a public backlink.
  const target = { subjectId: input.subjectId, context: GLOBAL_CONTEXT };
  if (!(await canReadVideoTarget(deps, actor, target, deadline))) return { items: [], nextCursor: null };
  const page = await readVideoPostAppearances(deps, actor, input.subjectId, input.cursor, deadline);
  if (!(await canReadVideoTarget(deps, actor, target, deadline))) return { items: [], nextCursor: null };
  return { items: page.items, nextCursor: page.next };
}

export async function resolveVideo(
  deps: VideoDependencies,
  actor: Actor,
  input: VideoRequest['resolve'],
  deadline: number,
) {
  const page = await resolvePage(deps, actor, input, deadline, 'full');
  if (
    actor.kind === 'account' &&
    page.sources.some((s) => s.chapterPreview) &&
    !(await showVideoPosters(deps, actor, deadline))
  ) {
    for (const source of page.sources) delete source.chapterPreview;
  }
  return page;
}

async function resolvePage(
  deps: VideoDependencies,
  actor: Actor,
  input: VideoRequest['resolve'],
  deadline: number,
  mode: 'full' | 'poster' | 'duration',
): Promise<VideoResolution> {
  checkTarget(input);
  if (input.post && !(await canReadVideoPost(deps, actor, input, deadline))) return empty(true);
  const point = targetPoint(input);
  // The first page is the sole source of external actions for Web and agents.
  // Poster batches, later pages and immutable package citations need no URLs.
  const external = mode === 'full' && !input.cursor && !input.reference.packageRevisionId;
  const admitted = external
    ? await readVideoTarget(deps, actor, { ...point, spoilerLevel: input.spoilerLevel ?? 0 }, deadline)
    : await canReadVideoTarget(deps, actor, point, deadline);
  if (!admitted) return empty(true);
  const { sourceId, timelineId, startMs } = input.reference;
  const watch =
    admitted === true
      ? []
      : videoDestinations(admitted.watch).flatMap(({ source, statement }) => {
          if (sourceId && statement.statementId !== sourceId) return [];
          if (timelineId && statement.timelineId !== timelineId) return [];
          if (startMs !== undefined && source.provider !== 'youtube') return [];
          return [statement];
        });
  const subject = point.subjectId;
  const before = await read(deps.pool, deadline, (db) => policy(db, subject));
  if (before.work_suspended) return empty(true);
  // A closed hosted gate must leave independently admitted catalogue sources available.
  if (actor.kind !== 'account' || (mode === 'full' && !(await canVideo(deps, actor, 'video:view', deadline))))
    return { ...empty(false), watch };
  const index = mode === 'full' && input.use === 'watch' && input.reference.endMs === undefined;
  const scope = targetScope(input, deps.territoryHint);
  const boundary = input.cursor ? destination<Page>(deps, actor, scope, input.cursor) : undefined;
  const location = { subject, context: input.context, realm: input.realmId ?? zero };
  const page = { ...location, before_id: boundary?.id ?? first };
  const { generation, records } = await read(deps.pool, deadline, async (db) => {
    const generation = await epoch(db, subject);
    if (boundary && boundary.epoch !== generation) throw new ProblemError('stale_cursor');
    const records = (await query<Release>(db)(choicesFor(input), page)).rows;
    if (boundary || sourceId) return { generation, records };
    // A long schedule must never push today's selected release behind a
    // continuation. At most two featured rows can precede the ordinary page.
    const selected = (await query<Release>(db)(currentFeatured, { ...location, at: deps.clock().toISOString() })).rows;
    const { packageRevisionId } = input.reference;
    const leaders = selected.filter(
      (p) =>
        (!timelineId || p.timeline_id === timelineId) && (!packageRevisionId || p.package_id === packageRevisionId),
    );
    return { generation, records: [...leaders, ...records] };
  });
  const scanned = records.slice(0, 12);
  const permitted = new Set<Release['audience']>();
  for (const audience of new Set(scanned.map((p) => p.audience))) {
    if (await canReadVideoTarget(deps, actor, { ...point, audience }, deadline)) permitted.add(audience);
  }
  return read(deps.pool, deadline, async (db) => {
    const current = await policy(db, subject);
    if (current.generation !== generation || before.generation !== generation)
      throw new ProblemError('partition_unavailable');
    if (current.work_suspended || current.work_revision !== before.work_revision) return empty(true);
    // Keep this window fixed. A withdrawal during the audience checks must
    // not consume a later release for an audience we never examined.
    const keys = scanned.filter((p) => permitted.has(p.audience)).map((p) => p.id);
    const fresh = keys.length ? (await query<Release>(db)(choicesFor(input, keys), page)).rows : [];
    const eligible = fresh.filter(
      (p) => permitted.has(p.audience) && releaseState(p, deps.clock().getTime()) === 'active',
    );
    const ids = [...new Set(eligible.map((p) => p.package_id))];
    const loaded = ids.length ? (await query<Candidate>(db)(candidates, { ids })).rows : [];
    const packages = new Map(loaded.map((s) => [s.id, s]));
    await requireServingHomes(
      db,
      ids.filter((id) => !packages.has(id)),
    );
    const controls = loaded.length ? await readDirectory(db, loaded) : undefined;
    const people = [...new Set(loaded.flatMap((s) => (s.owner_id && !s.gallery_purpose ? [s.owner_id] : [])))];
    const owners = people.length ? await activeContentActors(db, people) : new Set<string>();
    const sources: VideoResolution['sources'] = [];
    for (const p of eligible) {
      const s = packages.get(p.package_id);
      if (
        !s ||
        (!s.gallery_purpose && (!s.owner_id || !owners.has(s.owner_id))) ||
        controls?.get(s.id)?.suspended !== false ||
        !fitsTarget(s, input) ||
        s.timeline_id !== p.timeline_id ||
        !videoTerritoryMatches(s.draft.rights.territories, deps.territoryHint) ||
        !rightsCurrent(s, deps.clock().getTime())
      )
        continue;
      const poster = mode !== 'duration' && s.plan!.tracks.find((t) => t.kind === 'poster');
      const { cursor: _cursor, spoilerLevel: _spoilerLevel, ...target } = input;
      const selection = { ...target, publicationId: p.id, revision: p.revision };
      const imageBase = (kind: 'poster' | 'chapters') =>
        address(deps, actor, {
          kind,
          selection,
          packageId: s.id,
          workRevision: current.work_revision,
          workEpoch: generation,
          epoch: s.epoch,
        }).baseUrl;
      const sheet = index && chapterSheet(s.plan!);
      const posterUrl = poster
        ? imageBase('poster') + videoPartName({ trackId: poster.id, kind: 'poster', index: 1 })
        : undefined;
      sources.push({
        ...(index && s.plan!.chapters ? { chapters: s.plan!.chapters } : {}),
        ...(sheet ? { chapterPreview: { ...sheet, baseUrl: imageBase('chapters') } } : {}),
        ...(posterUrl ? { posterUrl } : {}),
        publicationId: p.id,
        revision: p.revision,
        subjectId: subject,
        timelineId: p.timeline_id,
        packageRevisionId: s.id,
        featured: p.featured,
        durationMs: s.plan!.durationMs,
        tracks: visibleTracks(s),
        label: s.draft.title,
      });
      if (mode !== 'full') break;
    }
    const last = scanned.at(-1);
    return {
      sources,
      watch,
      blocked: false,
      nextCursor:
        records.length > 12 && last ? continuation(deps, actor, scope, { id: last.id, epoch: generation }) : null,
    };
  });
}

/** Return the first eligible choice per disclosed occurrence in caller order.
 * A partial page is not definitive absence. A list never starts a playback session. */
export async function videoSummaries(
  deps: VideoDependencies,
  actor: AccountActor,
  input: VideoRequest['summaries'],
  deadline: number,
): Promise<VideoResponse['summaries']> {
  await requireHostedMedia(deps, actor, 'video:view', deadline);
  const mode = (await showVideoPosters(deps, actor, deadline)) ? 'poster' : 'duration';
  const items: VideoResponse['summaries']['items'] = [];
  const one = async (target: VideoTarget) => {
    const { sources, nextCursor } = await resolvePage(deps, actor, target, deadline, mode);
    const first = sources[0];
    if (!first) return { summary: null, nextCursor };
    const {
      tracks: _tracks,
      label: _label,
      featured: _featured,
      chapters: _chapters,
      chapterPreview: _sheet,
      ...summary
    } = first;
    return { summary, nextCursor: null };
  };
  // Do not let a rail of eight items occupy eight sets of Access connections.
  for (let i = 0; i < input.targets.length; i += 2) {
    items.push(...(await Promise.all(input.targets.slice(i, i + 2).map(one))));
  }
  return { items };
}
