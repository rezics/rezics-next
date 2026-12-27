import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import {
  closed,
  currency,
  exponent,
  id,
  intentFields,
  money,
  region,
  terms,
  timezone,
  title,
  venue,
  version,
  windowFields,
} from './fields.ts';

export const standingPreferencesSchema = t.Object(
  {
    subjectId: id,
    experienceVersion: terms.version,
    region,
    timezone,
    currency,
    exponent,
    ...intentFields,
    bid: t.Optional(money),
  },
  closed,
);

const identity = { standingId: id, revision: version };
const record = t.Object({ ...identity, preferences: t.Optional(standingPreferencesSchema) }, closed);
const match = t.Object(
  {
    id,
    version,
    title,
    venue,
    region,
    timezone,
    currency,
    exponent,
    requested: t.Boolean(),
    booked: t.Boolean(),
    activities: t.Array(t.Object(terms, closed), { minItems: 1, maxItems: 6 }),
    windows: t.Array(t.Object(windowFields, closed), {
      maxItems: 16,
      description: 'Empty only when the listed venue has published no dates. Otherwise contains compatible dates.',
    }),
  },
  closed,
);

export const standingCommandSchemas = [
  t.Object(
    {
      kind: t.Literal('saveStanding'),
      standingId: t.Optional(id),
      revision: t.Optional(version),
      preferences: standingPreferencesSchema,
    },
    closed,
  ),
  t.Object({ kind: t.Literal('removeStanding'), ...identity }, closed),
  t.Object({ kind: t.Literal('convertStanding'), ...identity, id, version, activityId: id }, closed),
] as const;

export const standingQueryFields = { standingId: t.Optional(id) };
export const standingPageFields = {
  standingRequest: t.Optional(record),
  standingRequests: t.Optional(t.Array(record, { maxItems: 20 })),
  matches: t.Optional(t.Array(match, { maxItems: 20 })),
};

export type StandingPreferences = Static<typeof standingPreferencesSchema>;
export type StandingRecord = Static<typeof record>;
export type StandingMatch = Static<typeof match>;
export type StandingCommand = Static<(typeof standingCommandSchemas)[number]>;

// Preserve format distinctions such as “IMAX 70mm” and “IMAX 15/70”.
// Only region names ignore case. Neither field supports aliases or proximity.
export function standingVersionKey(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

export function standingRegionKey(value: string) {
  return standingVersionKey(value).toLowerCase().normalize('NFC');
}

export function isStandingPreferences(value: unknown): value is StandingPreferences {
  if (!Value.Check(standingPreferencesSchema, value)) return false;
  if (value.bid !== undefined && value.bid > value.ceiling) return false;
  if (value.from !== undefined && value.until !== undefined && value.from >= value.until) return false;
  if (!/^[A-Za-z]/u.test(value.timezone)) return false;
  if (
    [value.region, value.experienceVersion, value.timezone].some(
      (field) => !field.isWellFormed() || field.includes('\0'),
    )
  )
    return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value.timezone });
    return true;
  } catch {
    return false;
  }
}
