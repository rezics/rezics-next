import type { FicDraft, FicItem } from '@rezics/operations/fic';
import { ficReadiness, ficStatus } from './model';

export function covered(item: FicDraft) {
  const state = ficReadiness(item);
  return state === 'unknown' || state === 'waiting';
}

export const sections = ['keepReading', 'ready', 'held', 'recent'] as const;
type Section = (typeof sections)[number];
export type Today = Record<Section, FicItem[]>;
export const emptyToday: Today = { keepReading: [], ready: [], held: [], recent: [] };

/** Spend at most three current card reads, including multiple independent recommendations for a single version. */
export function todayCards(today: Today) {
  const cards = new Map<string, string[]>();
  let left = 3;
  for (const section of sections) {
    for (const item of today[section]) {
      const ids = item.postIds?.slice(0, left);
      if (!ids?.length) continue;
      cards.set(item.id, ids);
      left -= ids.length;
      if (!left) return cards;
    }
  }
  return cards;
}

/** Keep only the most recently changed versions in each decision, even across a long history of finishes. */
export function nextToday(old: Today, rows: FicItem[]): Today {
  const result: Today = {
    keepReading: [...old.keepReading],
    ready: [...old.ready],
    held: [...old.held],
    recent: [...old.recent],
  };
  for (const item of rows) {
    const status = ficStatus(item);
    const section: Section =
      status === 'finished' || status === 'dropped'
        ? 'recent'
        : covered(item)
          ? 'held'
          : status === 'reading' || status === 'paused'
            ? 'keepReading'
            : ficReadiness(item) === 'ready'
              ? 'ready'
              : 'recent';
    result[section].push(item);
  }
  for (const section of sections) {
    const recent = result[section].sort(
      (left, right) => right.updatedAt.localeCompare(left.updatedAt) || right.id.localeCompare(left.id),
    );
    result[section] = recent.slice(0, section === 'keepReading' ? 2 : 3);
  }
  return result;
}
