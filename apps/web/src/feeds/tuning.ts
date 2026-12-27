import type { SidebarSettings } from '@rezics/client';
import { parseTemplateJson } from '../templates/portable';
import {
  homeReservationOverlaps,
  otherHomeTopics,
  isTuned,
  type Candidate,
  type HomeTopics,
  type Signals,
  type Tuning,
  terms,
  validSignals,
} from '@rezics/client/feed-tuning';
export * from '@rezics/client/feed-tuning';

// Portable recipes deliberately omit permissions, source selection, reading signals and account IDs.
export function recipe({ more, less, keep, variety, allOf, anyOf, exclude, caps, weights }: Signals) {
  return JSON.stringify({ format: 'rezics-feed-v1', more, less, keep, variety, allOf, anyOf, exclude, caps, weights });
}
export function readRecipe(text: string): Signals | undefined {
  if (text.length > 16_384) return;
  const parsed = parseTemplateJson(text);
  if (!validSignals(parsed) || !('format' in parsed) || parsed.format !== 'rezics-feed-v1') return;
  const { format, ...fields } = parsed;
  if (
    Object.keys(fields).some(
      (key) => !['more', 'less', 'keep', 'variety', 'allOf', 'anyOf', 'exclude', 'caps', 'weights'].includes(key),
    )
  )
    return;
  return fields;
}

export function withTuning(settings: SidebarSettings, rule: Tuning): SidebarSettings {
  const feedTuning = [...(settings.feedTuning ?? [])];
  const index = feedTuning.findIndex(({ id }) => id === rule.id);
  if (isTuned(rule) || rule.keep.length) {
    if (index < 0) feedTuning.push(rule);
    else feedTuning[index] = rule;
  } else if (index >= 0) feedTuning.splice(index, 1);
  return { ...settings, feedTuning };
}

// A trial on another tab can both add a collision and mask one that returns on the next visit.
export function reservationPreview(
  items: readonly Candidate[],
  draft: Tuning,
  elsewhere: HomeTopics[],
  settings: SidebarSettings,
  source: string,
) {
  const active = homeReservationOverlaps(items, draft, elsewhere);
  const saved = otherHomeTopics(settings, source);
  if (source !== draft.id) {
    const original = settings.feedTuning?.find((rule) => rule.id === source)?.homeOnly;
    if (original?.length) saved.push({ id: source, phrases: original });
  }
  if (JSON.stringify(elsewhere) === JSON.stringify(saved))
    return active.map((row) => ({ ...row, scope: 'both' as const }));
  const account = homeReservationOverlaps(items, draft, saved);
  const same = (row: (typeof active)[number]) => (other: (typeof active)[number]) =>
    other.item === row.item && JSON.stringify(row.owners) === JSON.stringify(other.owners);
  return [
    ...active.map((row) => ({ ...row, scope: account.some(same(row)) ? ('both' as const) : ('session' as const) })),
    ...account.filter((row) => !active.some(same(row))).map((row) => ({ ...row, scope: 'saved' as const })),
  ];
}

// Recognize a small, inspectable phrase grammar offline. Leave free-form requests to the user's model.
export function parseDirection(input: string): Signals | undefined {
  if (input.length > 1000) return;
  const signals: Signals = { more: [], less: [], keep: [], variety: false };
  const patterns = [
    [
      'more',
      /^(?:(?:(?:我)?(?:最近)?(?:想|希望)?(?:多看|看)(?:点|點|一些)?)|多推(?:荐|薦)?|more(?: of)?\s+|show me more\s+|prefer\s+|mehr\s+|más\s+|plus de\s+|もっと|더 많이\s*)[：: ]*(.+)$/iu,
    ],
    [
      'less',
      /^(?:少看(?:点|點|一些)?|少推(?:荐|薦)?|less(?: of)?\s+|fewer\s+|show me less\s+|weniger\s+|menos\s+|moins de\s+|少なめ|더 적게\s*)[：: ]*(.+)$/iu,
    ],
    [
      'exclude',
      /^(?:(?:但|但是)?(?:不要(?:看)?|不想看|排除|不再[显顯]示)|(?:but )?(?:exclude|never show|hide|no)\s+)[：: ]*(.+)$/iu,
    ],
    ['anyOf', /^(?:任一|任意|any of\s+)[：: ]*(.+)$/iu],
    ['allOf', /^(?:全部包含|必[须須]包含|all of\s+)[：: ]*(.+)$/iu],
    ['keep', /^(?:保留|留下|keep\s+|except\s+|behalten\s+|mantener\s+|garder\s+|残す|유지\s*)[：: ]*(.+)$/iu],
  ] as const;
  let prior: (typeof patterns)[number][0] | undefined;
  for (const part of input
    .split(/[,，；;。.!！\n]+/u)
    .map((part) => part.trim())
    .filter(Boolean)) {
    if (
      /^(?:换个口味|換個口味|多[样樣]化|看[点點]别的|variety|mix it up|more variety|diversify|abwechslung|variedad|variété|多様に|다양하게)$/iu.test(
        part,
      )
    ) {
      signals.variety = true;
      prior = undefined;
      continue;
    }
    const cap = part.match(
      /^(.+?)\s*(?:最多(?:占|佔)?|上限|不超[过過]|at most|max)\s*(\d{1,2}\s*[%％]|[一二三四五六七八九两兩1-9]成)$/iu,
    );
    const reverse = part.match(/^(?:at most|max)\s+(\d{1,2}\s*%)\s+(.+)$/iu);
    if (cap || reverse) {
      const phrase = (cap?.[1] ?? reverse![2]!).trim();
      const quantity = (cap?.[2] ?? reverse![1]!).replace(/[两兩]/u, '二');
      const digit = '〇一二三四五六七八九'.indexOf(quantity[0]!);
      const percent = quantity.endsWith('成')
        ? (digit > 0 ? digit : Number(quantity[0])) * 10
        : Number.parseInt(quantity, 10);
      signals.caps = [...(signals.caps ?? []), { phrase, percent }];
      prior = undefined;
      continue;
    }
    let phrase = part;
    const keep = part.match(/^(.+?)(?:可以|仍然|[还還]是)?保留$/u);
    if (keep) {
      prior = 'keep';
      phrase = keep[1]!;
    }
    if (!keep)
      for (const [key, pattern] of patterns) {
        const match = part.match(pattern);
        if (match) {
          prior = key;
          phrase = match[1]!;
          break;
        }
      }
    if (!prior) return;
    const parts = phrase.split(/(?<=\S)(?:以及|和|与|與)(?=\S)|\s+and\s+/iu);
    signals[prior] = [...new Set([...(signals[prior] ?? []), ...parts.flatMap(terms)])];
  }
  return input.trim() && validSignals(signals) ? signals : undefined;
}
