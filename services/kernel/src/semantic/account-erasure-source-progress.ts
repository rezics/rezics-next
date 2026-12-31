import type { CommandResult } from '../command/command.ts';
import { semanticErasureProgressEvents } from './account-erasure.ts';

/** A successful Source or receiver advance commits its progress event in the same command. */
export function subjectErasureSourceAdvanced(): CommandResult<boolean> {
  return { value: true, events: semanticErasureProgressEvents() };
}
