import { bookCountProperties, isBookCount as isBookCountProperty } from '../../subject/book-count-properties';
import type { KernelClient } from '@rezics/client';
import { nativeOperationAvailability } from '../../subject/candidate-contract';
import { candidateContext, candidateFailure } from '../pages/visit-host-port';
import {
  bookCountDefinition,
  editorUuid,
  readStatementEditor,
  validateStatement,
  violations,
} from './statement-edit-application';
import type { EditorRead, StatementInput } from './statement-editor-contract';
import { referenceGroupFingerprint } from './reference-reuse';
import { stageFact, type FactDraft, type FactResult, type FactsCurrent } from './subject-facts';

export type CountChange = {
  property: string;
  key: string;
  expectedCandidate: string | null;
  statement: StatementInput | null;
};
export type CountCommand = { id: string; changes: CountChange[] };
export type CountReceipt = {
  ok: true;
  property: string;
  candidate: string | null;
  revision: number;
  endedMaintenance?: FactDraft['countChange'];
};
type CountFailure = Extract<FactResult, { ok: false }>;
export type CountResponse = { results: (CountReceipt | CountFailure)[]; read?: EditorRead };

export function canSaveCounts(read: FactsCurrent) {
  const { subject, account } = read.public;
  return (
    !account &&
    subject.context === candidateContext &&
    (subject.type === 'schema:Book' || subject.type === 'bf:Instance') &&
    read.actions?.subject.state === 'available' &&
    nativeOperationAvailability(read.actions.context, 'statement:propose', 'subject.edit_count') === 'allowed'
  );
}

export function isBookCount(read: FactsCurrent, property: string) {
  return (
    read.release.types[read.public.subject.type]?.properties.includes(property) === true &&
    bookCountDefinition(property, read.release.properties[property])
  );
}

/** A source link may survive a stop or a manual edit. Only this selection's observation counts. */
export function maintainedCount(read: FactsCurrent, property: string, source: string | null) {
  const { subject, maintainedWordCount } = read.public;
  const selected = subject.statements[property] ?? [];
  return (
    property === 'schema:wordCount' &&
    subject.type === 'schema:Book' &&
    subject.context === candidateContext &&
    !!source &&
    source === maintainedWordCount &&
    selected.length === 1 &&
    selected[0]?.id === source &&
    selected[0].rank !== 'deprecated'
  );
}

export function amountOf(statement: Pick<StatementInput, 'value'>) {
  const value = statement.value.type === 'value' ? statement.value.content : undefined;
  if (
    value &&
    typeof value === 'object' &&
    'unit' in value &&
    value.unit === '1' &&
    'amount' in value &&
    typeof value.amount === 'string' &&
    /^\+?\d+$/.test(value.amount)
  )
    return value.amount.replace(/^\+?0*(?=\d)/, '');
}

/** A new number does not inherit the old evidence. Leave edited and newly added groups alone. */
export function editCountStatement(draft: FactDraft, statement: StatementInput): FactDraft {
  const next: FactDraft = { ...draft, statement, countChange: 'set', result: undefined, command: undefined };
  if (draft.serial && amountOf(statement) !== String(draft.serial.source.estimates.chapterCount))
    next.serial = undefined;
  if (!draft.baseline || draft.statement.value === statement.value) return next;
  const original = amountOf(draft.baseline);
  if (original === undefined) return next;
  if (amountOf(statement) === original) {
    const saved = draft.countSources;
    if (saved && statement.references === saved.retained) next.statement = { ...statement, references: saved.original };
    next.countSources = undefined;
  } else if (amountOf(draft.statement) === original && statement.references.length) {
    const previous = new Set(draft.baseline.references.map(referenceGroupFingerprint));
    const retained = statement.references.filter((group) => !previous.has(referenceGroupFingerprint(group)));
    if (retained.length !== statement.references.length) {
      next.countSources = { original: statement.references, retained };
      next.statement = { ...statement, references: retained };
    }
  }
  return next;
}

// Start from the visible selection so ordinary review and expectedCandidate still apply.
export function stageCountEstimate(read: FactsCurrent, property: string, amount: number) {
  if (!isBookCount(read, property) || !Number.isSafeInteger(amount) || amount < 0) return null;
  const selected = read.public.subject.statements[property] ?? [];
  if (selected.length > 1) return null;
  const draft = stageFact(read, property, selected[0]?.id ?? null);
  if (!draft) return null;
  draft.countChange = 'set';
  if (amountOf(draft.statement) === String(amount)) return draft;
  return editCountStatement(draft, {
    ...draft.statement,
    value: { type: 'value', content: { amount: `+${amount}`, unit: '1' } },
  });
}

/** An absent field and a zero-valued statement have different preconditions. Never rebase silently. */
export function countConflict(read: FactsCurrent, draft: FactDraft) {
  const values = read.public.subject.statements[draft.property] ?? [];
  return (
    !!draft.countChange &&
    (values.length > 1 ||
      (values[0]?.id ?? null) !== draft.source ||
      (draft.countChange === 'keep' && !maintainedCount(read, draft.property, draft.source)))
  );
}

export function countIsCurrent(read: FactsCurrent, receipt: CountReceipt) {
  const subject = read.public.subject;
  if (
    !isBookCount(read, receipt.property) ||
    !Number.isSafeInteger(subject.revision) ||
    subject.revision < receipt.revision
  )
    return false;
  const selected = subject.statements[receipt.property] ?? [];
  return receipt.candidate === null
    ? selected.length === 0
    : selected.length === 1 &&
        selected[0]?.id === receipt.candidate &&
        selected[0].property.id === receipt.property &&
        (selected[0].rank === 'normal' || selected[0].rank === 'preferred');
}

const uuid = (value: unknown): value is string => typeof value === 'string' && editorUuid.test(value);

export function countCommandInput(value: unknown): CountCommand {
  if (!value || typeof value !== 'object') throw new Error('Invalid count edit');
  const { id, changes } = value as CountCommand;
  if (!uuid(id) || !Array.isArray(changes) || !changes.length || changes.length > bookCountProperties.length)
    throw new Error('Invalid count edit');
  const seen = new Set<string>();
  for (const change of changes) {
    if (!change || typeof change !== 'object') throw new Error('Invalid count change');
    const { key, property, expectedCandidate, statement } = change;
    if (
      !uuid(key) ||
      !isBookCountProperty(property) ||
      seen.has(property) ||
      (expectedCandidate !== null && !uuid(expectedCandidate)) ||
      (statement === null
        ? expectedCandidate === null
        : statement?.property?.id !== property ||
          statement.value?.type !== 'value' ||
          validateStatement(statement).length > 0)
    )
      throw new Error('Invalid count change');
    seen.add(property);
  }
  return { id, changes };
}

async function writeCount(
  client: KernelClient,
  authorization: string,
  id: string,
  { property, expectedCandidate, statement, key }: CountChange,
): Promise<{ result: CountReceipt | CountFailure; session?: string }> {
  try {
    if (!isBookCountProperty(property)) return { result: { ok: false, reason: 'invalid' } };
    const headers = { authorization, 'idempotency-key': JSON.stringify(key) };
    const response = await client
      .subjects({ id })
      .counts.patch(
        { property, expectedCandidate, statement },
        { headers, fetch: { cache: 'no-store', redirect: 'manual' } },
      );
    if (response.status !== 200 || !response.data) {
      if (response.status === 412) return { result: { ok: false, reason: 'stale' } };
      if (response.status < 400 || response.status >= 500) return { result: { ok: false, reason: 'uncertain' } };
      if (response.status === 404) return { result: { ok: false, reason: 'denied' } };
      const errors = violations(response.error?.value);
      return { result: { ...candidateFailure(response.status), ...(errors ? { errors } : {}) } };
    }
    const receipt = response.data;
    if (
      receipt.subject !== id ||
      receipt.property !== property ||
      !Number.isSafeInteger(receipt.revision) ||
      receipt.revision < 1 ||
      (statement === null ? receipt.candidate !== null : !uuid(receipt.candidate))
    )
      return { result: { ok: false, reason: 'uncertain' } };
    const session = new Headers(response.headers).get('rezics-session-token');
    return {
      result: { ok: true, property, candidate: receipt.candidate, revision: receipt.revision },
      ...(session ? { session } : {}),
    };
  } catch {
    return { result: { ok: false, reason: 'uncertain' } };
  }
}

/** Independent writes share one anonymous read at or after the newest acknowledged revision. */
export async function saveBookCounts(
  client: KernelClient,
  authorization: string,
  { id, changes }: CountCommand,
): Promise<CountResponse> {
  const writes = await Promise.all(changes.map((change) => writeCount(client, authorization, id, change)));
  const results = writes.map(({ result }) => result);
  if (!results.some((item) => item.ok || item.reason === 'stale')) return { results };
  let revision = 0;
  let session: string | undefined;
  for (const write of writes)
    if (write.result.ok && write.result.revision > revision) {
      revision = write.result.revision;
      session = write.session;
    }
  const read = await readStatementEditor(client, { id }, authorization, session);
  if (read.ok && (read.public.subject.context !== candidateContext || read.public.subject.revision < revision))
    return { results, read: { ok: false, reason: 'stale' } };
  return { results, read };
}

/** Keep the original field, baseline and idempotency key on an uncertain retry. */
export async function sendCountDrafts(
  read: FactsCurrent,
  drafts: FactDraft[],
  save: (command: CountCommand) => Promise<CountResponse>,
) {
  const pending = drafts.filter((draft) => draft.included && draft.countChange && draft.command && !draft.result?.ok);
  if (!pending.length) return;
  const { id, type } = read.public.subject;
  const changes = pending.map((draft) => ({
    key: draft.command!.key,
    property: draft.property,
    expectedCandidate: draft.source,
    statement: draft.countChange === 'clear' ? null : draft.command!.statement,
  }));
  let reply: CountResponse;
  try {
    reply = pending.every(
      (draft) => draft.command!.id === id && draft.command!.statement.property.id === draft.property,
    )
      ? await save({ id, changes })
      : { results: pending.map(() => ({ ok: false, reason: 'stale' }) as const) };
  } catch {
    reply = { results: [] };
  }
  const receipts: CountReceipt[] = [];
  const updates = new Map<FactDraft, FactDraft | null>();
  for (const [index, draft] of pending.entries()) {
    const result = reply.results[index];
    if (
      result?.ok &&
      result.property === draft.property &&
      (result.candidate === null) === (draft.countChange === 'clear')
    ) {
      receipts.push(
        draft.countChange === 'keep' || maintainedCount(read, draft.property, draft.source)
          ? { ...result, endedMaintenance: draft.countChange }
          : result,
      );
      updates.set(draft, null);
      continue;
    }
    const failure: CountFailure = result && !result.ok ? result : { ok: false, reason: 'uncertain' };
    const retry = failure.reason === 'uncertain' || failure.reason === 'unavailable';
    updates.set(draft, { ...draft, command: retry ? draft.command : undefined, result: failure });
  }
  let next = reply.read;
  if (next?.ok) {
    const subject = next.public.subject;
    if (
      next.public.account ||
      subject.id !== id ||
      subject.type !== type ||
      subject.context !== candidateContext ||
      !Number.isSafeInteger(subject.revision) ||
      subject.revision < read.public.subject.revision
    )
      next = { ok: false, reason: 'stale' };
  }
  return {
    receipts,
    read: next,
    apply: (previous: FactDraft[]) =>
      previous.flatMap((draft) => (updates.has(draft) ? (updates.get(draft) ?? []) : draft)),
  };
}
