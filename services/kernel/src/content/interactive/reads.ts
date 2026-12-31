import type {
  InteractiveAdmission,
  InteractiveLaunch,
  InteractiveRequest,
  InteractiveCoverRequest,
  InteractiveCover,
} from '@rezics/operations/interactive-post';
import type { CommandTransaction } from '../../command/command.ts';
import type { AccountActor } from '../../request/access.ts';
import { readPostMetadata, type NativePostMetadata, type RetainContentRead } from '../reads.ts';
import { withTime } from '../video/authority.ts';
import { query, read } from '../video/database.ts';
import { missing, route } from '../video/model.ts';
import { prepareDestination, type Dependencies } from './authority.ts';
import { authorGates, prepareInteractiveGates, requireInteractiveGates } from './gates.ts';
import { interactiveStatus, interactiveUploads, peekInteractivePackage, readInteractiveSource } from './objects.ts';
import { inspect, listSubmissions, readSelection, roleGates, type Submission } from './submissions.ts';
import cover from './cover.sql';
import playback from './playback.sql';
import preview from './preview.sql';

export type Read = 'list' | 'inspect' | 'source' | 'status' | 'uploads' | 'admission' | 'cover';
type Requests = InteractiveRequest & { admission: InteractiveLaunch; cover: InteractiveCoverRequest };
export type Selection = { [K in Read]: { op: K; input: Requests[K] } }[Read];
type Runtime = {
  package_version_id: string;
  output_key: string;
  output_bytes: number;
  output_sha256: string;
  script_hashes: string[];
  style_hashes: string[];
};
function descriptor(row: Runtime | undefined): InteractiveAdmission {
  if (!row) missing();
  return {
    packageVersionId: row.package_version_id,
    key: row.output_key,
    byteCount: row.output_bytes,
    sha256: row.output_sha256,
    scriptHashes: row.script_hashes,
    styleHashes: row.style_hashes,
  };
}
async function privateRuntime(db: CommandTransaction, id: string, owner: string) {
  return descriptor((await query<Runtime>(db)(preview, { route: route(id), id, owner })).rows[0]);
}
function reviewable(row: Submission) {
  if (!['pending', 'approved', 'published'].includes(row.state)) missing();
  return row;
}

async function launch(deps: Dependencies, actor: AccountActor, input: InteractiveLaunch, deadline: number) {
  if (input.purpose === 'review')
    return readSelection(
      deps,
      actor,
      'reviewer',
      input.approvalId,
      deadline,
      false,
      (row, db) => privateRuntime(db, reviewable(row).package_version_id, row.author_id),
      true,
    );
  if (input.purpose === 'author') {
    const id = input.packageVersionId;
    const row = await peekInteractivePackage(deps, id, deadline);
    if (row.ownerId !== actor.accountId || row.state !== 'sealed') missing();
    const current = row.postId
      ? (await readPostMetadata(deps, row.threadId, row.postId, { actor, deadline })).value
      : null;
    if (row.postId && (!current?.interactivePilot || current.authorId !== actor.accountId)) missing();
    return withTime(deps, deadline, undefined, async (time) => {
      const gate = await prepareInteractiveGates(deps, actor, [...authorGates, 'interactive_post_run'], deadline, time);
      const target = await prepareDestination(
        deps,
        actor,
        current
          ? { kind: 'edit', threadId: row.threadId, postId: current.id, baseRevisionId: current.revisionId }
          : row.target,
        deadline,
        time,
      );
      return read(deps.pool, deadline, async (db) => {
        await gate(db);
        await target(db);
        return privateRuntime(db, id, actor.accountId);
      });
    });
  }
  // Retain the ordinary reader through the last exact binding and run check.
  // Historical access and saved draft access never substitute for a live head.
  const { threadId, postId, revisionId } = input;
  let close: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
  const match = (value: NativePostMetadata | null) =>
    value?.interactivePilot &&
    value.id === postId &&
    value.threadId === threadId &&
    value.revisionId === revisionId &&
    value.visibility === 'published';
  const first = await readPostMetadata(deps, threadId, postId, { actor, deadline }, undefined, (finish) => {
    close = finish;
  });
  if (!match(first.value) || !close) missing();
  const finish = close;
  return withTime(deps, deadline, undefined, async (time) => {
    const gate = await prepareInteractiveGates(
      deps,
      actor,
      ['interactive_post_read', 'interactive_post_run'],
      deadline,
      time,
    );
    let binding: Runtime | undefined;
    const final = await finish(async (db) => {
      await gate(db);
      binding = (
        await query<Runtime>(db)(playback, {
          route: route(threadId),
          thread: threadId,
          post: postId,
          revision: revisionId,
        })
      ).rows[0];
    });
    if (!match(final.value)) missing();
    return descriptor(binding);
  });
}

async function ownedSource(deps: Dependencies, actor: AccountActor, id: string, deadline: number) {
  const version = await peekInteractivePackage(deps, id, deadline);
  if (version.ownerId !== actor.accountId) missing();
  if (version.postId) {
    const current = (await readPostMetadata(deps, version.threadId, version.postId, { actor, deadline })).value;
    if (!current?.interactivePilot || current.authorId !== actor.accountId) missing();
  }
}

export async function readInteractive(
  deps: Dependencies,
  actor: AccountActor,
  { op, input }: Selection,
  deadline: number,
) {
  const role =
    op === 'cover'
      ? 'reviewer'
      : op === 'inspect' || op === 'list'
        ? input.role
        : op === 'admission' || op === 'source'
          ? input.purpose === 'review'
            ? 'reviewer'
            : input.purpose
          : 'author';
  const gates = role === 'read' ? ['interactive_post_read' as const] : roleGates(role);
  const guard = () =>
    withTime(deps, deadline, undefined, (time) =>
      requireInteractiveGates(
        deps,
        actor,
        op === 'admission' ? [...gates, 'interactive_post_run'] : gates,
        deadline,
        time,
      ),
    );
  await guard();
  switch (op) {
    case 'cover':
      return readSelection(deps, actor, 'reviewer', input.approvalId, deadline, false, async (row, db) => {
        if (!row.cover_image_id || input.expectedVersion !== row.version) missing();
        const image = (
          await query<InteractiveCover>(db)(cover, { route: route(row.approval_id), approval: row.approval_id })
        ).rows[0];
        return image ?? missing();
      });
    case 'admission':
      return launch(deps, actor, input, deadline);
    case 'list':
      return listSubmissions(deps, actor, input, deadline);
    case 'inspect':
      return readSelection(deps, actor, input.role, input.approvalId, deadline, true, (row) =>
        inspect(row, input.role),
      );
    case 'source': {
      const select =
        input.purpose === 'review'
          ? () => readSelection(deps, actor, 'reviewer', input.approvalId, deadline, false, reviewable)
          : null;
      const selected = select ? await select() : null;
      const id = input.purpose === 'author' ? input.packageVersionId : selected!.package_version_id;
      if (!select) await ownedSource(deps, actor, id, deadline);
      const part = await readInteractiveSource(deps, selected?.author_id ?? actor.accountId, id, input.index, deadline);
      if (select) {
        const final = await select();
        if (final.package_version_id !== id || final.version !== selected!.version) missing();
      } else {
        await ownedSource(deps, actor, id, deadline);
        await guard();
      }
      return part;
    }
    case 'status': {
      const value = await interactiveStatus(deps, actor.accountId, input.packageVersionId, deadline);
      await guard();
      return value;
    }
    case 'uploads': {
      const value = await interactiveUploads(deps, actor, input.cursor, deadline);
      await guard();
      return value;
    }
  }
}
