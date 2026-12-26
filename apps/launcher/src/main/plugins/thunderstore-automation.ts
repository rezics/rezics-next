import type { ThunderstoreSelection } from '@rezics/launcher-contract';
import type { PluginAutomationHandlers } from '../automation-types';
import { record, reviewRevision, text } from '../rpc-values';

export function profileKey(value: unknown) {
  const { community, profile } = record(value);
  return { community: text(community, 64), profile: text(profile, 64) };
}

export function boundedList(value: unknown) {
  if (!Array.isArray(value) || value.length > 256) throw new Error('Choose up to 256 items.');
  return value as unknown[];
}

export function playSelection(value: unknown): ThunderstoreSelection | null {
  if (value === null) return null;
  return { ...profileKey(value), roots: boundedList(record(value).roots).map((pin) => text(pin, 320)) };
}

export const thunderstoreCommands = {
  'list-thunderstore-profiles': {
    run: async (core) => ({ value: await core.thunderstore.list() }),
  },
  'read-thunderstore-profile': {
    async run(core, value, signal) {
      const key = profileKey(value);
      const { instanceId } = record(value);
      return {
        value:
          instanceId === undefined
            ? await core.thunderstore.read(key, signal)
            : await core.thunderstorePlay.profile(text(instanceId), key, signal),
      };
    },
  },
  'preview-thunderstore-play': {
    async run(core, value, signal) {
      const { instanceId, selection } = record(value);
      return { value: await core.thunderstorePlay.review(text(instanceId), playSelection(selection), signal) };
    },
  },
  'select-thunderstore-profile': {
    async run(core, value, signal) {
      const { instanceId, selection, revision } = record(value);
      signal?.throwIfAborted();
      const game = await core.thunderstorePlay.apply(
        text(instanceId),
        playSelection(selection),
        reviewRevision(revision, 'BepInEx setup'),
        signal && { signal },
      );
      return { value: game, installedChanged: true };
    },
  },
  'recover-thunderstore': {
    run: async (core, id) => ({ value: await core.thunderstorePlay.recover(text(id)) }),
  },
} satisfies PluginAutomationHandlers<'local-game'>;
