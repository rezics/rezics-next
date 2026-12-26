import { literalText, readTextExpression } from '@rezics/search-text';
import type { SidebarSettings } from './kernel/access/sidebar-settings.ts';

export type Tuning = NonNullable<SidebarSettings['feedTuning']>[number];
export type Signals = Pick<
  Tuning,
  'more' | 'less' | 'keep' | 'variety' | 'allOf' | 'anyOf' | 'exclude' | 'caps' | 'weights'
>;
export type Candidate = {
  id: string;
  title: string;
  detail: string;
  group: string;
  label: string;
  bylines?: readonly string[];
  topic?: string;
  reason?: string;
};
export const defaults = (id: string): Tuning => ({ id, more: [], less: [], keep: [], variety: false, learning: 'off' });
export function lessToday(rule: Tuning, now = Date.now()) {
  return rule.pause && rule.pause.until > now ? rule.pause.phrases : [];
}
export const isTuned = (rule: Tuning) =>
  Boolean(
    rule.more.length ||
    rule.homeOnly?.length ||
    rule.less.length ||
    lessToday(rule).length ||
    rule.allOf?.length ||
    rule.anyOf?.length ||
    rule.exclude?.length ||
    rule.caps?.length ||
    rule.weights ||
    rule.variety ||
    rule.learning !== 'off',
  );

export const normalize = (s: string) => s.normalize('NFKC').trim().toLowerCase();

export type HomeTopics = { id: string; phrases: string[] };

/** Direct visits and Following never inherit a recommendation tab's private exclusions. */
export function otherHomeTopics(
  settings: SidebarSettings,
  id: string,
  temporary?: ReadonlyMap<string, Tuning>,
): HomeTopics[] {
  const home = ['home', ...(settings.feedMixes ?? []).filter((mix) => mix.stream === 'home').map((mix) => mix.id)];
  if (!home.includes(id)) return [];
  const saved = new Map(settings.feedTuning?.map((rule) => [rule.id, rule]));
  return home.flatMap((other) => {
    if (other === id) return [];
    const phrases = (temporary?.get(other) ?? saved.get(other))?.homeOnly;
    return phrases?.length ? [{ id: other, phrases }] : [];
  });
}
export const terms = (s: string) => [
  ...new Set(
    s
      .split(/[,，、;；\n]/u)
      .map((word) => word.trim())
      .filter(Boolean),
  ),
];
export function words(title: string) {
  const words = new Set<string>();
  for (const term of normalize(title.slice(0, 192)).match(/[\p{Script=Han}]+|[\p{L}\p{N}]{3,}/gu) ?? []) {
    if (/\p{Script=Han}/u.test(term)) {
      const letters = Array.from(term);
      for (let i = 1; i < letters.length; i++) words.add(letters[i - 1]! + letters[i]!);
    } else if (!['the', 'and', 'for', 'with', 'from', 'this', 'that'].includes(term)) words.add(term);
  }
  return [...words].slice(0, 12);
}

export type Interests = Map<string, number>;
function learningTerms(row: Candidate, title = words(row.title)) {
  return new Set([...title, ...words(row.detail).slice(0, 4)]);
}

export function learn(interests: Interests, row: Candidate) {
  for (const key of ['group:' + row.group, ...learningTerms(row)]) {
    const weight = interests.get(key) ?? 0;
    interests.delete(key);
    interests.set(key, Math.min(3, weight + 1));
  }
  while (interests.size > 96) interests.delete(interests.keys().next().value!);
}

export type Weights = NonNullable<Tuning['weights']>;
export const defaultWeights: Readonly<Weights> = { position: 1, more: 60, less: 60, affinity: 16, variety: 28 };
const weightNames = Object.keys(defaultWeights) as (keyof Weights)[];
function validPhrase(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.isWellFormed() &&
    value.length > 0 &&
    value.trim() === value &&
    Array.from(value).length <= 48 &&
    !/[，、,;；\p{Cc}\p{Bidi_Control}]/u.test(value)
  );
}
function validList(list: unknown) {
  return Array.isArray(list) && list.length <= 8 && new Set(list).size === list.length && list.every(validPhrase);
}
export function validSignals(value: unknown): value is Signals {
  if (!value || typeof value !== 'object') return false;
  const { more, less, keep, variety, allOf, anyOf, exclude, caps, weights } = value as Signals;
  if (
    typeof variety !== 'boolean' ||
    ![more, less, keep].every(validList) ||
    ![allOf, anyOf, exclude].every((list) => list === undefined || validList(list))
  )
    return false;
  if (
    caps !== undefined &&
    (!Array.isArray(caps) ||
      caps.length > 4 ||
      !caps.every(
        (cap) =>
          cap &&
          Object.keys(cap).length === 2 &&
          validPhrase(cap.phrase) &&
          Number.isInteger(cap.percent) &&
          cap.percent >= 5 &&
          cap.percent <= 95 &&
          cap.percent % 5 === 0,
      ) ||
      new Set(caps.map(({ phrase }) => normalize(phrase))).size !== caps.length)
  )
    return false;
  return (
    weights === undefined ||
    (!!weights &&
      Object.keys(weights).length === weightNames.length &&
      weightNames.every((key) => Number.isInteger(weights[key]) && weights[key] >= 0 && weights[key] <= 100))
  );
}

// A bounded hint for the native discovery lane. Exclusions, caps and learning stay out of retrieval.
// A phrase which cannot be expressed as Search text still participates in the final local decision.
export function discoveryFocus(rule: Tuning): string | undefined {
  const chosen: string[] = [];
  for (const word of new Set([...(rule.allOf ?? []), ...(rule.anyOf ?? []), ...(rule.homeOnly ?? []), ...rule.more])) {
    if (chosen.length === 8) break;
    if (!validPhrase(word) || new TextEncoder().encode([...chosen, word].join(',')).length > 512) continue;
    try {
      const children = [...chosen, word].map((term) => literalText(term));
      if (readTextExpression(children.length === 1 ? children[0] : { kind: 'or', children })) chosen.push(word);
    } catch {
      continue;
    }
  }
  return chosen.length ? chosen.join(',') : undefined;
}

export function formula(weights: Weights = defaultWeights) {
  return weightNames
    .map((key, i) => (key === 'less' || key === 'variety' ? ' - ' : i ? ' + ' : '') + weights[key] + '*' + key)
    .join('');
}

// The expression is a linear combination of named signals. No general expression evaluator.
export function readFormula(text: string): Weights | undefined {
  if (!text.trim() || text.length > 256) return;
  const weights: Weights = { position: 0, more: 0, less: 0, affinity: 0, variety: 0 };
  const seen = new Set<string>();
  let rest = text.trim();
  while (rest) {
    const term = /^([+-]?)\s*(\d{1,3})\s*\*\s*(position|more|less|affinity|variety)\s*/u.exec(rest);
    if (!term || (seen.size && !term[1]) || Number(term[2]) > 100 || seen.has(term[3]!)) return;
    const key = term[3] as keyof Weights;
    if ((term[1] === '-') !== (key === 'less' || key === 'variety')) return;
    weights[key] = Number(term[2]);
    seen.add(key);
    rest = rest.slice(term[0].length);
  }
  return weights;
}

function eligibleMatch(row: Candidate, rule: Tuning) {
  const text = normalize([row.title, row.label, row.detail, ...(row.bylines ?? [])].join('\n'));
  const hit = (word: string) => text.includes(normalize(word));
  if (
    rule.exclude?.some(hit) ||
    (rule.allOf && !rule.allOf.every(hit)) ||
    (rule.anyOf?.length && !rule.anyOf.some(hit))
  )
    return;
  return { text, hit };
}

/** Explain only this batch, using the same fields and explicit filters as ranking. */
export function homeReservationOverlaps(items: readonly Candidate[], draft: Tuning, elsewhere: readonly HomeTopics[]) {
  const owners = draft.homeOnly?.length ? [{ id: draft.id, phrases: draft.homeOnly }, ...elsewhere] : elsewhere;
  if (owners.length < 2) return [];
  return items.flatMap((item) => {
    const match = eligibleMatch(item, draft);
    if (!match) return [];
    const matches = owners.flatMap(({ id, phrases }) => {
      const hits = phrases.filter(match.hit);
      return hits.length ? [{ id, phrases: hits }] : [];
    });
    return matches.length > 1 ? [{ item, owners: matches }] : [];
  });
}

export type Match = { more: string[]; less: string[]; keep: string[]; affinity: number; repeat: number; score: number };
export type RankOptions = {
  previous?: readonly number[] | undefined;
  manual?: boolean | undefined;
  reserved?: readonly string[] | undefined;
};
export type Ranking<T> = { items: T[]; tail: number[]; matches: Map<string, Match>; filtered: number; limited: number };

export function rankPage<T extends { id: string }>(
  items: readonly T[],
  describe: (item: T) => Candidate,
  rule: Tuning,
  interests?: Interests,
  order?: readonly string[],
  options: RankOptions = {},
): Ranking<T> {
  const positions = new Map(order?.map((id, index) => [id, index]));
  const reviewed =
    positions.size &&
    positions.size === order?.length &&
    positions.size <= items.length &&
    items.slice(0, positions.size).every((item) => positions.has(item.id));
  const weights = rule.weights ?? defaultWeights;
  const groups = new Map<string, number>();
  const counts = new Map<string, number>();
  const previous = new Set<string>();
  const matches = new Map<string, Match>();
  const less = [...rule.less, ...lessToday(rule)];
  const positive = [...new Set([...rule.more, ...(rule.homeOnly ?? [])])];
  const reserved = options.reserved?.map(normalize);
  const caps = rule.caps ?? [];
  const signals = rule.learning === 'off' ? undefined : interests;
  const scored = items.flatMap((item, index) => {
    const row = describe(item);
    const match = eligibleMatch(row, rule);
    if (!match || reserved?.some((word) => match.text.includes(word))) return [];
    const { hit } = match;
    const keep = rule.keep.filter(hit);
    const down = less.filter(hit);
    const more = positive.filter(hit);
    const topics = rule.variety || signals ? words(row.title) : [];
    // A common source should not saturate the signal on a single incidental
    // title match. Reserve three quarters for title and synopsis overlap.
    let affinity = 0;
    if (signals) {
      let overlap = 0;
      for (const term of learningTerms(row, topics)) overlap += signals.get(term) ?? 0;
      affinity = ((signals.get('group:' + row.group) ?? 0) + Math.min(9, overlap)) / 12;
    }
    let repeat = 0;
    if (rule.variety) {
      const count = groups.get(row.group) ?? 0;
      const similar = topics.some((key) => previous.has(key));
      const common = topics.some((key) => (counts.get(key) ?? 0) >= 2);
      repeat = (Math.min(4, count) + (similar ? 3 : common ? 2 : 0)) / 7;
      groups.set(row.group, count + 1);
      previous.clear();
      for (const key of topics) {
        previous.add(key);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    const score =
      (weights.position * (items.length - index)) / items.length +
      (more.length ? weights.more : 0) -
      (down.length && !keep.length ? weights.less : 0) +
      affinity * weights.affinity -
      repeat * weights.variety;
    const mask = caps.reduce((mask, cap, bit) => (hit(cap.phrase) ? mask | (1 << bit) : mask), 0);
    matches.set(item.id, { more, less: down, keep, affinity, repeat, score });
    return [{ item, index, mask, score, keep: !!keep.length }];
  });
  if (!options.manual)
    scored.sort((a, b) => {
      // A reviewed model can permute only its exact prefix, still subject to all hard rules.
      if (reviewed && (a.index < positions.size || b.index < positions.size))
        return (positions.get(a.item.id) ?? positions.size) - (positions.get(b.item.id) ?? positions.size);
      return b.score - a.score || a.index - b.index;
    });
  const filtered = items.length - scored.length;
  if (!caps.length) return { items: scored.map(({ item }) => item), tail: [], matches, filtered, limited: 0 };
  const visible: T[] = [];
  const tail = caps.length ? (options.previous?.slice(-19) ?? []) : [];
  // Each bit records membership in one cap. Try other eligible rows before giving up a slot.
  // Check each prefix until 20, then every sliding 20. Only emitted rows consume a slot.
  while (scored.length) {
    const full = caps.reduce((mask, cap, bit) => {
      const count = tail.reduce((n, prior) => n + ((prior >> bit) & 1), 0);
      return 100 * (count + 1) > cap.percent * (tail.length + 1) ? mask | (1 << bit) : mask;
    }, 0);
    let next = scored.findIndex(({ mask }) => !(mask & full));
    if (next < 0) break;
    // A manual sort is a subsequence. Never move a blocked item below a later one.
    if (options.manual && next) {
      scored.splice(0, next);
      next = 0;
    } else if (!options.manual && !reviewed && scored[next]!.mask && !scored[next]!.keep) {
      // Within the same allowance the reader's exception gets first choice of a scarce slot.
      const preferred = scored.findIndex((row) => row.keep && row.mask === scored[next]!.mask);
      if (preferred >= 0) next = preferred;
    }
    const { item, mask } = scored.splice(next, 1)[0]!;
    visible.push(item);
    if (caps.length) {
      tail.push(mask);
      if (tail.length >= 20) tail.shift();
    }
  }
  return { items: visible, tail, matches, filtered, limited: items.length - filtered - visible.length };
}

export function rank<T extends { id: string }>(
  items: readonly T[],
  describe: (item: T) => Candidate,
  rule: Tuning,
  interests?: Interests,
  order?: readonly string[],
  options?: RankOptions,
) {
  return rankPage(items, describe, rule, interests, order, options).items;
}
