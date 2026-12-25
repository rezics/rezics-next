import type { NativeArchiveResults } from './native';
import type { ArchiveReviewItem } from './native';
import {
  ownRecoveryPage,
  recoveryPageLimit,
  recoverySelectionLimit,
  type RecoveryChoice,
  type RecoverySection,
} from './selection';

type NativeResult = NativeArchiveResults['results'][number];
type ResultContext = Omit<NativeArchiveResults, 'results'>;
export type SelectedResult = Pick<NativeResult, 'ordinal' | 'section' | 'status'> & {
  subjectId: string | null;
  labelId?: string;
  sessionId?: string;
  fields?: Record<string, 'accepted' | 'unchanged' | 'preserved' | 'cleared'>;
  provider?: string;
  recordId?: string;
};

const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const supported = new Set<RecoverySection>([
  'entries',
  'labels',
  'assignments',
  'annotations',
  'journals',
  'provenance',
]);

/** Only a checkpointed native receipt may supply a successful canonical destination. */
function destination(row: NativeResult): string | null {
  if (row.status !== 'acknowledged' || row.result === null) return null;
  const expected = row.section === 'entries' ? 'entry.put' : row.section === 'assignments' ? 'label.assign' : null;
  if (expected === null || row.result.effect !== expected) return null;
  const id = row.result.subjectId;
  return typeof id === 'string' && subjectId.test(id) ? id : null;
}

// Kernel publishes personal outcomes in place of the internal acknowledgement status.
// A no-op without a checkpointed effect has no destination. Never infer one from archive IDs.
function personalResult(row: NativeResult, choice: ArchiveReviewItem): SelectedResult | null {
  if (!('fields' in choice)) return null;
  const { ordinal, section, status, result } = row;
  const item: SelectedResult = { ordinal, section, status, subjectId: null };
  if (status !== 'accepted' && status !== 'unchanged') return item;
  const unknown: SelectedResult = { ordinal, section, status: 'unknown', subjectId: null };
  if (result?.outcome !== status || !subjectId.test(choice.subjectId)) return unknown;
  const fields: NonNullable<SelectedResult['fields']> = {};
  if (result.fields && typeof result.fields === 'object') {
    for (const [field, operation] of Object.entries(choice.fields)) {
      const outcome = (result.fields as Record<string, unknown>)[field];
      if (outcome === 'unchanged' || outcome === 'preserved') fields[field] = outcome;
      if (outcome === 'accepted' && operation === 'set') fields[field] = 'accepted';
      if ((outcome === 'accepted' || outcome === 'cleared') && operation === 'clear') fields[field] = 'cleared';
    }
  }
  if (Object.keys(fields).length) item.fields = fields;
  if (status === 'unchanged' && !result.effect) return item;

  if (choice.kind === 'journal') {
    if (
      result.effect !== 'progress_session.journal' ||
      result.sessionId !== choice.sessionId ||
      !subjectId.test(choice.sessionId)
    )
      return unknown;
    item.sessionId = choice.sessionId;
  } else {
    if (result.subjectId !== choice.subjectId) return unknown;
    if (choice.kind === 'annotation') {
      if (result.effect !== 'entry.annotations.save' || result.incarnationId !== choice.incarnationId) return unknown;
    } else {
      if (
        result.effect !== 'entry.source-observation.' + choice.action ||
        result.provider !== choice.provider ||
        result.recordId !== choice.recordId
      )
        return unknown;
      item.provider = choice.provider;
      item.recordId = choice.recordId;
    }
  }
  item.subjectId = choice.subjectId;
  return item;
}

/**
 * Project one supplied native page, in supplied order, for the original confirmed selection.
 * Never retain arbitrary result JSON: an unresolved response may contain a progressSession or
 * completedEpisodes before the native receipt has been checkpointed. Neither is recovery here.
 * This projection grants no permission to release the original recoverable command.
 */
export function selectedArchiveRecoveryResults(
  page: NativeArchiveResults,
  selection: readonly Pick<RecoveryChoice<ArchiveReviewItem>, 'ordinal' | 'section' | 'choice'>[],
) {
  if (page.results.length > recoveryPageLimit) throw new Error('page_limit');
  if (selection.length > recoverySelectionLimit) throw new Error('selection_limit');
  const selected = new Map<number, Pick<RecoveryChoice<ArchiveReviewItem>, 'section' | 'choice'>>();
  for (const choice of selection) {
    if (
      !Number.isSafeInteger(choice.ordinal) ||
      choice.ordinal < 0 ||
      selected.has(choice.ordinal) ||
      !supported.has(choice.section)
    )
      throw new Error('invalid_selection');
    selected.set(choice.ordinal, choice);
  }
  const rows: SelectedResult[] = [];
  for (const row of page.results) {
    const selectedChoice = selected.get(row.ordinal);
    if (selectedChoice?.section !== row.section) continue;
    const personal = personalResult(row, selectedChoice.choice);
    if (personal) {
      rows.push(personal);
      continue;
    }
    const labelId =
      row.status === 'acknowledged' &&
      row.section === 'labels' &&
      row.result?.effect === 'label.create' &&
      typeof row.result.labelId === 'string'
        ? row.result.labelId
        : undefined;
    rows.push({
      ordinal: row.ordinal,
      section: row.section,
      status: row.status,
      subjectId: destination(row),
      ...(labelId === undefined ? {} : { labelId }),
    });
  }
  const context: ResultContext = { uploadId: page.uploadId, state: page.state, next: page.next };
  return ownRecoveryPage({ rows, context });
}
