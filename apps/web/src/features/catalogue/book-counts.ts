import { nativeOperationAvailability } from '../../subject/candidate-contract';
import { candidateContext } from '../pages/visit-host-port';
import { bookCountDefinition } from './statement-edit-application';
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
export type CountFailure = Extract<FactResult, { ok: false }>;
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
