/** Standalone local game services for a browser or desktop renderer. The host owns the player profile. */
export type GameRules = {
  game: string;
  revision: number;
  stats: { id: string; aggregate: 'sum' | 'best' }[];
  achievements: { id: string; stat: string; target: number }[];
  boards: { id: string; stat: string; order: 'high' | 'low'; qualify?: string }[];
};

type Score = { id: string; values: Record<string, number> };
export type GameTurn = Score & { save: string };
type Address = { game: string; revision: number };
export type Delivery = Address & Score;
export type Receipt = Address & { id: string };
type Journal = { rules: GameRules; sent: number; turns: GameTurn[] };

export type GameHost = {
  /** A local, non-secret profile key. Use a separate key for a guest. */
  profile: string;
  current: () => boolean;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  exclusive: <T>(key: string, change: () => T) => Promise<T>;
  /** Only install in the host. Reads an independent authenticated publisher source for this profile. */
  publisher?: () => Promise<Address & { profile: string; scores: Score[] }>;
};

export const turnLimit = 128;
export const browserGameHost = (profile: string, current: () => boolean): GameHost => ({
  profile,
  current,
  storage: localStorage,
  exclusive: (key, change) => navigator.locks.request(key, change),
});

function check(value: unknown, reason = 'invalid'): asserts value {
  if (!value) throw new Error(reason);
}

function named(list: { id: string }[], limit: number) {
  check(Array.isArray(list) && list.length <= limit);
  const ids = new Set<string>();
  for (const item of list) {
    check(typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(item.id) && !ids.has(item.id));
    ids.add(item.id);
  }
  return ids;
}

function validate(rules: GameRules) {
  named([{ id: rules.game }], 1);
  check(Number.isSafeInteger(rules.revision) && rules.revision > 0);
  const stats = named(rules.stats, 16);
  check(stats.size && rules.stats.every(({ aggregate }) => aggregate === 'sum' || aggregate === 'best'));
  named(rules.achievements, 32);
  named(rules.boards, 8);
  for (const { stat, target } of rules.achievements) {
    check(stats.has(stat) && Number.isSafeInteger(target) && target > 0);
  }
  for (const { stat, order, qualify } of rules.boards) {
    check(stats.has(stat) && (order === 'low' || order === 'high'));
    check(qualify === undefined || stats.has(qualify));
  }
}

function validateScores(rules: GameRules, scores: Score[]) {
  named(scores, turnLimit);
  for (const { values } of scores) {
    check(values && !Array.isArray(values) && typeof values === 'object');
    check(Object.keys(values).length === rules.stats.length);
    for (const { id } of rules.stats) {
      const value = values[id]!;
      check(Object.hasOwn(values, id) && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000);
    }
  }
}

/** Every projection is rebuilt from a bounded set of unique events. Receipts never award points. */
function project(rules: GameRules, scores: Score[]) {
  validateScores(rules, scores);
  const stats: Record<string, number> = Object.fromEntries(
    rules.stats.map(({ id, aggregate }) => [
      id,
      scores.reduce((n, { values }) => (aggregate === 'sum' ? n + values[id]! : Math.max(n, values[id]!)), 0),
    ]),
  );
  const unlocked = rules.achievements.filter(({ stat, target }) => stats[stat]! >= target).map(({ id }) => id);
  const boards = rules.boards.map(({ id, order, stat, qualify }) => ({
    id,
    entries: scores
      .map((score, index) => ({ id: score.id, turn: index + 1, value: score.values[stat]! }))
      .filter(({ turn }) => !qualify || scores[turn - 1]!.values[qualify]! > 0)
      .sort((a, b) => (order === 'high' ? b.value - a.value : a.value - b.value)),
  }));
  return { stats, unlocked, boards };
}

/** Try a different ruleset without changing saves, delivery state or the original game. */
export function previewScores(rules: GameRules, scores: Score[]) {
  validate(rules);
  return project(rules, scores);
}

export function openGame(definition: GameRules, host: GameHost) {
  const rules = structuredClone(definition);
  validate(rules);
  const { profile, storage } = host;
  const { game, revision } = rules;
  check(typeof profile === 'string' && profile.length > 0 && profile.length <= 128);
  const key = 'rezics.game.' + JSON.stringify([profile, game, revision]);
  const current = () => check(host.profile === profile && host.current(), 'retired');

  function read(): Journal {
    current();
    const raw = storage.getItem(key);
    if (raw === null) return { rules, sent: 0, turns: [] };
    check(raw.length <= 512 * 1024, 'capacity');
    const journal: Journal = JSON.parse(raw);
    check(JSON.stringify(journal.rules) === JSON.stringify(rules), 'rules');
    const { sent, turns } = journal;
    validateScores(rules, turns);
    check(Number.isSafeInteger(sent) && sent >= 0 && sent <= turns.length);
    for (const { save } of turns) check(typeof save === 'string' && save.length <= 1024);
    return journal;
  }

  function write(journal: Journal) {
    const raw = JSON.stringify(journal);
    check(raw.length <= 512 * 1024, 'capacity');
    current();
    storage.setItem(key, raw);
  }

  function snapshot() {
    const { turns, sent } = read();
    return { turns, sent, save: turns.at(-1)?.save ?? null, ...project(rules, turns) };
  }

  async function record(turn: GameTurn, previous: string | null) {
    const { id, values, save } = structuredClone(turn);
    validateScores(rules, [{ id, values }]);
    check(typeof save === 'string' && save.length <= 1024);
    await host.exclusive(key, () => {
      const journal = read();
      const match = journal.turns.find((entry) => entry.id === id);
      if (match) {
        check(match.save === save && rules.stats.every((s) => match.values[s.id] === values[s.id]), 'conflict');
        return;
      }
      check((journal.turns.at(-1)?.id ?? null) === previous, 'conflict');
      check(journal.turns.length < turnLimit, 'capacity');
      journal.turns.push({ id, values, save });
      write(journal);
    });
    return snapshot();
  }

  /** Deliver only scores, in order. The receiver must deduplicate by authenticated profile, game, revision and ID. */
  async function replay(receive: (event: Delivery) => Promise<Receipt>, resend = false) {
    const batch = read();
    for (let i = resend ? 0 : batch.sent; i < batch.turns.length; i++) {
      const { id, values } = batch.turns[i]!;
      current();
      const ack = await receive({ game, revision, id, values: { ...values } });
      check(ack.game === game && ack.revision === revision && ack.id === id, 'receipt');
      await host.exclusive(key, () => {
        const journal = read();
        check(journal.turns[i]?.id === id && journal.sent >= i, 'conflict');
        if (journal.sent === i) {
          journal.sent++;
          write(journal);
        }
      });
    }
    return snapshot();
  }

  async function publisherResults() {
    current();
    if (!host.publisher) return null;
    const result = await host.publisher();
    current();
    check(result.game === game && result.revision === revision && result.profile === profile, 'publisher');
    return project(rules, result.scores);
  }

  async function clear(last: string | null) {
    await host.exclusive(key, () => {
      check((read().turns.at(-1)?.id ?? null) === last, 'conflict');
      storage.removeItem(key);
    });
    return snapshot();
  }

  return { snapshot, record, replay, publisherResults, clear };
}

export type GameSnapshot = ReturnType<ReturnType<typeof openGame>['snapshot']>;
