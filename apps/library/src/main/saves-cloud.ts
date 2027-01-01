import {
  readApplicationData,
  beginPrivateFile,
  completePrivateFile,
  createKernelClient,
  deletePrivateFile,
  downloadPrivateFileChunk,
  listPrivateFiles,
  PrivateFileError,
  uploadPrivateFileChunk,
  type PrivateFileInput,
  type PrivateFileSnapshot,
} from '@rezics/client';
import {
  cloudWorldId,
  decodeCloudSave,
  encodeCloudSave,
  localSaveChanged,
  nativeSaveScope,
  LocalSaveProblem,
} from '@rezics/launcher-core';
import type { MinecraftWorld, Snapshot } from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { lstat, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  privateSaveKind,
  trashProjection,
  type CloudApi,
  type SaveInventory,
  type SaveReview,
  type StoredSave,
} from '../shared/saves-cloud';
import type { CloudContext } from './cloud-context';
import { lookupProfile } from './profile-bindings';
import { text } from './rpc-values';
import {
  cacheDirectory,
  cleanDownloads,
  digest,
  measure,
  partialName,
  receiveSave,
  SaveProblem,
  sendReviewedChunks,
  staging,
} from './save-transfer';

const read = ['private_file:read'];
const write = [...read, 'private_file:write'];
const changed = 'The account, game link or backup changed. Refresh and review the copy again.';

function safeError(error: unknown) {
  if (error instanceof SaveProblem || error instanceof LocalSaveProblem) return error;
  if (error instanceof PrivateFileError) {
    if ([401, 403].includes(error.status))
      return new Error('Review this device’s private file permissions and sign in again.');
    if (error.status === 413)
      return new Error('This backup exceeds private storage limits. Review the available space.');
    if (error.status === 429) return new Error('Private storage is busy. Wait a moment, then review and resume.');
    if (error.status === 422) return new Error('Backup integrity check failed. Review the source and retry.');
    if ([404, 409, 410].includes(error.status)) return new Error(changed);
  }
  return new Error(
    'Private backup unavailable or interrupted. Check the connection and local storage, then review and retry.',
  );
}

// The same managed build has a deterministic instance id on every PC. Keep a
// separate opaque source label in this account's local transfer directory.
async function deviceLabel(cache: string) {
  const path = join(cache, 'device-label');
  const id = digest(randomUUID()).slice(0, 12);
  try {
    await writeFile(path, id, { flag: 'wx', mode: 0o600 });
    return id;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  const info = await lstat(path);
  if (info.isFile() && info.size === 12 && info.nlink === 1) {
    const value = await readFile(path, 'utf8');
    if (/^[0-9a-f]{12}$/u.test(value)) return value;
  }
  throw new SaveProblem('This device’s save label is unavailable.');
}

export function describeSaves(
  snapshots: PrivateFileSnapshot[],
  worlds: MinecraftWorld[],
  local: Snapshot[],
): StoredSave[] {
  const names = new Map(worlds.map(({ id }) => [cloudWorldId(id), id]));
  for (const { selection } of local) if (selection) names.set(cloudWorldId(selection.id), selection.id);
  const complete = snapshots.filter((s) => s.state === 'complete');
  const parents = new Set(complete.map((s) => s.parentId));
  // Count descendants once per branch, including after a parent was retired.
  // An ancestor shared by all visible tips must collect every tip for that world.
  const tips = complete.filter((s) => !parents.has(s.snapshotId));
  const counts = new Map<string | null, number>();
  const digests = new Map<string | null, Set<string>>();
  const descendants = new Map<string, number>();
  const common = new Map<string | null, number>();
  for (const tip of tips) {
    counts.set(tip.worldId, (counts.get(tip.worldId) ?? 0) + 1);
    const versions = digests.get(tip.worldId) ?? new Set<string>();
    versions.add(tip.sha256);
    digests.set(tip.worldId, versions);
    descendants.set(tip.snapshotId, 1);
  }
  for (const s of complete.toSorted((a, b) => b.generation - a.generation)) {
    const n = descendants.get(s.snapshotId) ?? 0;
    if (n === counts.get(s.worldId) && !common.has(s.worldId)) common.set(s.worldId, s.generation);
    if (s.parentId) descendants.set(s.parentId, (descendants.get(s.parentId) ?? 0) + n);
  }
  return snapshots.map((s) => {
    const worldName = s.worldId && names.get(s.worldId);
    const diverged = s.state === 'complete' && !parents.has(s.snapshotId) && (digests.get(s.worldId)?.size ?? 0) > 1;
    const ancestor = common.get(s.worldId);
    return {
      ...s,
      ...(worldName && { worldName }),
      diverged,
      ...(diverged && ancestor && { commonGeneration: ancestor }),
    };
  });
}

function scopeOf(profileId: string, kind: PrivateFileInput['kind'], local: Snapshot) {
  if ((kind === 'minecraft-world') !== Boolean(local.selection)) throw new SaveProblem(changed);
  return { profileId, kind, worldId: local.selection ? cloudWorldId(local.selection.id) : null };
}

function revision(remote: PrivateFileSnapshot[], worldId: string | null) {
  return digest(
    JSON.stringify(
      remote
        .filter((s) => s.worldId === worldId)
        .toSorted((a, b) => b.generation - a.generation)
        .map((s) => [s.nativeScope, s.snapshotId, s.state, s.nextChunk, s.generation, s.parentId, s.sha256, s.bytes]),
    ),
  );
}

type Pending = {
  instanceId: string;
  accountId: string;
  signal: AbortSignal;
  review: SaveReview;
  revision: string;
  profileVersion: string | undefined;
  kind: PrivateFileInput['kind'];
  folderRevision: string | undefined;
  hashes: string[];
};

export function createCloud(
  ctx: Pick<CloudContext, 'authorize' | 'dataDir' | 'catalogUrl' | 'core' | 'tasks'>,
  fetcher: typeof fetch = fetch,
) {
  let pending: Pending | undefined;
  let working = false;
  const origin = ctx.catalogUrl.replace(/\/+$/u, '').replace(/\/v1$/u, '');

  async function connection(instanceId: string, writable: boolean, expected?: string) {
    text(instanceId);
    const scopes = writable ? write : read;
    const { accountId, signal } = await ctx.authorize(scopes).catch(() => {
      throw new SaveProblem(
        writable
          ? 'Approve private file read and write access on this device before changing cloud copies.'
          : 'Approve private file read access on this device to view cloud backups.',
      );
    });
    const binding = await lookupProfile(ctx.dataDir, ctx.catalogUrl, accountId, instanceId);
    if (!binding) throw new SaveProblem('Link this installation to a portable profile before transferring backups.');
    const profileId = binding;
    if (expected !== undefined && profileId !== expected) throw new SaveProblem(changed);
    const game = (await ctx.core.listInstances()).find((i) => i.id === instanceId);
    const kind = game && privateSaveKind(game);
    if (!game || !kind) throw new SaveProblem('Choose an installation with portable saves.');
    signal.throwIfAborted();
    const nativeScope = nativeSaveScope(game.openSource);
    const cache = await cacheDirectory(ctx.dataDir, JSON.stringify([origin, accountId]));
    async function check() {
      if (profileId !== (await lookupProfile(ctx.dataDir, ctx.catalogUrl, accountId, instanceId)))
        throw new SaveProblem(changed);
      signal.throwIfAborted();
    }
    async function client() {
      signal.throwIfAborted();
      const auth = await ctx.authorize(scopes);
      await check();
      if (auth.accountId !== accountId) throw new SaveProblem(changed);
      return createKernelClient(origin, { fetch: auth.signedFetch(fetcher) });
    }
    async function profileVersion() {
      const auth = await ctx.authorize(['app_data:read']).catch(() => {
        throw new SaveProblem(
          'Approve Launcher data read access so this device can check the game profile before upload.',
        );
      });
      if (auth.accountId !== accountId) throw new SaveProblem(changed);
      const remote = await readApplicationData(
        createKernelClient(origin, { fetch: auth.signedFetch(fetcher) }),
        accountId,
        { kind: 'profile', id: profileId },
        auth.signal,
      );
      if (
        !remote.value ||
        remote.value.kind !== game!.kind ||
        (remote.value.subjectId &&
          game!.subjectId &&
          remote.value.subjectId.toLowerCase() !== game!.subjectId.toLowerCase())
      )
        throw new SaveProblem('Review this installation in Game profiles before uploading a backup.');
      return remote.generation + '/' + remote.revision;
    }
    async function list(request: AbortSignal) {
      const all = await listPrivateFiles(await client(), accountId, request);
      request.throwIfAborted();
      if (!working) await cleanDownloads(cache, all.snapshots);
      const snapshots = all.snapshots.filter((s) => s.profileId === profileId && s.kind === kind);
      return { ...all, snapshots };
    }
    async function inventory() {
      const [all, history, worlds] = await Promise.all([
        list(signal),
        kind === 'local-save'
          ? ctx.core.localCloudHistory(instanceId)
          : ctx.core.listSnapshots(instanceId).then((snapshots) => ({ snapshots, folder: undefined, excluded: 0 })),
        kind === 'minecraft-world' ? ctx.core.listMinecraftWorlds(instanceId).catch(() => []) : Promise.resolve([]),
      ]);
      const local = history.snapshots.filter((s) =>
        kind === 'minecraft-world' ? Boolean(s.minecraft && s.selection) : !s.minecraft && !s.selection,
      );
      await check();
      const { snapshots, ...usage } = all;
      const data: SaveInventory = {
        profileId,
        ...(history.folder && { folder: history.folder.path, excluded: history.excluded }),
        ...usage,
        local,
        worlds,
        remote: [
          ...describeSaves(
            snapshots.filter((s) => s.nativeScope === nativeScope),
            worlds,
            local,
          ),
          ...snapshots
            .filter((s) => s.nativeScope !== nativeScope)
            .map((s) => ({ ...s, diverged: false, incompatible: true })),
        ],
      };
      return { data, folderRevision: history.folder?.revision };
    }
    async function bundleFor(dir: string, local: Snapshot, revision: string | undefined, request: AbortSignal) {
      const scope = { ...scopeOf(profileId, kind!, local), nativeScope };
      if (kind === 'local-save' && !revision) throw new SaveProblem(localSaveChanged);
      const folder = revision
        ? await ctx.core.exportLocalCloudSnapshot(instanceId, local.id, dir, revision, request)
        : await ctx.core.exportSnapshot(instanceId, local.id, dir);
      return encodeCloudSave(folder, scope, request);
    }
    return {
      game,
      nativeScope,
      signal,
      accountId,
      kind,
      profileVersion,
      check,
      client,
      cache,
      list,
      inventory,
      bundleFor,
    };
  }

  const handlers: CloudApi = {
    async listCloudSaves(instanceId) {
      try {
        const session = await connection(instanceId, false);
        return (await session.inventory()).data;
      } catch (error) {
        throw safeError(error);
      }
    },
    async previewCloudSave(instanceId, profileId, action, id) {
      pending = undefined;
      try {
        text(id);
        text(profileId);
        if (!['upload', 'download', 'delete'].includes(action)) throw new SaveProblem(changed);
        const session = await connection(instanceId, action !== 'download', profileId);
        const { signal, accountId, kind } = session;
        const { data, folderRevision } = await session.inventory();
        const { remote, local, chargedBytes, reservedBytes, quotaBytes, folder } = data;
        if (kind === 'local-save' && action !== 'delete' && !folderRevision) throw new SaveProblem(localSaveChanged);
        const ticket = randomUUID();
        let review: SaveReview;
        let hashes: string[] = [];
        let worldId: string | null;
        if (action === 'upload') {
          const source = local.find((item) => item.id === id);
          if (!source) throw new SaveProblem(kind === 'local-save' ? localSaveChanged : 'Choose an eligible backup.');
          if (source.bytes > 2 * 1024 ** 3) throw new SaveProblem('Choose a backup smaller than 2 GiB.');
          worldId = scopeOf(profileId, kind, source).worldId;
          const result = await ctx.tasks.run({ kind: 'backup', instanceId, signal }, (control) =>
            staging(session.cache, async (dir) => {
              const bundle = await session.bundleFor(dir, source, folderRevision, control.signal);
              const measured = await measure(bundle.content());
              return { roots: bundle.roots, files: bundle.files, ...measured };
            }),
          );
          hashes = result.hashes;
          const same = remote.filter((s) => s.worldId === worldId && !s.incompatible);
          const parents = same.filter((s) => s.state === 'complete');
          const matching = [...parents, ...same].find((s) => s.sha256 === result.sha256 && s.bytes === result.bytes);
          if (!matching && data.quotaFiles !== null && data.usedFiles + data.reservedFiles >= data.quotaFiles)
            throw new SaveProblem(
              'No backup slots left. Review Account storage below. Pending uploads and Trash still occupy slots.',
            );
          if (!matching && quotaBytes !== null && chargedBytes + reservedBytes + result.bytes > quotaBytes) {
            throw new SaveProblem('There is not enough space. Choose a smaller backup. Trash still reserves space.');
          }
          review = {
            action,
            ticket,
            profileId,
            local: source,
            ...(folder && { folder, files: result.files }),
            roots: result.roots,
            bytes: result.bytes,
            sha256: result.sha256,
            parents,
            ...(matching && { matching }),
          };
        } else {
          const target = remote.find((s) => s.snapshotId === id);
          if (!target || (action === 'download' && target.state !== 'complete')) throw new SaveProblem(changed);
          if (action === 'download' && target.incompatible)
            throw new SaveProblem(
              'This backup requires a different release or save format. Both copies are unchanged.',
            );
          worldId = target.worldId;
          review =
            action === 'download'
              ? { action, ticket, profileId, remote: target, ...(folder && { folder }) }
              : { action, ticket, profileId, remote: target, after: trashProjection(data, target.bytes) };
        }
        await session.check();
        const profileVersion = action === 'upload' ? await session.profileVersion() : undefined;
        pending = {
          accountId,
          instanceId,
          signal,
          review,
          hashes,
          profileVersion,
          kind,
          folderRevision,
          revision: revision(remote, worldId),
        };
        return review;
      } catch (error) {
        throw safeError(error);
      }
    },
    async applyCloudSave(ticket, parentId, confirmedFolder) {
      const saved = pending;
      if (!saved || saved.review.ticket !== ticket || saved.signal.aborted || working) throw new SaveProblem(changed);
      pending = undefined;
      working = true;
      try {
        const { instanceId, review, accountId, hashes, kind, folderRevision } = saved;
        if (kind === 'local-save' && review.action !== 'delete' && (!folderRevision || confirmedFolder !== true))
          throw new SaveProblem('Review and confirm the dedicated folder before transferring this save.');
        const { profileId, action } = review;
        if (parentId !== null && (action !== 'upload' || typeof parentId !== 'string')) throw new SaveProblem(changed);
        const session = await connection(instanceId, action !== 'download', profileId);
        if (accountId !== session.accountId || saved.signal.aborted || kind !== session.kind)
          throw new SaveProblem(changed);
        const checkFolder = async () => {
          if (folderRevision) await ctx.core.checkLocalCloudFolder(instanceId, folderRevision);
        };
        if (action === 'download') await checkFolder();
        const { client, cache } = session;
        return await ctx.tasks.run(
          { kind: action === 'delete' ? 'sync' : action, instanceId, signal: session.signal },
          async (control) => {
            const { signal } = control;
            const usage = await session.list(signal);
            const { snapshots } = usage;
            if (
              review.action === 'delete' &&
              JSON.stringify(review.after) !== JSON.stringify(trashProjection(usage, review.remote.bytes))
            )
              throw new SaveProblem(changed);
            const worldId =
              review.action === 'upload' ? scopeOf(profileId, kind, review.local).worldId : review.remote.worldId;
            if (saved.revision !== revision(snapshots, worldId)) throw new SaveProblem(changed);
            if (review.action === 'upload') {
              if (saved.profileVersion !== (await session.profileVersion())) throw new SaveProblem(changed);
              if (parentId !== null && !review.parents.some((p) => p.snapshotId === parentId))
                throw new SaveProblem(changed);
              const { bytes, sha256, matching, local } = review;
              if (matching?.state === 'complete') throw new SaveProblem('This exact backup is already stored.');
              const input: PrivateFileInput = {
                ...scopeOf(profileId, kind, local),
                nativeScope: session.nativeScope,
                savedAt: local.createdAt,
                sourceDevice: matching?.sourceDevice ?? (await deviceLabel(cache)),
                gameVersion: matching
                  ? matching.gameVersion
                  : (local.minecraft?.version ?? session.game.openSource?.version ?? null),
                bytes,
                sha256,
                snapshotId: matching?.snapshotId ?? randomUUID(),
                parentId: matching ? matching.parentId : parentId,
              };
              await staging(session.cache, async (dir) => {
                const bundle = await session.bundleFor(dir, local, folderRevision, signal);
                await checkFolder();
                const record = await beginPrivateFile(await client(), accountId, input, signal);
                if (record.snapshotId !== input.snapshotId || record.sha256 !== sha256 || record.state !== 'uploading')
                  throw new SaveProblem(changed);
                await sendReviewedChunks(
                  bundle.content(),
                  hashes,
                  bytes,
                  record.nextChunk,
                  control,
                  async (index, chunk) =>
                    uploadPrivateFileChunk(await client(), accountId, record.snapshotId, index, chunk, signal),
                );
                if (saved.profileVersion !== (await session.profileVersion())) throw new SaveProblem(changed);
                await checkFolder();
                const finalClient = await client();
                control.commit();
                const result = await completePrivateFile(finalClient, accountId, record.snapshotId, signal);
                if (result.state !== 'complete' || result.sha256 !== sha256) throw new SaveProblem(changed);
              });
              return null;
            }
            const { remote } = review;
            if (review.action === 'delete') {
              const finalClient = await client();
              control.commit();
              await deletePrivateFile(finalClient, accountId, remote.snapshotId, signal);
              await rm(join(cache, partialName(remote)), { force: true });
              return null;
            }
            if (remote.nativeScope !== session.nativeScope) throw new SaveProblem(changed);
            return receiveSave(
              cache,
              remote,
              control,
              async (index) => downloadPrivateFileChunk(await client(), accountId, remote.snapshotId, index, signal),
              (file) =>
                staging(session.cache, async (dir) => {
                  await decodeCloudSave(file, dir, remote, remote.generation, signal);
                  await session.check();
                  if (folderRevision)
                    return ctx.core.importLocalCloudSnapshot(instanceId, dir, folderRevision, signal, async () => {
                      await session.check();
                      control.commit();
                    });
                  control.commit();
                  return ctx.core.importSnapshot(instanceId, dir);
                }),
            );
          },
        );
      } catch (error) {
        throw safeError(error);
      } finally {
        working = false;
      }
    },
  };
  return {
    handlers,
    abandonRendererRequests() {
      pending = undefined;
    },
  };
}
