import {
  isShelfStatusFile,
  type AgentHandoffContext,
  type AgentHandoffProposal,
} from '@rezics/operations/agent-handoff';
import type { BulkStatusReadResult } from '../bulk-status';
import type { PersonalLibraryEntry } from './entries-read';
import { inventoryRow } from './inventory/csv';
import type { readSelectionPage } from './selection-page';
import { matchesShelfLabelEntry } from './shelf-label-request';

type Context = Extract<AgentHandoffContext, { kind: 'shelfStatus' }>;
export type StatusSuggestion = Extract<AgentHandoffProposal, { kind: 'shelfStatus' }>;
export type StatusChoice = { id: string; label: { text: string; lang: string } };
type Target = Pick<PersonalLibraryEntry, 'subjectId' | 'revision' | 'incarnationId' | 'state' | 'audience'>;
export type StatusSelection = { state: string; targets: readonly Target[] };
export type StatusSource = {
  viewer: string;
  entries: readonly PersonalLibraryEntry[];
  choices: readonly StatusChoice[];
  current: () => boolean;
};

function excerpt(text: string, limit: number) {
  const characters = Array.from(text.replace(/[\p{Cc}\u2028-\u202e\u2066-\u2069]+/gu, ' ').trim());
  return characters.length > limit ? characters.slice(0, limit - 1).join('') + '…' : characters.join('');
}

/** Retain the shelf's numbering even for works whose title is unavailable. Never send an ID as a label. */
export function statusContext(source: StatusSource, untitled: string): Context {
  return {
    kind: 'shelfStatus',
    states: source.choices.map(({ id, label }) => ({ id, label: excerpt(label.text, 128) })),
    items: source.entries.map((entry, index) => {
      const row = inventoryRow(entry);
      const edition = row && excerpt(row.edition, 128);
      return {
        number: index + 1,
        title: (row && excerpt(row.title, 256)) || untitled,
        ...(edition && { edition }),
        state: entry.state,
      };
    }),
  };
}

/** Match every file target to one selected entry. A mismatched or missing row rejects the whole file. */
export function matchStatusFile(source: StatusSource, input: unknown): StatusSuggestion | null {
  if (!isShelfStatusFile(input) || input.accountId !== source.viewer) return null;
  if (!source.choices.some(({ id }) => id === input.state)) return null;
  const numbers: number[] = [];
  for (const target of input.targets) {
    const index = source.entries.findIndex((entry) => matchesShelfLabelEntry(target, entry));
    if (index < 0) return null;
    numbers.push(index + 1);
  }
  return { kind: 'shelfStatus', state: input.state, numbers };
}

export function statusTarget(entry: PersonalLibraryEntry): Target {
  const { subjectId, revision, state, incarnationId, audience } = entry;
  return { subjectId, revision, state, ...(incarnationId && { incarnationId }), ...(audience && { audience }) };
}

export function matchesStatusTargets(targets: readonly Target[], entries: readonly Target[]) {
  return (
    targets.length > 0 &&
    targets.length === entries.length &&
    targets.every((target, index) => {
      const entry = entries[index]!;
      return (
        !!target.incarnationId &&
        !!target.audience &&
        matchesShelfLabelEntry(target, entry) &&
        target.state === entry.state &&
        target.audience === entry.audience
      );
    })
  );
}

// The operation response omits both audience and expected revisions. After preview, compare its entire
// frozen target page and re-read the owner shelf once. Later changes conflict at the native entry CAS.
export function matchesStatusPreview(
  selection: StatusSelection,
  id: string,
  result: BulkStatusReadResult,
  entries: Awaited<ReturnType<typeof readSelectionPage>>,
) {
  const { operation, outcomes } = result;
  const { state, targets } = selection;
  if (
    !entries ||
    operation.id !== id ||
    operation.phase !== 'preview' ||
    operation.action !== 'set_status' ||
    operation.selectionKind !== 'explicit' ||
    operation.state !== state ||
    !operation.selectionComplete ||
    operation.cancelRequested ||
    !(Date.parse(operation.expiresAt) > Date.now()) ||
    operation.counts.targets !== targets.length ||
    operation.counts.pending !== targets.length ||
    outcomes.length !== targets.length
  )
    return false;
  return targets.every((target, i) => {
    const row = outcomes[i]!;
    const fresh = entries.filter((entry) => entry.subjectId === target.subjectId);
    return (
      row.ordinal === String(i) &&
      row.state === 'pending' &&
      row.memberId === null &&
      row.target.family === 'subject' &&
      row.target.id === target.subjectId &&
      row.subjectId === target.subjectId &&
      fresh.length === 1 &&
      !!target.incarnationId &&
      !!target.audience &&
      matchesShelfLabelEntry(target, fresh[0]!) &&
      target.audience === fresh[0]!.audience &&
      target.state === fresh[0]!.inventory?.status
    );
  });
}
