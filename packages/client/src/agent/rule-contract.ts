import { emptyReadingPlan } from '@rezics/operations/reading-choice';
import { Type as t, type Static } from 'typebox';
import { defaults, validSignals } from '../feed-tuning.ts';
import { sidebarSettingsSchema } from '../kernel/access/sidebar-settings.ts';
import { ReadingSelectionSchema } from '../reading-choice.ts';
import { readingCheckpoint } from '../reading-cursor.ts';
import { completionCheckpoint, completionKey } from './library-completions.ts';
import { AgentError, closed, id, type AgentContext } from './runtime.ts';
import { reviewDigest } from './subject-preview.ts';

const { plan, language } = ReadingSelectionSchema.properties;
const tuning = sidebarSettingsSchema().properties.feedTuning.items;
const base = {
  version: t.Literal(1),
  name: t.String({ minLength: 1, maxLength: 80, pattern: '\\S' }),
};
const queue = t.Object(
  {
    ...base,
    kind: t.Literal('read_next'),
    mode: t.Optional(
      t.Enum(['new', 'all'] as const, {
        description: 'Use new to start from now and save each visit. Omit or use all for a one-time history review.',
      }),
    ),
    language,
    plan,
  },
  closed,
);
const curate = t.Object(
  {
    ...base,
    kind: t.Literal('curate'),
    language,
    plan,
    source: t.Object({ kind: t.Enum(['shelf', 'owned', 'planned', 'stalled'] as const) }, closed),
    collectionId: id,
  },
  closed,
);
const following = t.Object(
  {
    ...base,
    kind: t.Literal('following'),
    language,
    itemKind: t.Optional(t.Enum(['schema:Book', 'bf:Instance', 'collection', 'thread', 'post'] as const)),
    filters: t.Union([
      t.Literal('saved', { description: 'Use the saved Following inclusion and exclusion phrases.' }),
      t.Pick(tuning, ['allOf', 'anyOf', 'exclude'], closed),
    ]),
  },
  closed,
);
const additions = t.Object(
  {
    ...base,
    kind: t.Literal('collection_additions'),
    collectionId: id,
    currentTitles: t.Optional(t.Enum(['private', 'shared'] as const)),
  },
  closed,
);
export const ruleSchema = t.Union([queue, curate, following, additions]);
export type PersonalRule = Static<typeof ruleSchema>;

const digest = t.String({ pattern: '^[0-9a-f]{64}$' });
const revision = t.Integer({ minimum: 1, maximum: 2_147_483_647 });
const step = t.Object(
  {
    cursor: t.String({ minLength: 1, maxLength: 32768 }),
    checkpoint: t.Union([digest, t.Null()]),
    interval: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
    sinceCheckpoint: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
  },
  closed,
);
export type Step = Static<typeof step>;
const marker = t.Union([
  t.Null(),
  t.Object({ id: t.String({ minLength: 1, maxLength: 512 }), occurredAt: t.String({ maxLength: 64 }) }, closed),
]);
const reading = t.Union([
  t.Object({ kind: t.Literal('read_next'), step }, closed),
  t.Object({ kind: t.Literal('read_next'), arrivals: completionCheckpoint, pending: t.Boolean() }, closed),
  t.Object(
    { kind: t.Literal('read_next'), replay: completionCheckpoint, source: digest, step: t.Optional(step) },
    closed,
  ),
]);
const position = t.Union([
  reading,
  t.Object({ kind: t.Literal('curate'), step, revision }, closed),
  t.Object(
    {
      kind: t.Literal('following'),
      criteria: digest,
      previous: t.Optional(marker),
      head: t.Optional(marker),
      step: t.Optional(step),
    },
    closed,
  ),
  t.Object({ kind: t.Literal('collection_additions'), cursor: t.String({ minLength: 1, maxLength: 8192 }) }, closed),
]);
export type Position = Static<typeof position>;
const checkpoint = t.Object({ stamp: digest, position }, closed);
export const request = t.Object({ rule: ruleSchema, checkpoint: t.Optional(checkpoint) }, closed);
export type RuleRequest = Static<typeof request>;

export const selectionSchema = t.Object(
  {
    origin: t.String({ minLength: 1, maxLength: 1024 }),
    accountId: id,
    sessionId: t.Optional(t.String({ minLength: 1, maxLength: 512 })),
    key: id,
    expiresAt: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
    request: t.Object(
      {
        rule: queue,
        checkpoint: t.Optional(t.Object({ stamp: digest, position: reading }, closed)),
      },
      closed,
    ),
    effect: t.Object(
      {
        action: t.Literal('append'),
        subjectId: id,
        completedSubjectId: id,
        completion: t.Optional(completionKey),
        seriesId: id,
        position: t.Integer({ minimum: 2, maximum: 9999 }),
        collectionId: t.Union([id, t.Null()]),
        revision: t.Integer({ minimum: 0, maximum: 2_147_483_647 }),
        evidence: digest,
      },
      closed,
    ),
  },
  closed,
);
export type RuleSelection = Static<typeof selectionSchema>;

export function templates(collectionId?: string): PersonalRule[] {
  const language = 'en';
  const examples: PersonalRule[] = [
    { version: 1, name: 'Next volumes', kind: 'read_next', mode: 'new', language, plan: emptyReadingPlan() },
    { version: 1, name: 'Books I follow', kind: 'following', language, itemKind: 'schema:Book', filters: {} },
  ];
  if (collectionId) {
    examples.push(
      { version: 1, name: 'New list entries', kind: 'collection_additions', collectionId },
      {
        version: 1,
        name: 'Short unread books',
        kind: 'curate',
        collectionId,
        language,
        source: { kind: 'owned' },
        plan: { ...emptyReadingPlan(), unread: 'require', maxCharacters: 200000 },
      },
    );
  }
  return examples;
}

export function describe(rule: PersonalRule) {
  switch (rule.kind) {
    case 'following':
      if (rule.filters !== 'saved' && !validSignals({ ...defaults('following'), ...rule.filters }))
        throw new AgentError('Use distinct, trimmed Following phrases without separators or control characters.');
      return 'Report visible Following activity since the saved item. Match phrases against feed previews. No write.';
    case 'collection_additions':
      return (
        'Report additions, transfers in and restorations in your selected curated list after a baseline. ' +
        (rule.currentTitles ? 'Look up current titles by occurrence. ' : '') +
        'No write.'
      );
    case 'curate':
      return 'Check a private shelf window. Propose exact matches for the selected private list. Review through Collections separately.';
    case 'read_next':
      return (
        (rule.mode === 'new'
          ? 'Save an empty baseline, then check newly completed entries and sessions. Keep the end checkpoint. '
          : 'Check all completed entries and sessions once. ') +
        'Suggest unstarted next volumes outside Read next. Only a separate host selection can create the queue and append one book.'
      );
  }
}

export function restart(): never {
  throw new AgentError(
    'Check the account, edited rule and source. Resume from the last complete visit or start over.',
    {
      code: 'rule_changed',
      next: 'restart_selection',
    },
  );
}

// A stamp detects mismatched host records. It never supplies read or write authority.
// Sorting object keys lets a human reformat a saved JSON document without changing its meaning.
export function fingerprint(value: object) {
  const text = JSON.stringify(value, (_, field: unknown) =>
    field && typeof field === 'object' && !Array.isArray(field)
      ? Object.fromEntries(Object.entries(field).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : field,
  );
  return reviewDigest({ text });
}

export function stamp(context: AgentContext, rule: PersonalRule, position: Position) {
  return fingerprint({ origin: context.origin(), accountId: context.account(), rule, position });
}

/** One extra digest detects cursor cycles without retaining an ever-growing set of native positions. */
export async function advance(step: Step | undefined, next: string | null): Promise<Step | null> {
  if (next === null) return null;
  const trail = readingCheckpoint(
    step ?? null,
    step ? await reviewDigest({ cursor: step.cursor }) : null,
    await reviewDigest({ cursor: next }),
  );
  if (!trail || !Number.isSafeInteger(trail.interval)) restart();
  return { ...trail, cursor: next };
}

export async function keep<P extends Position>(context: AgentContext, rule: PersonalRule, position: P) {
  return { stamp: await stamp(context, rule, position), position };
}
