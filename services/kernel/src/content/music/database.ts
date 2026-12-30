import type { MusicRelease, MusicRequest, MusicSubmission } from '@rezics/operations/music';
import type { CommandTransaction } from '../../command/command.ts';
import type { AccountActor } from '../../request/access.ts';
import { epoch, query } from '../video/database.ts';
import { missing, route } from '../video/model.ts';
import type { Details } from './authority.ts';
import chunks from './chunks.sql';
import entry from './entry.sql';
import lock from './lock.sql';

export type Submission = {
  id: string;
  owner_id: string;
  contributor_principal: string | null;
  recording_id: string;
  version_id: string;
  state: MusicSubmission['state'];
  next_index: number;
  draft: MusicRequest['create'];
  details: Details | null;
};

export function independent(actor: AccountActor, item: Submission) {
  return ![item.owner_id, item.contributor_principal].some(
    (id) => id && (actor.accountId === id || actor.requestedBy === id),
  );
}

export async function getSubmission(db: CommandTransaction, id: string, forUpdate = false) {
  if (!forUpdate) await epoch(db, id);
  return (await query<Submission>(db)(forUpdate ? lock : entry, { id, route: route(id) })).rows[0] ?? missing();
}

export function presentRelease(item: Submission): MusicRelease {
  const { id, details } = item;
  const { rightsConfirmed, ...draft } = item.draft;
  if (!rightsConfirmed) missing();
  return { id, ...draft, ...(details ?? { duration: 0, sampleRate: 0, channels: 0 }) };
}

export function present(item: Submission): MusicSubmission {
  return { ...presentRelease(item), state: item.state, nextIndex: item.next_index };
}

export async function readChunks(db: CommandTransaction, id: string, index: number, count: number) {
  return (await query<{ part_index: number; bytes: Buffer }>(db)(chunks, { id, index, count })).rows;
}
