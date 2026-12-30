import { MUSIC_PAGE_SIZE, type MusicRequest, type MusicResponse } from '@rezics/operations/music';
import { limit, orderBy, sql, where } from 'reylo';
import type { CommandTransaction } from '../../command/command.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccountActor } from '../../request/access.ts';
import { fetchChunk, recordDownload } from '../files/objects.ts';
import { independentContributor, requireHostedMedia } from '../video/authority.ts';
import { epoch, query, read, videoCoverage } from '../video/database.ts';
import { continuation, destination } from '../video/locator.ts';
import { invalid, missing, route, type RequestContext, type VideoDependencies } from '../video/model.ts';
import { readMusic } from './authority.ts';
import { changeMusic } from './commands.ts';
import { getSubmission, present, presentRelease, readChunks, type Submission } from './database.ts';
import list from './list.sql';
import resolve from './resolve.sql';

async function queue(
  deps: VideoDependencies,
  actor: AccountActor,
  input: MusicRequest['list'],
  deadline: number,
): Promise<MusicResponse['list']> {
  const mine = input.queue === 'mine',
    review = input.queue === 'review';
  await requireHostedMedia(deps, actor, mine ? 'music:upload' : review ? 'music:review' : 'music:view', deadline);
  const scope = 'music/' + input.queue;
  const boundary = input.cursor
    ? destination<{ before: string; generation: string }>(deps, actor, scope, input.cursor)
    : undefined;
  const filter = mine
    ? sql`${list.$owner_id}=${actor.accountId}::uuid`
    : review
      ? sql`${list.$state}='pending'`
      : sql`${list.$state}='published'`;
  const page = list.extend(where`${filter}`, orderBy`${list.$id} DESC`, limit(MUSIC_PAGE_SIZE + 1));
  async function scan(db: CommandTransaction) {
    const generation = mine ? String(await epoch(db, actor.accountId)) : await videoCoverage(db);
    if (boundary && boundary.generation !== generation) throw new ProblemError('stale_cursor');
    const rows = (
      await query<Submission>(db)(page, {
        before_id: boundary?.before ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      })
    ).rows;
    const entries = rows.slice(0, MUSIC_PAGE_SIZE);
    // A page may be sparse. Cursor progress is over inspected rows, including inaccessible ones.
    const next =
      rows.length > MUSIC_PAGE_SIZE
        ? continuation(deps, actor, scope, { before: entries.at(-1)!.id, generation })
        : null;
    return { entries, next };
  }
  // Owners retain a path to remove a file even after the catalogue entry disappears.
  if (mine)
    return read(deps.pool, deadline, async (db) => {
      const { entries, next } = await scan(db);
      return { items: entries.map(present), next };
    });
  return readMusic(deps, actor, deadline, async (db, select) => {
    const { entries, next } = await scan(db);
    const candidates = entries.filter((item) => !review || independentContributor(actor, item));
    const visible = await select(candidates);
    return { items: candidates.filter((item) => visible.has(item)).map(present), next };
  });
}

async function resolveReleases(
  deps: VideoDependencies,
  actor: AccountActor,
  input: MusicRequest['resolve'],
  deadline: number,
): Promise<MusicResponse['resolve']> {
  await requireHostedMedia(deps, actor, 'music:view', deadline);
  const { recordingIds: recordings = [], versionIds: versions = [] } = input;
  const ids = [...recordings, ...versions];
  if (!ids.length || ids.length > MUSIC_PAGE_SIZE) invalid();
  for (const id of ids) route(id);
  return readMusic(deps, actor, deadline, async (db, select) => {
    await videoCoverage(db);
    const rows = (await query<Submission>(db)(resolve, { recordings, versions })).rows;
    const candidates = [...new Map(rows.map((row) => [row.id, row])).values()];
    const visible = await select(candidates);
    return { items: candidates.filter((row) => visible.has(row)).map(presentRelease) };
  });
}

async function readAudio(
  deps: VideoDependencies,
  actor: AccountActor,
  { id, index, preview }: MusicRequest['read'],
  deadline: number,
): Promise<MusicResponse['read']> {
  async function admitted() {
    await requireHostedMedia(deps, actor, preview ? 'music:review' : 'music:view', deadline);
    return readMusic(deps, actor, deadline, async (db, select) => {
      const item = await getSubmission(db, id);
      if (preview ? item.state !== 'pending' || !independentContributor(actor, item) : item.state !== 'published')
        missing();
      if (index >= item.next_index || !(await select([item])).has(item)) missing();
      const chunk = (await readChunks(db, id, index, 1))[0];
      if (!chunk || chunk.part_index !== index) missing();
      return { chunk, sha256: item.draft.sha256 };
    });
  }
  const { chunk, sha256 } = await admitted();
  const bytes = await fetchChunk(deps.fileStore, chunk);
  if ((await admitted()).chunk.id !== chunk.id) missing();
  await recordDownload(deps.pool, 'music', id, bytes.byteLength, deadline);
  return { index, sha256, base64: Buffer.from(bytes).toString('base64') };
}

export function runMusicOperation<K extends keyof MusicRequest>(
  deps: VideoDependencies,
  actor: AccountActor,
  verb: K,
  input: MusicRequest[K],
  context: RequestContext,
): Promise<MusicResponse[K]> {
  const operations: { [V in keyof MusicRequest]: (body: MusicRequest[V]) => Promise<MusicResponse[V]> } = {
    list: (body) => queue(deps, actor, body, context.deadline),
    read: (body) => readAudio(deps, actor, body, context.deadline),
    resolve: (body) => resolveReleases(deps, actor, body, context.deadline),
    create: (input) => changeMusic(deps, actor, { op: 'create', input }, context),
    upload: (input) => changeMusic(deps, actor, { op: 'upload', input }, context),
    submit: (input) => changeMusic(deps, actor, { op: 'submit', input }, context),
    review: (input) => changeMusic(deps, actor, { op: 'review', input }, context),
    withdraw: (input) => changeMusic(deps, actor, { op: 'withdraw', input }, context),
  };
  return operations[verb](input);
}
