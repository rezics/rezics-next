import { Type as t } from 'typebox';
import type { KernelClient } from '../index.ts';
import { invalidPage, pageLimit, previous } from './changes-checkpoint.ts';
import { completionCheckpoint, readLibraryCompletions } from './library-completions.ts';
import { closed } from './runtime.ts';

// Preserve the original starting point when rereading a page. A replay has its own fixed ceiling.
const position = t.Object(
  { start: completionCheckpoint, pending: t.Boolean(), replay: t.Optional(completionCheckpoint) },
  closed,
);

export async function completionChanges(client: KernelClient, saved: unknown) {
  const mark = previous(position, saved);
  const from = mark?.replay ? { replay: mark.replay } : mark && { arrivals: mark.start, pending: mark.pending };
  const page = await readLibraryCompletions(client, from, pageLimit);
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
