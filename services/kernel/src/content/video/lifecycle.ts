import { registerTrash } from '../../command/trash.ts';
import trash from './trash.sql';
import type { CommandTransaction } from '../../command/command.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { query } from './database.ts';
import type { Submission } from './model.ts';
import schedule from './schedule.sql';
import retire from './retire.sql';

export type JobPhase = 'expire' | 'verify' | 'playlists' | 'purge' | 'sweep' | 'forget';
export function scheduleVideo(
  db: CommandTransaction,
  s: Pick<Submission, 'id' | 'route'>,
  phase: JobPhase,
  at: string,
  progress: object = {},
) {
  return query(db)(schedule, { id: s.id, route: s.route, phase, at, progress: jsonObjectParameter(progress) });
}

/** Call with the submission locked. The same commit stops every read and fences any outstanding verifier. */
export async function retireVideo(db: CommandTransaction, s: Submission, at: string) {
  await query(db)(retire, { id: s.id, route: s.route, at });

  await scheduleVideo(db, s, 'purge', at, { retiredAt: at });
}

/** Pausing preserves the verification checkpoint. No storage deletion job is admitted. */
export async function trashVideo(db: CommandTransaction, s: Submission, at: string) {
  if (!s.owner_id || s.deleted_at) throw new Error('Missing active video submission');
  await registerTrash(db, { route: s.route, ownerId: s.owner_id, kind: 'video_submission', id: s.id, deletedAt: at });
  const result = await query(db)(trash, { route: s.route, id: s.id, at });
  if (result.rowCount !== 1) throw new Error('Lost video submission');
}
