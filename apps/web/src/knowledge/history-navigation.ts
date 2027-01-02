import type { KnowledgeActivation } from './navigation-activation';
import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';

/** Coordinates only. Admitted metadata and comparison bodies stay in the mounted panel. */
export type KnowledgeHistoryNavigation = Readonly<{ cursor: string | null; trail: PageTrail; backward?: true }>;

const CURSOR_WINDOW = 20;

export function firstKnowledgeHistoryPage(): KnowledgeHistoryNavigation {
  return { cursor: null, trail: startTrail(undefined) };
}

export function knowledgeHistoryPages(
  navigation: KnowledgeHistoryNavigation,
  offered: string | null,
  select: (next: KnowledgeHistoryNavigation, origin: KnowledgeActivation) => void,
) {
  const current = navigation.cursor ?? undefined;
  const { trail } = navigation;
  return {
    current,
    trail,
    offered,
    onSelect(target: string | undefined, movement: PageMove, trigger: HTMLButtonElement, keyboard: boolean) {
      select(
        {
          cursor: target ?? null,
          trail: advanceTrail(trail, current, target, movement, CURSOR_WINDOW),
          ...(movement !== 'next' && { backward: true as const }),
        },
        { trigger, keyboard },
      );
    },
  };
}

/** Commit only after a successful read. Reserve space for the current request and native continuation. */
export function retainKnowledgeHistoryNavigation(
  request: KnowledgeHistoryNavigation,
  next: string | null,
): KnowledgeHistoryNavigation {
  const remaining = CURSOR_WINDOW - Number(request.cursor !== null) - Number(next !== null);
  const { prior, page } = request.trail;
  // The first position has no opaque address and does not consume the budget.
  if (prior.length <= remaining + Number(prior[0] === undefined)) return request;
  return { cursor: request.cursor, trail: { page, prior: prior.slice(-remaining) } };
}
