import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { ThunderstoreSelection } from '@rezics/launcher-contract';
import { thunderstorePage, type ThunderstoreRequest } from '@rezics/launcher-core';
import type { OpenDialogOptions } from 'electron';
import type { LocalPackage, PlayReview, ThunderstoreApi } from '../../shared/thunderstore';
import type { LauncherHost } from '../host';
import type { DesktopRpcHandlers, PickSavePath } from '../rpc-types';
import { optionalText, record, reviewRevision, text } from '../rpc-values';
import { boundedList, playSelection, profileKey } from './thunderstore-automation';

type Draft = {
  controller: AbortController;
  archives: Map<string, { file: string; info: LocalPackage }>;
  share?: { ticket: string; file: string; sha256: string; job?: string };
  save?: { revision: string; request: ThunderstoreRequest };
  change?: {
    selection: ThunderstoreSelection | null;
    review: Pick<PlayReview, 'selection' | 'game' | 'executable' | 'runtime' | 'revision'>;
  };
};

const expired = 'The selection changed. Choose the files and review them again.';
const shareFilter = [{ name: 'REZICS mod profile', extensions: ['r2z'] }];
const list = (value: unknown) => boundedList(value).map((item) => text(item, 320));

export function thunderstoreDesktop(
  { core, tasks }: Pick<LauncherHost, 'core' | 'tasks'>,
  choose: (options: OpenDialogOptions) => Promise<string[]>,
  savePath: PickSavePath,
  approve: (message: string, detail: string, accept: string) => Promise<boolean>,
  open: (url: string) => Promise<void>,
  changed: () => void,
) {
  const drafts = new Map<string, Draft>();
  function draft(id: string) {
    let state = drafts.get(id);
    if (!state) {
      state = { controller: new AbortController(), archives: new Map() };
      drafts.set(id, state);
    }
    return state;
  }
  function discard(id: string) {
    drafts.get(id)?.controller.abort();
    drafts.delete(id);
  }
  function shareFor(state: Draft, ticket: unknown) {
    if (!state.share || state.share.ticket !== ticket) throw new Error(expired);
    return state.share;
  }
  function requestFor(state: Draft, input: unknown): ThunderstoreRequest {
    const fields = record(input);
    const key = { ...profileKey(input), exportConfig: list(fields.exportConfig) };
    if (fields.share !== undefined) {
      const share = shareFor(state, fields.share);
      if (!share.job) throw new Error('Collect the exact ZIPs for this profile first.');
      return { ...key, job: share.job, importProfile: share.file, importConfig: list(fields.importConfig) };
    }
    const packages = boundedList(fields.packages).map((item) => {
      const { ticket, namespace, loaderRoot } = record(item);
      const source = state.archives.get(text(ticket, 36));
      if (!source) throw new Error(expired);
      const { name, version, sha256, loaderRoots } = source.info;
      const root = optionalText(loaderRoot, 240);
      if (root && !loaderRoots.includes(root)) throw new Error('Choose a BepInEx folder detected in the ZIP.');
      return {
        pin: [text(namespace, 128), name, version].join('-'),
        file: source.file,
        sha256,
        ...(root && { loaderRoot: root }),
      };
    });
    const copyConfigFrom = optionalText(fields.copyConfigFrom, 64);
    return { ...key, packages, roots: list(fields.roots), ...(copyConfigFrom && { copyConfigFrom }) };
  }
  function check<T>(id: string, state: Draft, work: (signal: AbortSignal) => Promise<T>) {
    return tasks.run({ kind: 'mod-verify', instanceId: id, signal: state.controller.signal }, ({ signal }) =>
      work(signal),
    );
  }
  const profiles = core.thunderstore;
  const play = core.thunderstorePlay;
  const handlers: Pick<DesktopRpcHandlers, keyof ThunderstoreApi> = {
    listThunderstoreProfiles: () => profiles.list(),
    hasThunderstoreRecovery: (id) => play.pending(text(id)),
    readThunderstoreProfile: (id, key) => play.profile(text(id), profileKey(key)),
    checkThunderstoreProfile(value, key) {
      const instanceId = text(value);
      return tasks.run({ kind: 'mod-verify', instanceId }, ({ signal }) => profiles.check(profileKey(key), signal));
    },
    async chooseThunderstorePackages(value) {
      const id = text(value);
      const state = draft(id);
      const files = await choose({
        title: 'Add Thunderstore packages',
        properties: ['openFile', 'multiSelections', 'noResolveAliases'],
        filters: [{ name: 'Thunderstore ZIPs', extensions: ['zip'] }],
      });
      if (!files.length) return [];
      const packages = await check(id, state, (signal) => profiles.inspectPackages(files, signal));
      state.controller.signal.throwIfAborted();
      if (state.archives.size + files.length > 512) throw new Error('Start a new profile to select more files.');
      delete state.save;
      return packages.map((pkg, i) => {
        const info = { ...pkg, ticket: randomUUID() };
        state.archives.set(info.ticket, { file: files[i]!, info });
        return info;
      });
    },
    async chooseThunderstoreShare(value) {
      const id = text(value);
      const state = draft(id);
      const [file] = await choose({
        title: 'Import a REZICS profile',
        properties: ['openFile', 'noResolveAliases'],
        filters: shareFilter,
      });
      if (!file) return null;
      const { text: _text, ...info } = await check(id, state, (signal) => profiles.inspect(file, undefined, signal));
      state.controller.signal.throwIfAborted();
      const ticket = randomUUID();
      state.share = { ticket, file, sha256: info.sha256 };
      delete state.save;
      return { ...info, ticket };
    },
    async copyThunderstoreProfile(value, key, digest) {
      const id = text(value);
      const state = draft(id);
      const { directory, portable } = await check(id, state, (signal) => profiles.read(profileKey(key), signal));
      if (portable.sha256 !== reviewRevision(digest, 'profile copy')) throw new Error(expired);
      state.controller.signal.throwIfAborted();
      const ticket = randomUUID();
      state.share = { ticket, file: join(directory, 'profile.r2z'), sha256: portable.sha256 };
      delete state.save;
      return { ...portable, ticket };
    },
    openThunderstorePackage: (community, pin) => open(thunderstorePage(text(community, 64), optionalText(pin, 320))),
    async readThunderstoreConfig(value, input, path) {
      const id = text(value);
      const state = draft(id);
      const ref = record(input);
      const name = text(path, 240);
      if (ref.kind === 'review') {
        const save = state.save;
        if (!save || ref.revision !== save.revision) throw new Error(expired);
        const content = await check(id, state, (signal) =>
          profiles.reviewConfig(save.request, save.revision, name, signal),
        );
        if (state.save !== save || state.controller.signal.aborted) throw new Error(expired);
        return content;
      }
      const { signal } = state.controller;
      let source: { file: string; sha256: string };
      if (ref.kind === 'share') source = shareFor(state, ref.ticket);
      else if (ref.kind === 'saved') {
        const saved = await profiles.read(profileKey(ref.key), signal);
        if (saved.portable.sha256 !== ref.digest) throw new Error(expired);
        source = { file: join(saved.directory, 'profile.r2z'), sha256: saved.portable.sha256 };
      } else throw new Error(expired);
      const result = await profiles.inspect(source.file, name, signal);
      if (result.sha256 !== source.sha256 || result.text === undefined) throw new Error(expired);
      signal.throwIfAborted();
      return result.text;
    },
    async collectThunderstorePackages(value, ticket) {
      const id = text(value);
      const state = draft(id);
      const share = shareFor(state, ticket);
      const { job } = await check(id, state, (signal) => profiles.acquire(share.file, signal, share.sha256));
      share.job = job;
      return job;
    },
    async previewThunderstoreProfile(value, input) {
      const id = text(value);
      const state = draft(id);
      delete state.save;
      const request = requestFor(state, input);
      const review = await check(id, state, (signal) => profiles.review(request, signal));
      if (review.imported && review.imported.sha256 !== state.share?.sha256) throw new Error(expired);
      state.controller.signal.throwIfAborted();
      state.save = { request, revision: review.revision };
      const { importProfile: _source, packages, ...details } = review;
      return { ...details, packages: packages.map(({ file: _path, ...pkg }) => pkg) };
    },
    async saveThunderstoreProfile(value, revision) {
      const instanceId = text(value);
      const state = draft(instanceId);
      const save = state.save;
      if (!save || save.revision !== reviewRevision(revision, 'mod profile')) throw new Error(expired);
      delete state.save;
      const result = await tasks.run({ kind: 'mod-profile', instanceId, signal: state.controller.signal }, (op) =>
        profiles.apply(save.request, save.revision, op.signal, op),
      );
      if (state === drafts.get(instanceId)) discard(instanceId);
      return profileKey(result);
    },
    async exportThunderstoreProfile(id, value, digest) {
      const instanceId = text(id);
      const { signal } = draft(instanceId).controller;
      const key = profileKey(value);
      const checked = await profiles.read(key, signal);
      signal.throwIfAborted();
      const revision = reviewRevision(digest, 'profile export');
      if (checked.portable.sha256 !== revision) throw new Error(expired);
      const destination = await savePath({
        title: 'Export a new mod profile',
        defaultPath: key.profile + '.r2z',
        filters: shareFilter,
      });
      if (!destination || signal.aborted) return false;
      await tasks.run({ kind: 'mod-export', instanceId, signal }, (op) =>
        profiles.export(key, revision, destination, op),
      );
      return true;
    },
    async previewThunderstorePlay(value, input) {
      const id = text(value);
      const state = draft(id);
      delete state.change;
      const selection = playSelection(input);
      const review = await check(id, state, (signal) => play.review(id, selection, signal));
      state.controller.signal.throwIfAborted();
      const { game, executable, runtime, revision } = review;
      state.change = { review: { game, executable, runtime, revision, selection: review.selection }, selection };
      return review;
    },
    async selectThunderstoreProfile(value, revision) {
      const instanceId = text(value);
      const state = draft(instanceId);
      const change = state.change;
      if (!change || change.review.revision !== reviewRevision(revision, 'BepInEx setup')) throw new Error(expired);
      const { review, selection } = change;
      if (
        review.selection &&
        !(await approve(
          'Use ' + review.selection.profile + ' for ' + review.game + '?',
          'Play will run BepInEx and the selected packages with access to your files. Only use mods you trust.\n\n' +
            review.selection.community +
            ' · ' +
            review.selection.enabled +
            ' packages\n' +
            review.executable +
            '\n\nSetup folder\n' +
            review.runtime,
          'Use profile',
        ))
      )
        return null;
      if (state.change !== change || state.controller.signal.aborted) throw new Error(expired);
      delete state.change;
      const game = await tasks.run({ kind: 'mod-setup', instanceId, signal: state.controller.signal }, (op) =>
        play.apply(instanceId, selection, review.revision, op),
      );
      changed();
      return game;
    },
    async recoverThunderstore(value) {
      const instanceId = text(value);
      const recovered = await tasks.run({ kind: 'mod-recovery', instanceId }, async (op) => {
        op.commit();
        return play.recover(instanceId);
      });
      changed();
      return recovered;
    },
    async discardThunderstoreDraft(value, reviewOnly) {
      const id = text(value);
      if (reviewOnly === undefined) return discard(id);
      // Back to files closes just this review. The original picker tickets still belong to the draft.
      const state = drafts.get(id);
      if (state?.save && state.save.revision === reviewOnly) delete state.save;
    },
  };
  return {
    handlers,
    abandonRendererRequests() {
      for (const id of drafts.keys()) discard(id);
    },
  };
}
