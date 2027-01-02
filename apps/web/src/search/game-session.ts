import type { FilterDocument, FilterQualifier } from '@rezics/filter';
import type { SearchLoaderDeps } from './search-params';

export const playModes = ['solo', 'local-coop', 'online-coop'] as const;
export type GamePlan = { mode: string; players: string; minutes: string; platform: string };

const minutesUnit = 'http://www.wikidata.org/entity/Q7727';
const positive = (value: string) => /^[1-9]\d{0,4}$/.test(value);

/** Never combine a local mode with an online count, another device or the whole game's length. */
export function gameSessionCondition({ mode, players, minutes, platform }: GamePlan): FilterDocument | undefined {
  if (!mode && !players && !minutes && !platform) return;
  const qualifiers: FilterQualifier[] = [];
  if (players) {
    qualifiers.push(
      { property: 'schema:minValue', range: { type: 'quantity', unit: '1', lte: players } },
      { property: 'schema:numberOfPlayers', range: { type: 'quantity', unit: '1', gte: players } },
    );
  }
  if (minutes)
    qualifiers.push({
      property: 'rezics:gameSessionMinutes',
      range: { type: 'quantity', unit: minutesUnit, lte: minutes },
    });
  if (platform) qualifiers.push({ property: 'schema:gamePlatform', in: [platform] });
  return {
    statement: {
      property: 'rezics:gamePlayMode',
      in: mode ? [mode] : playModes,
      ...(qualifiers.length && { qualifiers }),
    },
  };
}

/** Restore only conditions this form can express exactly. Other conditions keep the full editor. */
export function readGamePlan(state: SearchLoaderDeps) {
  if (
    (state.type !== 'schema:VideoGame' && state.type !== 'wd:Q20631656') ||
    state.resourceScope ||
    state.filter ||
    state.kinds?.length ||
    state.geo ||
    state.ratingPopulation ||
    state.facets.type?.length ||
    state.invalidInput
  )
    return;
  const plan: GamePlan = { mode: '', players: '', minutes: '', platform: '' };
  const node = state.condition;
  if (!node) return plan;
  if (!('statement' in node)) return;
  const { statement } = node;
  if (!('in' in statement) || statement.property !== 'rezics:gamePlayMode') return;
  if (statement.in.length === 1) {
    plan.mode = statement.in[0]!;
    if (!playModes.some((mode) => mode === plan.mode)) return;
  }
  for (const field of statement.qualifiers ?? []) {
    if ('in' in field) plan.platform = field.in[0]!;
    else if (field.property === 'schema:numberOfPlayers') plan.players = String(field.range.gte);
    else if (field.property === 'rezics:gameSessionMinutes') plan.minutes = String(field.range.lte);
  }
  if (!validGamePlan(plan)) return;
  // The parser may reorder the keys of an object, but never the qualifier sequence.
  const stable = (input: unknown) =>
    JSON.stringify(input, (_, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
        : value,
    );
  if (stable(gameSessionCondition(plan)) === stable(node)) return plan;
}

export function validGamePlan(plan: GamePlan) {
  return (!plan.players || positive(plan.players)) && (!plan.minutes || positive(plan.minutes));
}
