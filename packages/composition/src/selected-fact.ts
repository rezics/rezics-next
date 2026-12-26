// SPDX-License-Identifier: Apache-2.0
import { readNativeSpoilerLevel } from '@rezics/filter';
import { PAGE_GLOBAL_CONTEXT } from './page-context.ts';

/** Only the Global reading is addressable. Revision and release belong to the assertion. */
export type SelectedFact = {
  kind: 'fact';
  subjectId: string;
  property: string;
  statementId: string;
  revision: number;
  release: string;
};

type Statement = {
  id: string;
  rank: string;
  property: { id: string; data_type: string };
  qualifiers: readonly { property: { id: string }; value: { type: string; content?: unknown } }[];
  rezics: { revision: number; release: string };
};

/** Compare only within an admitted Subject. Absence from a bounded relation preview proves no change. */
export function citedFactSelection<S extends Statement>(
  subject: { id: string; context: string; statements: Record<string, readonly S[]> },
  target: SelectedFact,
) {
  if (subject.id !== target.subjectId || subject.context !== PAGE_GLOBAL_CONTEXT) return 'unavailable';
  const field = subject.statements[target.property] ?? [];
  const matches = field.filter((row) => row.id === target.statementId);
  if (!matches.length) return 'absent';
  const row = matches[0]!;
  if (
    matches.length !== 1 ||
    row.property.id !== target.property ||
    row.property.data_type === 'document' ||
    row.property.data_type === 'media' ||
    row.rezics.revision !== target.revision ||
    row.rezics.release !== target.release ||
    row.qualifiers.some(
      (part) =>
        part.property.id === 'rezics:spoilerLevel' &&
        (part.value.type !== 'value' || readNativeSpoilerLevel(part.value.content) !== '0'),
    )
  )
    return 'unavailable';
  const best = field.some((other) => other.rank === 'preferred') ? 'preferred' : 'normal';
  if (row.rank === best) return 'current';
  return row.rank === 'deprecated' || row.rank === 'normal' ? 'changed' : 'unavailable';
}

/** A disclosed proposal can establish present non-selection, never its old value or selection history. */
export function citedProposalChanged(
  target: SelectedFact,
  revision: { revision: number; release: string },
  proposal: {
    candidate: string;
    property: string;
    context?: string;
    reading?: { selected: boolean; rank: string | null };
  },
) {
  return (
    revision.revision === target.revision &&
    revision.release === target.release &&
    proposal.candidate === target.statementId &&
    proposal.property === target.property &&
    proposal.context === PAGE_GLOBAL_CONTEXT &&
    !!proposal.reading &&
    ((!proposal.reading.selected && proposal.reading.rank === null) ||
      (proposal.reading.selected && proposal.reading.rank === 'deprecated'))
  );
}
