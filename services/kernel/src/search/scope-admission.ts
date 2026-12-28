import { readScopeWorkDefinition, type ScopeWorkContext, type WorkOptions } from './scope-work-context.ts';
import { authoritativeTimeValue, commandTime, type AuthoritativeTime } from '../command/command.ts';
import { SearchOperationError } from './operation-outcomes.ts';

/** Read the live command time only after admitting the caller's original Scope work. */
export async function admitScopeWork(work: ScopeWorkContext, options: WorkOptions): Promise<AuthoritativeTime> {
  await readScopeWorkDefinition(work, options);
  const time = commandTime(work.tx);
  if (!time) throw new SearchOperationError('semantic_not_ready');
  authoritativeTimeValue(time);
  return time;
}
