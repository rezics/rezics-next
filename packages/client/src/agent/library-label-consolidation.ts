import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { reviewed } from './library-entry-record.ts';
import { identity, label, selected, selectionBounds } from './library-label-record.ts';
import {
  consolidationResultTools,
  consolidationTicket,
  destination,
  expiresAt,
  stepKeys,
  validKeys,
} from './library-label-plan.ts';
import { confirmed, invalid, uncertain, unexpected } from './library-requests.ts';
import { closed, command, id, result, tool, type AgentContext, type AgentTool } from './runtime.ts';
import { requireReview, reviewSha256 } from './subject-review.ts';

const confirm = 'library_label.consolidation_confirm';
const request = t.Object(
  { sourceLabelId: id, targetLabelId: id, items: t.Array(selected, selectionBounds) },
  closed,
);
const parents = { sourceLabel: label, targetLabel: label, selection: reviewSha256 };
const binding = t.String({ pattern: '^[0-9a-f]{66}$' });
const pageItem = t.Object(
  {
    selected,
    subjectBinding: t.Union([binding, t.Null()]),
    source: destination,
    target: destination,
    outcome: t.Enum(['movable', 'already_on_target', 'capacity_limited', 'inaccessible', 'missing', 'changed']),
  },
  closed,
);
const reviewPage = t.Object(
  {
    ...parents,
    items: t.Array(pageItem, { minItems: 1, maxItems: 4 }),
    next: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
  },
  closed,
);
const evidence = t.Object(
  {
    ...parents,
    items: t.Array(
      t.Object(
        {
          selected,
          subjectBinding: binding,
          source: t.Object({ ...identity.properties, effective: t.Literal(true) }, closed),
          target: destination,
          outcome: t.Enum(['movable', 'already_on_target']),
        },
        closed,
      ),
      selectionBounds,
    ),
  },
  closed,
);
const review = t.Object({ evidence, keys: stepKeys }, closed);
const confirmation = t.Object(
  {
    confirmationId: id,
    status: t.Literal('active'),
    expiresAt,
    itemCount: t.Integer({ minimum: 1, maximum: 16 }),
  },
  closed,
);

// A changed assignment can still exist. Only an exact, effective source may be moved.
function consistent({ selected, source, target, outcome, subjectBinding }: Static<typeof pageItem>) {
  if (outcome === 'inaccessible') return subjectBinding === null && source === null && target === null;
  if ((subjectBinding !== null) !== (outcome === 'movable' || outcome === 'already_on_target')) return false;
  if (!source) return outcome === 'missing';
  if (source.id !== selected.assignmentId || source.revision !== selected.revision) return outcome === 'changed';
  if (!source.effective) return outcome === 'missing';
  if (target?.effective) return outcome === 'already_on_target';
  return outcome === 'movable' || outcome === 'capacity_limited';
}

function checkSelection({ sourceLabelId, targetLabelId, items }: Static<typeof request>) {
  if (sourceLabelId === targetLabelId || new Set(items.map((item) => item.subjectId)).size !== items.length)
    invalid('Choose distinct labels and one assignment per selected Subject.');
}

async function inspect(context: AgentContext, input: Static<typeof request>) {
  checkSelection(input);
  const { sourceLabelId, targetLabelId, items } = input;
  const source = context.kernel().libraryLabels({ id: sourceLabelId });
  const observed: Static<typeof pageItem>[] = [];
  const cursors = new Set<string>();
  let first: Pick<Static<typeof reviewPage>, keyof typeof parents> | undefined;
  let cursor: string | null = null;
  // Four native pages at most. Refuse a missing, extra or reordered row anywhere in the review.
  for (let offset = 0; offset < items.length; offset += 4) {
    const body: Parameters<typeof source.$reviewConsolidation.post>[0] = {
      targetLabelId,
      items,
      limit: 4,
      ...(cursor !== null && { cursor }),
    };
    if (new TextEncoder().encode(JSON.stringify(body)).length > 8192) unexpected();
    const response = await source.$reviewConsolidation.post(body);
    const page = result(response);
    if (response.status !== 200 || !Value.Check(reviewPage, page)) unexpected();
    const { sourceLabel, targetLabel, selection, next } = page;
    const head = { sourceLabel, targetLabel, selection };
    if (
      sourceLabel.id !== sourceLabelId ||
      targetLabel.id !== targetLabelId ||
      (first && !Value.Equal(first, head)) ||
      page.items.length !== Math.min(4, items.length - offset) ||
      page.items.some((row, i) => !Value.Equal(row.selected, items[offset + i]) || !consistent(row)) ||
      (next === null) !== (offset + page.items.length === items.length) ||
      (next && cursors.has(next))
    )
      unexpected();
    first ??= head;
    observed.push(...page.items);
    if (next) cursors.add(next);
    cursor = next;
  }
  const observation = { ...first, items: observed };
  if (!Value.Check(evidence, observation)) return { observation, command: null };
  const keys = {
    apply: items.map(() => crypto.randomUUID()),
    retry: items.map(() => crypto.randomUUID()),
    cancel: crypto.randomUUID(),
  };
  return { command: reviewed(context, confirm, { evidence: observation, keys }) };
}

export function consolidationTools(context: AgentContext): AgentTool[] {
  return [
    tool(
      'library_label_consolidation_review',
      'Review 1–16 explicit source assignments for one different target label. Reads all selected rows in order, up to four pages. If command is null, inspect blocked rows and request a new review of the intended subset. Never remove items from evidence.',
      request,
      (input) => inspect(context, input),
      { access: 'private', operations: ['library_label.consolidation_review'] },
    ),
    tool(
      'library_label_consolidation_confirm',
      'Approve the complete review, including source removals even when already on target. Pass the unchanged command with confirmed and removeSourceConfirmed. Stores a 15-minute plan without moving anything. Save ticket privately. A lost reply needs the original command.',
      t.Object({ ...confirmed, review, reviewSha256, removeSourceConfirmed: t.Literal(true) }, closed),
      async ({ key, review, reviewSha256 }) => {
        requireReview(context, confirm, { key, review }, reviewSha256);
        const { evidence, keys } = review;
        const { sourceLabel, targetLabel, items } = evidence;
        checkSelection({
          sourceLabelId: sourceLabel.id,
          targetLabelId: targetLabel.id,
          items: items.map((i) => i.selected),
        });
        if (!validKeys(key, keys, items.length) || !items.every(consistent))
          invalid('Check every source, target and distinct key in the original review.');
        const source = context.kernel().libraryLabels({ id: sourceLabel.id });
        const response = await source.$confirmConsolidation.post(evidence, command(key));
        const receipt = result(response);
        if (
          response.status !== 201 ||
          !Value.Check(confirmation, receipt) ||
          !Number.isFinite(Date.parse(receipt.expiresAt)) ||
          receipt.itemCount !== items.length
        )
          uncertain();
        const ticket = consolidationTicket(context, {
          confirmationId: receipt.confirmationId,
          expiresAt: receipt.expiresAt,
          confirmationKey: key,
          sourceLabel,
          targetLabel,
          selection: evidence.selection,
          items: items.map(({ selected, target }) => ({ selected, target })),
          keys,
        });
        return { receipt, ticket: Date.parse(receipt.expiresAt) > Date.now() ? ticket : null };
      },
      { access: 'discard', operations: [confirm] },
    ),
    ...consolidationResultTools(context),
  ];
}
