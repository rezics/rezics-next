import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import {
  choiceBlock,
  choiceLimits,
  compileChapter,
  newAlternativeId,
  newChoiceId,
  newOptionId,
  newVariantId,
  readChoice,
  readVariant,
  sameChoices,
  storyMismatch,
  variantBlock,
  variantLimits,
  type Choice,
  type Condition,
  type Effect,
  type Variant,
} from '@rezics/narrata';

export function independentChoice(point: Choice): Choice {
  return { ...point, choicePointId: newChoiceId(), options: point.options.map((o) => ({ ...o, id: newOptionId() })) };
}

export function independentVariant(variant: Variant): Variant {
  return {
    ...variant,
    variantId: newVariantId(),
    alternatives: variant.alternatives.map((a) => ({ ...a, id: newAlternativeId() })),
  };
}

type Passage = { id: string; marker: string; offset: number; fallback: string } & (
  | { kind: 'choice'; choice: Choice }
  | { kind: 'variant'; variant: Variant }
);

function passages(body: DocumentSnapshot) {
  const { blocks } = compileChapter(body);
  const prose: DocumentNode[] = [];
  const story: Passage[] = [];
  for (const block of blocks) {
    const choice = readChoice(block);
    const variant = readVariant(block);
    const marker = String(block.attrs?.id);
    const offset = prose.length;
    if (choice)
      story.push({
        kind: 'choice',
        id: choice.choicePointId,
        marker,
        offset,
        choice,
        fallback: String(block.attrs?.fallback ?? ''),
      });
    else if (variant)
      story.push({
        kind: 'variant',
        id: variant.variantId,
        marker,
        offset,
        variant,
        fallback: String(block.attrs?.fallback),
      });
    else prose.push(block);
  }
  return { story, prose };
}

type FieldKind = 'label' | 'reply' | 'disabledReason' | 'fallback' | 'alternative';
export type TranslationField = {
  id: string;
  kind: FieldKind;
  source: string;
  local: string;
  required: boolean;
  limit: number;
};

function wording(passage: Passage) {
  const fields = new Map<string, TranslationField>();
  function field(id: string, kind: FieldKind, source = '', limit: number = choiceLimits.label) {
    const key = id + '/' + kind;
    fields.set(key, {
      id: key,
      kind,
      source,
      local: '',
      required: kind !== 'reply' && kind !== 'disabledReason',
      limit,
    });
  }
  if (passage.kind === 'choice') {
    for (const option of passage.choice.options) {
      field(option.id, 'label', option.label);
      field(option.id, 'reply', option.reply, choiceLimits.reply);
      field(option.id, 'disabledReason', option.disabledReason);
    }
  } else {
    field(passage.id, 'fallback', passage.fallback, variantLimits.text);
    for (const alt of passage.variant.alternatives) field(alt.id, 'alternative', alt.text, variantLimits.text);
  }
  return fields;
}

function different(a: Passage, b: Passage) {
  if (a.kind === 'choice' && b.kind === 'choice') return !sameChoices([a.choice], [b.choice]);
  if (a.kind === 'variant' && b.kind === 'variant') {
    const program = (variant: Variant) => ({ choices: [], variants: [{ point: 0, variant }] });
    return !!storyMismatch(program(a.variant), program(b.variant));
  }
  return true;
}

type Difference = 'newBlock' | 'moved' | 'outcome' | 'remember' | 'visibleIf' | 'enabledIf' | 'effect' | 'when';

function changes(original: Passage, local: Passage | undefined) {
  const rows = new Map<string, Difference[]>();
  const sameRules = (a?: readonly (Condition | Effect)[], b?: readonly (Condition | Effect)[]) => {
    const sequence = (list?: readonly (Condition | Effect)[]) =>
      JSON.stringify((list ?? []).map(({ key, op, value }) => [key, op, value]));
    return sequence(a) === sequence(b);
  };
  if (original.kind === 'choice' && local?.kind === 'choice') {
    const before = local.choice.options;
    original.choice.options.forEach((option, index) => {
      const row: Difference[] = [];
      const record = before.find((item) => item.id === option.id);
      if (!record) row.push('newBlock');
      else {
        if (before[index] !== record) row.push('moved');
        const to = option.outcome;
        const from = record.outcome;
        if (
          to.kind !== from.kind ||
          ('occurrenceId' in to && 'occurrenceId' in from && to.occurrenceId !== from.occurrenceId)
        )
          row.push('outcome');
        if (!!option.remember !== !!record.remember) row.push('remember');
        for (const name of ['visibleIf', 'enabledIf'] as const)
          if (!sameRules(option[name], record[name])) row.push(name);
        if (!sameRules(option.effects, record.effects)) row.push('effect');
      }
      rows.set(option.id + '/label', row);
    });
  }
  if (original.kind === 'variant' && local?.kind === 'variant') {
    const before = local.variant.alternatives;
    original.variant.alternatives.forEach((alt, index) => {
      const record = before.find((item) => item.id === alt.id);
      const row: Difference[] = [];
      if (!record) row.push('newBlock');
      else {
        if (before[index] !== record) row.push('moved');
        if (!sameRules(alt.when, record.when)) row.push('when');
      }
      rows.set(alt.id + '/alternative', row);
    });
  }
  return rows;
}

/** Text follows stable identities. Reordering program blocks reuses the translated slots in reading order.
 * A new block takes its source offset between surviving slots. No translated paragraph or embed is rewritten. */
export function planTranslation(source: DocumentSnapshot, target: DocumentSnapshot) {
  const { story } = passages(source);
  const { story: translated, prose } = passages(target);
  const local = new Map(translated.map((p, index) => [p.id, { ...p, index }]));
  const sourceIds = new Set(story.map((p) => p.id));
  const positions = translated.filter((p) => sourceIds.has(p.id)).map((p) => p.offset);
  const available = new Map(translated.flatMap((p) => [...wording(p).entries()]));
  let position = 0;
  let offset = 0;
  const rows = story.map((p, index) => {
    const match = local.get(p.id);
    offset = match ? positions[position++]! : Math.max(offset, Math.min(p.offset, positions[position] ?? prose.length));
    const fields: TranslationField[] = [];
    for (const field of wording(p).values()) {
      const text = available.get(field.id)?.source ?? '';
      available.delete(field.id);
      if (field.source || text) fields.push({ ...field, local: text });
    }
    return {
      passage: p,
      previous: match,
      differences: changes(p, match),
      marker: match?.marker ?? crypto.randomUUID(),
      offset,
      fields,
      change: !match ? 'newBlock' : different(p, match) ? 'updated' : match.index !== index ? 'moved' : null,
    } as const;
  });
  // Deleted wording is never published as ordinary prose. Require an explicit review before dropping it.
  const removed = [...available.values()].map((f) => f.source).filter(Boolean);
  return { target, prose, rows, removed };
}
export type TranslationPlan = ReturnType<typeof planTranslation>;

export function applyTranslation(plan: TranslationPlan, edits: ReadonlyMap<string, string>, acceptRemoval = false) {
  if (plan.removed.length && !acceptRemoval) throw new Error('Unreviewed translation removal');
  const { target, prose, rows } = plan;
  const content: DocumentNode[] = [];
  let previous = 0;
  for (const { passage, previous: prior, offset, fields, marker } of rows) {
    content.push(...prose.slice(previous, offset));
    previous = offset;
    const values = new Map(fields.map((f) => [f.id, edits.get(f.id)?.trim() ?? f.local]));
    if (passage.kind === 'choice') {
      const options = passage.choice.options.map(
        ({ label: _label, reply: _reply, disabledReason: _reason, ...option }) => {
          const label = values.get(option.id + '/label')!;
          const reply = values.get(option.id + '/reply');
          const disabledReason = values.get(option.id + '/disabledReason');
          return { ...option, label, ...(reply ? { reply } : {}), ...(disabledReason ? { disabledReason } : {}) };
        },
      );
      const sameLabels =
        prior?.kind === 'choice' &&
        prior.choice.options.length === options.length &&
        prior.choice.options.every((option, index) => option.label === options[index]?.label);
      const fallback = sameLabels ? prior.fallback : options.map((o) => o.label).join(' / ');
      content.push(choiceBlock(marker, { ...passage.choice, options }, fallback));
    } else {
      const alternatives = passage.variant.alternatives.map((a) => ({
        ...a,
        text: values.get(a.id + '/alternative')!,
      }));
      content.push(variantBlock(marker, { ...passage.variant, alternatives }, values.get(passage.id + '/fallback')!));
    }
  }
  content.push(...prose.slice(previous));
  return { ...target, doc: { ...target.doc, content } };
}
