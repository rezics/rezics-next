import type { InteractiveResponse } from '@rezics/operations/interactive-post';
import type { InteractiveWebManifest } from '@rezics/interactive-web';
import { ProblemError } from '../../../http/problem-error.ts';
import type { AccountActor } from '../../../request/access.ts';
import { routeOf } from '../../../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../../../tokens/list-cursor.ts';
import type { KeyRing } from '../../../tokens/seal.ts';
import { recordDownload } from '../../files/objects.ts';
import { hostedViewerKey } from '../../hosted-catalogue-subject-cursor.ts';
import { epoch, query, read, videoCoverage } from '../../video/database.ts';
import { missing, route } from '../../video/model.ts';
import { fetchPart } from './store.ts';
import { getPackage, readParts, upload, type ObjectDependencies, type Package } from './model.ts';
import manifest from './manifest.sql';
import uploads from './uploads.sql';

/** Internal lookup for the command owner. The caller authorizes access before
 * projecting any fields, especially the private opening key. */
export function peekInteractivePackage(deps: ObjectDependencies, id: string, deadline: number) {
  return read(deps.pool, deadline, async (db) => {
    await epoch(db, id);
    const row = await getPackage(db, id);
    return { ...upload(row), ownerId: row.owner_id, postId: row.post_id };
  });
}

export function interactiveStatus(deps: ObjectDependencies, owner: string, id: string, deadline: number) {
  return read(deps.pool, deadline, async (db) => {
    await epoch(db, id);
    return upload(await getPackage(db, id, owner));
  });
}

export async function interactiveUploads(
  deps: ObjectDependencies & { clock: () => Date; tokens: KeyRing },
  actor: AccountActor,
  cursor: string | undefined,
  deadline: number,
): Promise<InteractiveResponse['uploads']> {
  const owner = actor.accountId;
  const binding = {
    route: 'interactive_post.uploads',
    viewer: owner,
    query: { authority: hostedViewerKey({ actor, deadline }) },
  };
  let before = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  let generation: string | undefined;
  if (cursor !== undefined) {
    const position = await decodeListCursor(deps.tokens, binding, cursor, deps.clock());
    if (!position.ok || position.epoch !== 1 || position.after.length !== 2) throw new ProblemError('invalid_cursor');
    const [id, stamp] = position.after;
    if (typeof id !== 'string' || routeOf(id) === null || typeof stamp !== 'string')
      throw new ProblemError('invalid_cursor');
    before = id;
    generation = stamp;
  }
  const page = await read(deps.pool, deadline, async (db) => {
    const stamp = await videoCoverage(db);
    if (generation !== undefined && generation !== stamp) throw new ProblemError('stale_cursor');
    const { rows } = await query<Package & { current_upload: boolean }>(db)(uploads, { owner, before });
    // An abandoned upload may be past expiry while the reaper catches up.
    // Always seek after the examined prefix, including an empty visible page.
    const items = rows
      .slice(0, 24)
      .filter((row) => row.current_upload)
      .map(upload);
    return { items, last: rows.length > 24 ? rows[23]!.package_version_id : null, stamp };
  });
  const next = page.last
    ? await encodeListCursor(deps.tokens, binding, { epoch: 1, after: [page.last, page.stamp] }, deps.clock())
    : null;
  return { items: page.items, next };
}

export function readInteractiveManifest(deps: ObjectDependencies, owner: string, id: string, deadline: number) {
  return read(deps.pool, deadline, async (db) => {
    await epoch(db, id);
    const result = await query<{ manifest: InteractiveWebManifest }>(db)(manifest, { id, route: route(id), owner });
    return result.rows[0]?.manifest ?? missing();
  });
}

export async function readInteractiveSource(
  deps: ObjectDependencies,
  owner: string,
  id: string,
  index: number,
  deadline: number,
): Promise<InteractiveResponse['source']> {
  const selected = () =>
    read(deps.pool, deadline, async (db) => {
      await epoch(db, id);
      const row = await getPackage(db, id, owner);
      if (row.state !== 'sealed' || !Number.isInteger(index) || index < 0 || index >= row.next_index) missing();
      return (await readParts(db, row, index, 1))[0]!;
    });
  const part = await selected();
  const bytes = await fetchPart(deps, part, deadline);
  if ((await selected()).object_id !== part.object_id) missing();
  await recordDownload(deps.pool, 'post', id, bytes.byteLength, deadline);
  return { index, sha256: part.sha256, base64: Buffer.from(bytes).toString('base64') };
}
