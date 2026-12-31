import { Type as t } from 'typebox';
import type { KernelClient } from '../index.ts';
import { invalidPage, pageLimit, previous } from './changes-checkpoint.ts';
import { completionCheckpoint, readLibraryCompletions } from './library-completions.ts';
import { AgentError, closed } from './runtime.ts';

// Preserve the original starting point when rereading a page. A replay has its own fixed ceiling.
const position = t.Object(
  { start: completionCheckpoint, pending: t.Boolean(), replay: t.Optional(completionCheckpoint) },
  closed,
);

export async function completionChanges(client: KernelClient, saved: unknown) {
  const mark = previous(position, saved);
  const page = await readLibraryCompletions(client, mark?.replay ?? mark?.start, pageLimit).catch((error: unknown) => {
    if (!(error instanceof AgentError) || !mark) throw error;
    const { code } = error.toJSON();
    if (code === 'conflict' && !mark.replay)
      throw new AgentError('The completion evidence changed. Retry from the same checkpoint.', {
        code: 'completion_changed',
        next: 'retry_same_request',
      });
    if (code === 'invalid_cursor' || code === 'stale_cursor' || (mark.replay && code === 'conflict')) {
      if (mark.pending || mark.replay)
        throw new AgentError('Restart the completion visit from the last accepted boundary.', {
          code: 'completion_visit_lost',
          next: 'restart_selection',
        });
      throw new AgentError('Check the missing interval before approving a fresh completion baseline.', {
        code: 'completion_baseline_lost',
        next: 'rebaseline',
      });
    }
    throw error;
  });
  const { checkpoint, completions, end, replay, unavailable } = page;
  if (
    (mark?.replay && replay !== mark.replay) ||
    (mark?.start === checkpoint && (mark.pending || !end || completions.length || unavailable))
  )
    invalidPage();
  const state = !mark ? 'baseline' : unavailable ? 'review' : checkpoint === mark.start ? 'unchanged' : 'changed';
  return {
    position: { start: checkpoint, pending: !end },
    ...(mark && { replay: { ...mark, replay } }),
    state,
    coverage: 'arrivals',
    ...(unavailable > 0 && { reason: 'completion_unavailable' }),
    unavailable,
    end,
    items: completions,
  } as const;
}
