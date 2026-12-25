import type { SidebarSettings } from '@rezics/client';
import { parseTemplateJson } from '../templates/portable';

export type Tuning = NonNullable<SidebarSettings['feedTuning']>[number];
export type Signals = Pick<Tuning, 'more' | 'less' | 'keep' | 'variety'>;
export type Candidate = { id: string; title: string; detail: string; group: string; label: string };
export const defaults = (id: string): Tuning => ({ id, more: [], less: [], keep: [], variety: false, learning: 'off' });
export function lessToday(rule: Tuning, now = Date.now()) {
  return rule.pause && rule.pause.until > now ? rule.pause.phrases : [];
}
export const isTuned = (rule: Tuning) =>
  Boolean(rule.more.length || rule.less.length || lessToday(rule).length || rule.variety || rule.learning !== 'off');

const normalize = (s: string) => s.normalize('NFKC').trim().toLowerCase();
export const terms = (s: string) => [
  ...new Set(
    s
      .split(/[,，、;；\n]/u)
      .map((word) => word.trim())
      .filter(Boolean),
  ),
];
export function validSignals(value: unknown): value is Signals {
  if (!value || typeof value !== 'object') return false;
  const { more, less, keep, variety } = value as Signals;
  return (
    typeof variety === 'boolean' &&
    [more, less, keep].every(
      (list) =>
        Array.isArray(list) &&
        list.length <= 8 &&
        new Set(list).size === list.length &&
        list.every(
          (word) =>
            typeof word === 'string' &&
            word.isWellFormed() &&
            word.length > 0 &&
            word.trim() === word &&
            Array.from(word).length <= 48 &&
            !/[，、,;；\x00-\x1f\x7f]/u.test(word),
        ),
    )
  );
}

// Portable recipes deliberately omit permissions, source selection, reading signals and account IDs.
export function recipe({ more, less, keep, variety }: Signals) {
  return JSON.stringify({ format: 'rezics-feed-v1', more, less, keep, variety });
}
export function readRecipe(text: string): Signals | undefined {
  if (text.length > 8192) return;
  const parsed = parseTemplateJson(text);
  if (!validSignals(parsed) || !('format' in parsed) || parsed.format !== 'rezics-feed-v1') return;
  const { more, less, keep, variety } = parsed;
  return { more, less, keep, variety };
}

export function withTuning(settings: SidebarSettings, rule: Tuning): SidebarSettings {
  const feedTuning = (settings.feedTuning ?? []).filter(({ id }) => id !== rule.id);
  if (isTuned(rule) || rule.keep.length) feedTuning.push(rule);
  return { ...settings, feedTuning };
}

// Recognize a small, inspectable phrase grammar offline. Leave free-form requests to the user's model.
export function parseDirection(input: string): Signals | undefined {
  const signals: Signals = { more: [], less: [], keep: [], variety: false };
  const patterns = [
    [
      'more',
      /^(?:多看(?:点|點|一些)?|多推(?:荐|薦)?|more(?: of)?\s+|show me more\s+|prefer\s+|mehr\s+|más\s+|plus de\s+|もっと|더 많이\s*)[：: ]*(.+)$/iu,
    ],
    [
      'less',
      /^(?:少看(?:点|點|一些)?|少推(?:荐|薦)?|less(?: of)?\s+|fewer\s+|show me less\s+|weniger\s+|menos\s+|moins de\s+|少なめ|더 적게\s*)[：: ]*(.+)$/iu,
    ],
    ['keep', /^(?:保留|留下|keep\s+|except\s+|behalten\s+|mantener\s+|garder\s+|残す|유지\s*)[：: ]*(.+)$/iu],
  ] as const;
  let prior: 'more' | 'less' | 'keep' | undefined;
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
    let phrase = part;
    for (const [key, pattern] of patterns) {
      const match = part.match(pattern);
      if (match) {
        prior = key;
        phrase = match[1]!;
        break;
      }
    }
    if (!prior) return;
    signals[prior] = [...new Set([...signals[prior], ...terms(phrase)])];
  }
  return input.trim() && validSignals(signals) ? signals : undefined;
}

function words(title: string) {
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
export function learn(interests: Interests, row: Candidate) {
  for (const key of ['group:' + row.group, ...words(row.title)]) {
    const weight = interests.get(key) ?? 0;
    interests.delete(key);
    interests.set(key, Math.min(3, weight + 1));
  }
  while (interests.size > 96) interests.delete(interests.keys().next().value!);
}

export function rank<T extends { id: string }>(
  items: readonly T[],
  describe: (item: T) => Candidate,
  rule: Tuning,
  interests?: Interests,
  order?: readonly string[],
): T[] {
  // Each response retains its owners, membership, duplicate suppression and cursor. A model can
  // permute only the reviewed prefix. A changed or absent item invalidates the entire permutation.
  const positions = new Map(order?.map((id, index) => [id, index]));
  const reviewed =
    positions.size &&
    positions.size === order?.length &&
    positions.size <= items.length &&
    items.slice(0, positions.size).every((item) => positions.has(item.id));
  if (!isTuned(rule) && !reviewed) return [...items];
  const groups = new Map<string, number>();
  const counts = new Map<string, number>();
  const previous = new Set<string>();
  const less = [...rule.less, ...lessToday(rule)];
  const scored = items.map((item, index) => {
    const row = describe(item);
    const text = normalize([row.title, row.label, row.detail].join(' '));
    const hits = (list: string[]) => list.some((word) => text.includes(normalize(word)));
    const down = hits(less) && !hits(rule.keep);
    const topics = words(row.title);
    const signals = rule.learning === 'off' ? undefined : interests;
    const affinity = Math.min(
      4,
      (signals?.get('group:' + row.group) ?? 0) + topics.reduce((sum, term) => sum + (signals?.get(term) ?? 0), 0),
    );
    const score = down ? -12 : hits(rule.more) ? 12 : 0;
    let penalty = 0;
    if (rule.variety) {
      const repeat = groups.get(row.group) ?? 0;
      const similar = topics.some((key) => previous.has(key));
      const common = topics.some((key) => (counts.get(key) ?? 0) >= 2);
      penalty = Math.min(4, repeat) + (similar ? 3 : common ? 2 : 0);
      groups.set(row.group, repeat + 1);
      previous.clear();
      for (const key of topics) {
        previous.add(key);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return { item, index, score: score + affinity - penalty };
  });
  return scored
    .sort((a, b) => {
      if (reviewed && (a.index < positions.size || b.index < positions.size))
        return (positions.get(a.item.id) ?? positions.size) - (positions.get(b.item.id) ?? positions.size);
      return b.score - a.score || a.index - b.index;
    })
    .map(({ item }) => item);
}
