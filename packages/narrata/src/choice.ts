import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import { Check } from 'typebox/schema';
import * as t from 'typebox/type';

export const choiceDefinition = 'narrata-choice';
export const choiceLimits = Object.freeze({
  points: 64,
  options: 128,
  rules: 32,
  label: 512,
  reply: 2048,
  key: 64,
  integer: 2147483647,
});
const closed = { additionalProperties: false } as const;
const counter = {
  key: t.String({ minLength: 1, maxLength: choiceLimits.key, pattern: '^[^\\u0000-\\u001f\\u007f]+$' }),
  value: t.Integer({ minimum: -choiceLimits.integer, maximum: choiceLimits.integer }),
};
const condition = t.Object(
  {
    ...counter,
    op: t.Union([t.Literal('eq'), t.Literal('ne'), t.Literal('lt'), t.Literal('le'), t.Literal('gt'), t.Literal('ge')]),
  },
  closed,
);
const effect = t.Object({ ...counter, op: t.Union([t.Literal('set'), t.Literal('add')]) }, closed);
const conditions = t.Optional(t.Array(condition, { maxItems: choiceLimits.rules }));
export const occurrencePattern = '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
const outcome = t.Union([
  t.Object({ kind: t.Union([t.Literal('continue'), t.Literal('return'), t.Literal('end')]) }, closed),
  t.Object(
    { kind: t.Union([t.Literal('goto'), t.Literal('call')]), occurrenceId: t.String({ pattern: occurrencePattern }) },
    closed,
  ),
]);
const label = t.String({ minLength: 1, maxLength: choiceLimits.label, pattern: '\\S' });
const option = t.Object(
  {
    id: t.String({ pattern: '^option:[0-9a-f]{32}$' }),
    label,
    outcome,
    reply: t.Optional(t.String({ minLength: 1, maxLength: choiceLimits.reply, pattern: '\\S' })),
    visibleIf: conditions,
    enabledIf: conditions,
    disabledReason: t.Optional(label),
    effects: t.Optional(t.Array(effect, { maxItems: choiceLimits.rules })),
  },
  closed,
);
const count = t.Optional(t.Integer({ minimum: 1, maximum: choiceLimits.options }));
export const choiceSchema = t.Object(
  {
    choicePointId: t.String({ pattern: '^choice-point:[0-9a-f]{32}$' }),
    options: t.Array(option, { minItems: 1, maxItems: choiceLimits.options }),
    min: count,
    max: count,
  },
  closed,
);
export type Choice = t.Static<typeof choiceSchema>;
export type ChoiceOption = t.Static<typeof option>;
export type Outcome = t.Static<typeof outcome>;
export type Effect = t.Static<typeof effect>;
export type Condition = t.Static<typeof condition>;

export const newChoiceId = () => 'choice-point:' + crypto.randomUUID().replaceAll('-', '');
export const newOptionId = () => 'option:' + crypto.randomUUID().replaceAll('-', '');

export function isChoice(value: unknown): value is Choice {
  if (!Check(choiceSchema, value)) return false;
  const { options, min = 1, max = 1 } = value as Choice;
  if (min > max || max > options.length || new Set(options.map((o) => o.id)).size !== options.length) return false;
  return options.every(
    (o) =>
      (max === 1 || o.outcome.kind === 'continue') &&
      [o.visibleIf, o.enabledIf, o.effects].every(
        (rules) => rules?.every((r) => r.key.trim() === r.key && r.key.length <= choiceLimits.key) ?? true,
      ),
  );
}

export function choiceBlock(markerId: string, choice: Choice, fallback: string): DocumentNode {
  if (!markerId || markerId.length > 256 || !isChoice(choice)) throw new Error('Invalid choice block');
  return {
    type: 'extensionBlock',
    attrs: { id: markerId, definition: choiceDefinition, version: '1', fallback, payload: choice },
  };
}

export function readChoice(block: DocumentNode): Choice | null {
  const { definition, version, payload, id } = block.attrs ?? {};
  return block.type === 'extensionBlock' &&
    definition === choiceDefinition &&
    version === '1' &&
    typeof id === 'string' &&
    id &&
    isChoice(payload)
    ? payload
    : null;
}

/** Offsets are local to this body language. A saved position refers to a choice, never a translated block index. */
export type Chapter = { blocks: readonly DocumentNode[]; choices: Choice[]; offsets: number[] };

export function compileChapter(document: DocumentSnapshot): Chapter {
  const blocks = document.doc.content ?? [];
  const choices: Choice[] = [];
  const offsets: number[] = [];
  const occupied = new Set<string>();
  function claim(id: string) {
    if (occupied.has(id)) throw new Error('Repeated Gamebook identity');
    occupied.add(id);
  }
  function rejectNested(block: DocumentNode) {
    for (const child of block.content ?? []) {
      if (child.attrs?.definition === choiceDefinition) throw new Error('Choices must be top-level blocks');
      rejectNested(child);
    }
  }
  for (const [index, block] of blocks.entries()) {
    rejectNested(block);
    if (block.attrs?.definition !== choiceDefinition) continue;
    const point = readChoice(block);
    if (!point || choices.length >= choiceLimits.points || document.profile !== 'blocks')
      throw new Error('Invalid Gamebook choice');
    claim(point.choicePointId);
    for (const option of point.options) claim(option.id);
    choices.push(point);
    offsets.push(index);
  }
  return { blocks, choices, offsets };
}

// Project the executable fields in a fixed order. Translated text, block IDs and object key order may differ.
function logic(points: readonly Choice[]) {
  const rules = (items?: readonly (Condition | Effect)[]) => items?.map((r) => [r.key, r.op, r.value]) ?? [];
  return points.map((p) => [
    p.choicePointId,
    p.min ?? 1,
    p.max ?? 1,
    p.options.map((o) => [
      o.id,
      o.outcome.kind,
      'occurrenceId' in o.outcome ? o.outcome.occurrenceId : null,
      rules(o.visibleIf),
      rules(o.enabledIf),
      rules(o.effects),
    ]),
  ]);
}

export function sameChoices(a: readonly Choice[], b: readonly Choice[]): boolean {
  return a.length === b.length && JSON.stringify(logic(a)) === JSON.stringify(logic(b));
}
