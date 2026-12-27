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
  key: 96,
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
export const optionPattern = '^option:[0-9a-f]{32}$';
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
    id: t.String({ pattern: optionPattern }),
    label,
    remember: t.Optional(t.Boolean()),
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

// A reused source can be placed more than once in the book. A memory belongs to that placement.
export function choiceMemoryKey(occurrenceId: string, optionId: string) {
  return 'picked:' + occurrenceId + '/' + optionId;
}

const optionKey = new RegExp(optionPattern);
const memoryKey = new RegExp('^' + choiceMemoryKey(occurrencePattern.slice(1, -1), optionPattern.slice(1)));

/** Atlas can ask about an option anywhere or at one placement. Story state always uses the latter. */
export function isChoiceHint(key: string) {
  return optionKey.test(key) || memoryKey.test(key);
}

export const newChoiceId = () => 'choice-point:' + crypto.randomUUID().replaceAll('-', '');
export const newOptionId = () => 'option:' + crypto.randomUUID().replaceAll('-', '');

export function isStateKey(key: string) {
  return (
    key.length > 0 &&
    key.length <= choiceLimits.key &&
    key.trim() === key &&
    (!key.startsWith('picked:') || memoryKey.test(key))
  );
}

export function isChoice(value: unknown): value is Choice {
  if (!Check(choiceSchema, value)) return false;
  const { options, min = 1, max = 1 } = value as Choice;
  if (min > max || max > options.length || new Set(options.map((o) => o.id)).size !== options.length) return false;
  return options.every(
    (o) =>
      (max === 1 || o.outcome.kind === 'continue') &&
      !o.effects?.some((effect) => effect.key.startsWith('picked:')) &&
      [o.visibleIf, o.enabledIf, o.effects].every((rules) => rules?.every(({ key }) => isStateKey(key)) ?? true),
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

export const variantDefinition = 'narrata-variant';
export const variantLimits = Object.freeze({ groups: 64, alternatives: 16, text: 8192 });
const prose = t.String({ minLength: 1, maxLength: variantLimits.text, pattern: '\\S' });
export const variantSchema = t.Object(
  {
    variantId: t.String({ pattern: '^variant:[0-9a-f]{32}$' }),
    alternatives: t.Array(
      t.Object(
        {
          id: t.String({ pattern: '^alternative:[0-9a-f]{32}$' }),
          when: t.Array(condition, { minItems: 1, maxItems: choiceLimits.rules }),
          text: prose,
        },
        closed,
      ),
      { minItems: 1, maxItems: variantLimits.alternatives },
    ),
  },
  closed,
);
export type Variant = t.Static<typeof variantSchema>;
export const newVariantId = () => 'variant:' + crypto.randomUUID().replaceAll('-', '');
export const newAlternativeId = () => 'alternative:' + crypto.randomUUID().replaceAll('-', '');

export function isVariant(value: unknown): value is Variant {
  if (!Check(variantSchema, value)) return false;
  const { alternatives } = value as Variant;
  return (
    new Set(alternatives.map((row) => row.id)).size === alternatives.length &&
    alternatives.every((row) => row.when.every(({ key }) => isStateKey(key)) && row.text.length <= variantLimits.text)
  );
}

export function variantBlock(markerId: string, variant: Variant, fallback: string): DocumentNode {
  if (
    !markerId ||
    markerId.length > 256 ||
    !isVariant(variant) ||
    !Check(prose, fallback) ||
    fallback.length > variantLimits.text
  )
    throw new Error('Invalid conditional passage');
  return {
    type: 'extensionBlock',
    attrs: { id: markerId, definition: variantDefinition, version: '1', fallback, payload: variant },
  };
}

/** The editor passes an untrusted extension payload. Validate it before treating it as a variant. */
export function readVariant(block: { type: string; attrs?: Readonly<Record<string, unknown>> }): Variant | null {
  const { definition, version, payload, id, fallback } = block.attrs ?? {};
  return block.type === 'extensionBlock' &&
    definition === variantDefinition &&
    version === '1' &&
    typeof id === 'string' &&
    id &&
    typeof fallback === 'string' &&
    fallback.length <= variantLimits.text &&
    Check(prose, fallback) &&
    isVariant(payload)
    ? payload
    : null;
}

export type StoryLocation = {
  markerId?: string;
  choicePointId?: string;
  optionId?: string;
  variantId?: string;
  alternativeId?: string;
  ruleGroup?: 'visibleIf' | 'enabledIf' | 'effects' | 'when';
  ruleRow?: number;
  rulePart?: 'key' | 'op' | 'value';
};

export class InvalidStoryBlock extends Error {
  readonly location: StoryLocation;
  constructor(block: DocumentNode) {
    super('Missing, repeated or invalid Gamebook block');
    const id = block.attrs?.id;
    this.location = typeof id === 'string' && id.length <= 256 ? { markerId: id } : {};
  }
}

/** Offsets are local to this body language. A saved position refers to a choice, never a translated block index. */
export type VariantPlacement = { point: number; variant: Variant };
export type Chapter = {
  blocks: readonly DocumentNode[];
  choices: Choice[];
  offsets: number[];
  variants: VariantPlacement[];
};

export function compileChapter(document: DocumentSnapshot): Chapter {
  const blocks = document.doc.content ?? [];
  const choices: Choice[] = [];
  const offsets: number[] = [];
  const variants: VariantPlacement[] = [];
  const occupied = new Set<string>();
  function claim(block: DocumentNode, id: string) {
    if (occupied.has(id)) throw new InvalidStoryBlock(block);
    occupied.add(id);
  }
  function rejectNested(block: DocumentNode) {
    for (const child of block.content ?? []) {
      if (child.attrs?.definition === choiceDefinition || child.attrs?.definition === variantDefinition)
        throw new InvalidStoryBlock(child);
      rejectNested(child);
    }
  }
  for (const [index, block] of blocks.entries()) {
    rejectNested(block);
    if (block.attrs?.definition === variantDefinition) {
      const variant = readVariant(block);
      if (!variant || variants.length >= variantLimits.groups || document.profile !== 'blocks')
        throw new InvalidStoryBlock(block);
      claim(block, variant.variantId);
      for (const alternative of variant.alternatives) claim(block, alternative.id);
      variants.push({ point: choices.length, variant });
      continue;
    }
    if (block.attrs?.definition !== choiceDefinition) continue;
    const point = readChoice(block);
    if (!point || choices.length >= choiceLimits.points || document.profile !== 'blocks')
      throw new InvalidStoryBlock(block);
    claim(block, point.choicePointId);
    for (const option of point.options) claim(block, option.id);
    choices.push(point);
    offsets.push(index);
  }
  return { blocks, choices, offsets, variants };
}

type Rule = Condition | Effect;

/** Rows are relative to the named rule list on a stable option or alternative. Never include private prose. */
function differingRule(
  ruleGroup: NonNullable<StoryLocation['ruleGroup']>,
  a: readonly Rule[] = [],
  b: readonly Rule[] = [],
): StoryLocation | null {
  for (let ruleRow = 0; ruleRow < Math.max(a.length, b.length); ruleRow++) {
    const x = a[ruleRow],
      y = b[ruleRow];
    for (const rulePart of ['key', 'op', 'value'] as const)
      if (x?.[rulePart] !== y?.[rulePart]) return { ruleGroup, ruleRow, rulePart };
  }
  return null;
}

function choiceMismatch(source: readonly Choice[], target: readonly Choice[]): StoryLocation | null {
  for (let i = 0; i < Math.max(source.length, target.length); i++) {
    const a = source[i],
      b = target[i];
    const choicePointId = (b ?? a)!.choicePointId;
    if (
      !a ||
      !b ||
      a.choicePointId !== b.choicePointId ||
      (a.min ?? 1) !== (b.min ?? 1) ||
      (a.max ?? 1) !== (b.max ?? 1)
    )
      return { choicePointId };
    for (let j = 0; j < Math.max(a.options.length, b.options.length); j++) {
      const x = a.options[j],
        y = b.options[j];
      const location = { choicePointId, optionId: (y ?? x)!.id };
      if (
        !x ||
        !y ||
        x.id !== y.id ||
        !!x.remember !== !!y.remember ||
        x.outcome.kind !== y.outcome.kind ||
        ('occurrenceId' in x.outcome &&
          'occurrenceId' in y.outcome &&
          x.outcome.occurrenceId !== y.outcome.occurrenceId)
      )
        return location;
      for (const name of ['visibleIf', 'enabledIf', 'effects'] as const) {
        const field = differingRule(name, x[name], y[name]);
        if (field) return { ...location, ...field };
      }
    }
  }
  return null;
}

export function sameChoices(a: readonly Choice[], b: readonly Choice[]): boolean {
  return !choiceMismatch(a, b);
}

export type StoryProgram = Pick<Chapter, 'choices' | 'variants'>;

/** Point at the translated decision when possible. Prose can move within a decision, never across it. */
export function storyMismatch(source: StoryProgram, target: StoryProgram): StoryLocation | null {
  const mismatch = choiceMismatch(source.choices, target.choices);
  if (mismatch) return mismatch;
  for (let i = 0; i < Math.max(source.variants.length, target.variants.length); i++) {
    const a = source.variants[i],
      b = target.variants[i];
    const variantId = (b ?? a)!.variant.variantId;
    if (!a || !b || a.variant.variantId !== b.variant.variantId || a.point !== b.point) return { variantId };
    const original = a.variant.alternatives,
      translated = b.variant.alternatives;
    for (let j = 0; j < Math.max(original.length, translated.length); j++) {
      const x = original[j],
        y = translated[j];
      const location = { variantId, alternativeId: (y ?? x)!.id };
      if (!x || !y || x.id !== y.id) return location;
      const field = differingRule('when', x.when, y.when);
      if (field) return { ...location, ...field };
    }
  }
  return null;
}
