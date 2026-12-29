import type { CommandTransaction } from '../../command/command.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { query } from './database.ts';
import type { Submission } from './model.ts';
import schedule from './schedule.sql';
import retire from './retire.sql';
import retireReleases from './retire-releases.sql';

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
export async function retireVideo(
  db: CommandTransaction,
  s: Submission,
  state: 'cancelled' | 'erased',
  at: string,
  anonymize = false,
) {
  await query(db)(retireReleases, { id: s.id, at });
  await query(db)(retire, { id: s.id, route: s.route, state, at, anonymize });

  await scheduleVideo(db, s, 'purge', at, { retiredAt: at });
}
