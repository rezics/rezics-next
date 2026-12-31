import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { headRevision, identity, label, selected, selectionBounds } from './library-label-record.ts';
import { confirmed, invalid, revision, uncertain, unexpected } from './library-requests.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext, type AgentTool } from './runtime.ts';
import { requireReview, reviewHash, reviewSha256 } from './subject-review.ts';

const read = 'library_label.consolidation_result';
const item = t.Integer({ minimum: 0, maximum: 15 });
export const expiresAt = t.String({ pattern: '^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{3}Z$' });
export const destination = t.Union([t.Null(), t.Object({ ...identity.properties, effective: t.Boolean() }, closed)]);
export const stepKeys = t.Object(
  { apply: t.Array(id, selectionBounds), retry: t.Array(id, selectionBounds), cancel: id },
  closed,
);

export function validKeys(key: string, keys: Static<typeof stepKeys>, count: number) {
  return (
    keys.apply.length === count &&
    keys.retry.length === count &&
    new Set([key, keys.cancel, ...keys.apply, ...keys.retry]).size === 2 * count + 2
  );
}

const plan = t.Object(
  {
    confirmationId: id,
    confirmationKey: id,
    expiresAt,
    sourceLabel: label,
    targetLabel: label,
    selection: reviewSha256,
    items: t.Array(t.Object({ selected, target: destination }, closed), selectionBounds),
    keys: stepKeys,
  },
  closed,
);
type Plan = Static<typeof plan>;
const ticket = t.Object({ plan, planSha256: reviewSha256 }, closed);

// A digest catches changed evidence across CLI invocations. Approval and authority stay with the host and Kernel.
export function consolidationTicket(context: AgentContext, plan: Plan) {
  return { plan, planSha256: reviewHash(context, read, plan) };
}

const resultItem = t.Object(
  {
    item,
    selected: t.Optional(selected),
    status: t.Enum([
      'pending',
      'processing',
      'moved',
      'target_applied_source_retained',
      'capacity_limited',
      'changed',
      'inaccessible',
    ]),
    targetAssignment: t.Optional(identity),
    targetUnchanged: t.Optional(t.Boolean()),
    sourceUnassignRevision: t.Optional(headRevision),
  },
  closed,
);
const address = t.Object({ sourceLabelId: id, confirmationId: id }, closed);
const retained = t.Object(
  {
    ...address.properties,
    targetLabelId: id,
    expiresAt,
    status: t.Enum(['active', 'completed', 'cancelled']),
    items: t.Array(resultItem, selectionBounds),
  },
  closed,
);
type Retained = Static<typeof retained>;

function validItem(row: Static<typeof resultItem>, expected?: Plan['items'][number]) {
  const { status, selected, targetAssignment, targetUnchanged, sourceUnassignRevision } = row;
  if (!selected) return status === 'inaccessible' && Object.keys(row).length === 2;
  if (expected && !Value.Equal(selected, expected.selected)) return false;
  if (status === 'moved' ? sourceUnassignRevision !== selected.revision + 1 : sourceUnassignRevision !== undefined)
    return false;
  const accepted = status === 'moved' || status === 'target_applied_source_retained';
  if (!targetAssignment) return !accepted && targetUnchanged === undefined;
  if ((!accepted && status !== 'processing') || targetUnchanged === undefined) return false;
  if (!expected) return true;
  const before = expected.target;
  if (!before) return !targetUnchanged && targetAssignment.revision === 1;
  return (
    targetUnchanged === before.effective &&
    targetAssignment.id === before.id &&
    targetAssignment.revision === before.revision + (before.effective ? 0 : 1)
  );
}

function matches(value: Retained, expected: Static<typeof address>, plan?: Plan) {
  if (
    !Value.Check(retained, value) ||
    value.confirmationId !== expected.confirmationId ||
    value.sourceLabelId !== expected.sourceLabelId ||
    value.sourceLabelId === value.targetLabelId ||
    !Number.isFinite(Date.parse(value.expiresAt)) ||
    (plan &&
      (value.targetLabelId !== plan.targetLabel.id ||
        value.expiresAt !== plan.expiresAt ||
        value.items.length !== plan.items.length))
  )
    return false;
  const subjects = new Set<string>();
  let pending = false;
  let processing = false;
  for (const [index, row] of value.items.entries()) {
    if (row.item !== index || !validItem(row, plan?.items[index])) return false;
    if (!row.selected) continue;
    if (subjects.has(row.selected.subjectId)) return false;
    subjects.add(row.selected.subjectId);
    if (row.status === 'pending') pending = true;
    else if (pending || processing) return false;
    else if (row.status === 'processing') processing = true;
  }
  if (value.status === 'completed') return !pending && !processing;
  return value.status === 'cancelled' || pending || processing || subjects.size < value.items.length;
}

function report(value: Retained) {
  const processing = value.items.find((row) => row.status === 'processing');
  const pending = value.items.find((row) => row.status === 'pending');
  const withheld = value.items.some((row) => !row.selected);
  const next = processing
    ? { action: 'retry', item: processing.item }
    : value.status === 'active' && pending && !withheld
      ? { action: 'apply', item: pending.item }
      : null;
  const items = value.items.map((row) => {
    if (row.status !== 'moved' || !row.selected || !Value.Check(revision, row.sourceUnassignRevision)) return row;
    return {
      ...row,
      undo: { labelId: value.sourceLabelId, ...row.selected, revision: row.sourceUnassignRevision },
    };
  });
  return { ...value, items, withheld, next };
}

async function current(context: AgentContext, expected: Static<typeof address>, plan?: Plan) {
  const { sourceLabelId, confirmationId } = expected;
  const source = context.kernel().libraryLabels({ id: sourceLabelId });
  const response = await source.consolidations({ confirmationId }).get();
  const value = result(response);
  if (response.status !== 200 || !matches(value, expected, plan)) unexpected();
  return report(value);
}

const step = t.Object({ ...confirmed, ticket, item }, closed);
const cancel = t.Object({ ...confirmed, ticket }, closed);

async function advance(
  context: AgentContext,
  action: 'apply' | 'retry' | 'cancel',
  input: Static<typeof step> | Static<typeof cancel>,
) {
  const { key, ticket } = input;
  const { plan } = ticket;
  requireReview(context, read, plan, ticket.planSha256);
  const { keys, confirmationId, confirmationKey, items } = plan;
  const item = 'item' in input ? input.item : undefined;
  if (
    !validKeys(confirmationKey, keys, items.length) ||
    new Set(items.map((row) => row.selected.subjectId)).size !== items.length ||
    plan.sourceLabel.id === plan.targetLabel.id ||
    (action === 'cancel' ? key !== keys.cancel : item === undefined || key !== keys[action][item])
  )
    invalid('Use the exact plan, item and original key for this step.');
  if (!(Date.parse(plan.expiresAt) > Date.now()))
    throw new AgentError('This plan expired. Check both labels before a new review.', {
      code: 'review_expired',
      next: 'review_state',
    });
  const expected = { sourceLabelId: plan.sourceLabel.id, confirmationId };
  const before = await current(context, expected, plan);
  // A replay after a lost reply must never consume the next pending assignment.
  if (action === 'cancel' ? before.status !== 'active' : before.next?.action !== action || before.next?.item !== item)
    return { dispatched: false, result: before };

  const source = context.kernel().libraryLabels({ id: expected.sourceLabelId });
  const reply =
    action === 'cancel'
      ? await source.$cancelConsolidation.post({ confirmationId }, command(key))
      : action === 'retry'
        ? await source.$retryConsolidation.post({ confirmationId, item: item! }, command(key))
        : await source.$applyConsolidation.post({ confirmationId }, command(key));
  const value = result(reply);
  if (reply.status !== 200 || !matches(value, expected, plan) || (action === 'cancel' && value.status === 'active'))
    uncertain();
  return { dispatched: true, result: report(value) };
}

export function consolidationResultTools(context: AgentContext): AgentTool[] {
  return [
    tool(
      'library_label_consolidation_result',
      'Recover one retained result by sourceLabelId and confirmationId. Check each item, including partial moves. Save moved undo fields privately. Withheld items are unknown. A missing plan does not establish any movement.',
      address,
      (input) => current(context, input),
      { access: 'private', operations: [read] },
    ),
    tool(
      'library_label_consolidation_apply',
      'Approve advancing the complete confirmed plan by one native step. Use its ticket, next pending item number and keys.apply[item]. Kernel chooses the next pending item. Use one writer. Recheck result after uncertainty.',
      step,
      (input) => advance(context, 'apply', input),
      { access: 'discard', operations: [read, 'library_label.consolidation_apply'] },
    ),
    tool(
      'library_label_consolidation_retry',
      'Approve resuming one processing item with its ticket and keys.retry[item], even after cancellation. This reuses its original assignment receipts. Never retry a terminal row.',
      step,
      (input) => advance(context, 'retry', input),
      { access: 'discard', operations: [read, 'library_label.consolidation_retry'] },
    ),
    tool(
      'library_label_consolidation_cancel',
      'Confirm stopping pending moves with the ticket and keys.cancel. Keep committed effects. Reconcile any processing item separately.',
      cancel,
      (input) => advance(context, 'cancel', input),
      { access: 'draft', operations: [read, 'library_label.consolidation_cancel'] },
      'replace',
    ),
  ];
}
