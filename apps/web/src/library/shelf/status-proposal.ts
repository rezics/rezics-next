import {
  isShelfStatusFile,
  type AgentHandoffContext,
  type AgentHandoffProposal,
} from '@rezics/operations/agent-handoff';
import type { BulkStatusReadResult } from '../bulk-status';
import type { PersonalLibraryEntry } from './entries-read';
import { inventoryRow } from './inventory/csv';
import type { readSelectionPage } from './selection-page';
import { commonShelfStates } from './shelf-selection';
import { matchesShelfLabelEntry } from './shelf-label-request';

type Context = Extract<AgentHandoffContext, { kind: 'shelfStatus' }>;
export type StatusSuggestion = Extract<AgentHandoffProposal, { kind: 'shelfStatus' }>;
export type StatusChoice = { id: string; label: { text: string; lang: string } };
type PageEntry = NonNullable<Awaited<ReturnType<typeof readSelectionPage>>>[number];
type Target = Pick<PersonalLibraryEntry, 'subjectId' | 'revision' | 'incarnationId' | 'state' | 'audience'>;
export type StatusEntry = Target &
  Pick<PersonalLibraryEntry, 'subject' | 'createdAt' | 'stateLabel' | 'stateOptions' | 'workContext'>;
export type StatusSelection = { state: string; targets: readonly Target[]; file?: StatusFileSource };
export type StatusFileRead = (subjectIds: string[], signal: AbortSignal) => Promise<readonly StatusEntry[] | null>;
export type StatusFileSource = StatusSource & { read: StatusFileRead };
export type StatusSource = {
  viewer: string;
  entries: readonly StatusEntry[];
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

export async function readStatusInput(file: File): Promise<unknown> {
  if (!file.size || file.size > 8192) return null;
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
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

/** Read only the validated identities, in file order. A partial or redirected read has no usable subset. */
export async function openStatusFile(
  input: unknown,
  visit: Pick<StatusFileSource, 'viewer' | 'current' | 'read'>,
  signal: AbortSignal,
) {
  if (!isShelfStatusFile(input) || input.accountId !== visit.viewer || !visit.current() || signal.aborted) return null;
  const entries = await visit.read(
    input.targets.map(({ subjectId }) => subjectId),
    signal,
  );
  if (
    !entries ||
    !visit.current() ||
    signal.aborted ||
    input.targets.length !== entries.length ||
    !input.targets.every((target, index) => {
      const entry = entries[index]!;
      return (
        matchesShelfLabelEntry(target, entry) &&
        entry.subject?.id === target.subjectId &&
        (entry.audience === 'public' || entry.audience === 'private')
      );
    })
  )
    return null;
  const choices = commonShelfStates(entries);
  if (!choices.some(({ id }) => id === input.state)) return null;
  const suggestion: StatusSuggestion = {
    kind: 'shelfStatus',
    state: input.state,
    numbers: entries.map((_, index) => index + 1),
  };
  return { source: { ...visit, entries, choices }, suggestion };
}

export function statusTarget(entry: StatusEntry): Target {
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
// frozen target page and re-read the exact entries or the selected window. Later changes conflict at native CAS.
export function matchesStatusPreview(
  selection: StatusSelection,
  id: string,
  result: BulkStatusReadResult,
  entries: readonly (PageEntry | StatusEntry)[] | null,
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
  const pending = outcomes.every((row, i) => {
    const target = targets[i]!;
    return (
      row.ordinal === String(i) &&
      row.state === 'pending' &&
      row.memberId === null &&
      row.target.family === 'subject' &&
      row.target.id === target.subjectId &&
      row.subjectId === target.subjectId
    );
  });
  if (!pending) return false;
  if (selection.file) {
    const exact = entries.filter((entry): entry is StatusEntry => 'state' in entry);
    return (
      selection.file.current() &&
      entries.length === targets.length &&
      matchesStatusTargets(targets, exact) &&
      exact.every((entry) => entry.subject?.id === entry.subjectId) &&
      commonShelfStates(exact).some(({ id }) => id === state)
    );
  }
  return targets.every((target) => {
    const fresh = entries.filter((entry) => entry.subjectId === target.subjectId);
    const entry = fresh[0];
    return (
      fresh.length === 1 &&
      !!entry &&
      'inventory' in entry &&
      !!target.incarnationId &&
      !!target.audience &&
      matchesShelfLabelEntry(target, entry) &&
      target.audience === entry.audience &&
      target.state === entry.inventory?.status
    );
  });
}
