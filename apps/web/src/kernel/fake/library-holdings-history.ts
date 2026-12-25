import type { FakeRoute } from '../fake-modules';
import { storyViewerId } from './identities';
import recording from '../recorded/library-published-log.json';

let enabled = false;
let refuseRestore = false;
type Publication = { log: { id: string }; deleted: boolean; revision: number };
const publications = new Map<string, Publication>();

export function publicationState(id: string) {
  return publications.get(id);
}

export function setHistoryPublications(logs: { id: string }[]) {
  publications.clear();
  for (const entry of logs) publications.set(entry.id, { log: entry, deleted: false, revision: 1 });
}

const deletionId = '0192f3a0-6c1e-7b2a-9d4e-000000000050';
const log = {
  ...recording.publishedLog,
  accountId: storyViewerId,
  account: { ...recording.publishedLog.account, id: storyViewerId },
};

/** Opt-in response scenarios for the real published-log presenter, not native lifecycle evidence. */
export function setHoldingsLogStory(value: boolean, refuse = false) {
  enabled = value;
  refuseRestore = refuse;
  setHistoryPublications(value ? [log] : []);
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/publishedLogs/${log.id}`,
    story: () => {
      const state = publicationState(log.id);
      if (!enabled || !state) return undefined;
      return state.deleted
        ? { status: 200, publishedLog: { id: log.id, deleted: true } }
        : { status: 200, publishedLog: log, headers: { 'Library-Published-Log-Revision': String(state.revision) } };
    },
  },
  {
    method: 'DELETE',
    path: /^\/v1\/publishedLogs\/([^/]+)$/,
    story: ({ request, match }) => {
      const state = publicationState(match?.[1] ?? '');
      if (!state) return undefined;
      if (state.deleted || Number(new URL(request.url).searchParams.get('revision')) !== state.revision)
        return { status: 409, code: 'conflict' };
      state.deleted = true;
      state.revision += 1;
      return {
        status: 200,
        publishedLog: state.log,
        headers: {
          'Library-Published-Log-Deletion-Id': deletionId,
          'Library-Published-Log-Deletion-Revision': String(state.revision),
        },
      };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/publishedLogs\/([^/]+):restore$/,
    story: async ({ request, match }) => {
      const state = publicationState(match?.[1] ?? '');
      if (!state) return undefined;
      if (refuseRestore) return { status: 409, code: 'published_log_restore_expired' };
      const body = await request.json();
      if (
        !state.deleted ||
        !body ||
        typeof body !== 'object' ||
        !('deletionId' in body) ||
        !('revision' in body) ||
        body.deletionId !== deletionId ||
        body.revision !== state.revision
      )
        return { status: 409, code: 'published_log_restore_stale' };
      state.deleted = false;
      state.revision += 1;
      return {
        status: 200,
        publishedLog: state.log,
        headers: { 'Library-Published-Log-Revision': String(state.revision) },
      };
    },
  },
];
