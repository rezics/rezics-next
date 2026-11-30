import { t } from 'elysia';
import type { Static } from 'typebox';

export const closed = { additionalProperties: false } as const;
export const subjectId = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
export const instant = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?Z$' });
export const day = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
export const revision = t.Integer({ minimum: 1, maximum: 2147483647 });
export const seconds = t.Integer({ minimum: 0, maximum: 2678400 });
export const roles = {
  targetId: t.Optional(subjectId),
  deviceId: t.Optional(subjectId),
  softwareId: t.Optional(subjectId),
  platformId: t.Optional(subjectId),
};
export const scope = t.Object({ ...roles, progressSessionId: t.Optional(subjectId) }, closed);
export const entryInput = {
  ...roles,
  targetId: subjectId,
  progressSessionId: t.Optional(subjectId),
  startedAt: t.Optional(instant),
  endedAt: t.Optional(instant),
  day: t.Optional(day),
  durationSeconds: t.Optional(seconds),
};
const originId = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
export const newEntry = t.Object({ ...entryInput, originId: t.Optional(originId) }, closed);
export const changeEntry = t.Object({ ...entryInput, revision }, closed);
export const acknowledgement = t.Object({ id: subjectId, revision }, closed);
export const measurement = t.Union([t.Literal('reported'), t.Literal('process_elapsed')]);
export const entry = t.Object(
  {
    ...entryInput,
    targetId: t.Optional(subjectId),
    ...acknowledgement.properties,
    recordedAt: instant,
    measurement,
  },
  closed,
);
export const listQuery = t.Object(
  {
    ...scope.properties,
    from: t.Optional(instant),
    before: t.Optional(instant),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 })),
  },
  closed,
);
export const titles = t.Record(subjectId, t.String({ maxLength: 240 }));
export const timeline = t.Object(
  {
    entries: t.Array(entry, { maxItems: 20 }),
    titles,
    next: t.Union([t.String(), t.Null()]),
  },
  closed,
);
export const totalsQuery = t.Object(
  {
    ...scope.properties,
    fromDay: t.Optional(day),
    beforeDay: t.Optional(day),
  },
  closed,
);
const count = t.String({ pattern: '^[0-9]{1,19}$' });
export const totals = t.Array(
  t.Object({ measurement, entries: count, measuredEntries: count, seconds: count }, closed),
  {
    maxItems: 2,
  },
);
export const provider = t.Union([t.Literal('steam'), t.Literal('xbox'), t.Literal('playstation'), t.Literal('epic')]);
export const providerWindow = t.Union([t.Literal('lifetime'), t.Literal('recent_two_weeks')]);
const providerFields = {
  provider,
  sourceAccount: t.String({ minLength: 1, maxLength: 128, pattern: '^[^\\u0000-\\u001f\\u007f]+$' }),
  externalTitle: t.String({ minLength: 1, maxLength: 128, pattern: '^[^\\u0000-\\u001f\\u007f]+$' }),
  window: providerWindow,
  observedAt: instant,
  durationSeconds: t.Integer({ minimum: 0, maximum: 31557600000 }),
};
export const providerInput = t.Object({ targetId: subjectId, ...providerFields }, closed);
export const providerEntry = t.Object({ id: subjectId, targetId: subjectId, ...providerFields }, closed);
export const providerPage = t.Object(
  {
    steamLookup: t.Boolean(),
    observations: t.Array(providerEntry, { maxItems: 20 }),
    next: t.Union([t.String(), t.Null()]),
  },
  closed,
);

export type Scope = Static<typeof scope>;
export type EntryInput = Static<typeof newEntry>;
export type Entry = Static<typeof entry>;
export type ListQuery = Static<typeof listQuery>;
export type ProviderInput = Static<typeof providerInput>;
export type ProviderEntry = Static<typeof providerEntry>;
