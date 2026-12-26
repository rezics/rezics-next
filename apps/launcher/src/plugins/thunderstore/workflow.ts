import type { ThunderstoreProfile } from '@rezics/launcher-contract';
import type { ThunderstoreReview } from '@rezics/launcher-core';
import { useSyncExternalStore } from 'react';
import type { LocalPackage, PlayReview, SharedProfile, ThunderstoreApi } from '../../shared/thunderstore';

export type Archive = LocalPackage & { loaderRoot: string };
export type Draft = ThunderstoreProfile & {
  archives: Archive[];
  copyConfigFrom: string;
  share?: SharedProfile;
  job: string;
  ready: boolean;
  importConfig: string[];
};
export function newDraft(community = '', share?: SharedProfile): Draft {
  return {
    community: share?.community ?? community,
    profile: share?.profileName ?? '',
    archives: [],
    copyConfigFrom: '',
    ...(share && { share }),
    job: '',
    ready: false,
    importConfig: [],
  };
}
export const pinFor = (pkg: LocalPackage) => [pkg.namespace, pkg.name, pkg.version].join('-');

type State = {
  selected: string;
  draft: Draft | null;
  review: ThunderstoreReview | null;
  play: PlayReview | null;
  choices?: { key: string; roots: string[] } | undefined;
  pending: string;
  error: string;
  message: string;
};
const initial: State = { selected: '', draft: null, review: null, play: null, pending: '', error: '', message: '' };

// A player can visit Task Hub to cancel a long read and return to the same draft. File tickets
// expire with the renderer. Do not persist native paths, pending approvals or shared settings.
function workflow() {
  let state = initial;
  const listeners = new Set<() => void>();
  function patch(next: Partial<State>) {
    state = { ...state, ...next };
    for (const notify of listeners) notify();
  }
  return {
    patch,
    read: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    async run(label: string, work: () => Promise<void>) {
      if (state.pending) return;
      patch({ pending: label, error: '', message: '' });
      try {
        await work();
      } catch (error) {
        patch({ error: error instanceof Error ? error.message : 'The profile could not be updated.' });
      } finally {
        patch({ pending: '' });
      }
    },
  };
}

const sessions = new WeakMap<ThunderstoreApi, Map<string, ReturnType<typeof workflow>>>();
export function useProfileWorkflow(api: ThunderstoreApi, id: string) {
  let games = sessions.get(api);
  if (!games) {
    games = new Map();
    sessions.set(api, games);
  }
  let current = games.get(id);
  if (!current) {
    current = workflow();
    games.set(id, current);
  }
  return {
    ...useSyncExternalStore(current.subscribe, current.read, current.read),
    patch: current.patch,
    run: current.run,
  };
}
export type Workflow = ReturnType<typeof useProfileWorkflow>;
