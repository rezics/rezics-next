import { singleParentSlot } from '@rezics/definitions/contract';
import { jsonObjectParameter, jsonParameter } from '../database/json.ts';
import { collectSemanticRecordFacts, currentSemanticRecordSourceSet } from './record-source-set.ts';
import listRelationContexts from './relation-context-list.sql';
import visibilityContexts from './relation-visibility-contexts.sql';
import listRelationReplacements from './relation-context-replacements.sql';
import { AccessUnavailableError } from '../access/unavailable.ts';
import type { CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { statementAudience } from './statement-reader.ts';
import { writeFacts } from './write-facts.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { StaleEditorialHeadError } from './contract/definition-values.ts';
import { statementSlotId, SubjectInputError, type FactRow, type Statement } from './item.ts';
import insertAcceptanceCurrent from './slots-insert-acceptance-current.sql';
import insertAcceptanceHead from './slots-insert-acceptance.sql';
import insertAdoptionHead from './slots-insert-adoption.sql';
import insertCandidate from './slots-insert-candidate.sql';
import insertExpandedAdoption from './slots-insert-expanded-adoption.sql';
import readCurrentAcceptance from './slots-read-acceptance.sql';
import readLatestAdoption from './slots-read-adoption.sql';
import readCompactFacts from './slots-read-compact.sql';
import readGlobalCandidates from './slots-read-global-candidates.sql';
import readGlobalCompact from './slots-read-global-compact.sql';
import listPublicPageSQL from './list-public-page-packet.sql';
import readGlobalHeads from './slots-read-global-heads.sql';
import readGlobalRejections from './slots-read-global-rejections.sql';
import readHiddenCandidates from './slots-read-hidden.sql';
import readSlotOperation from './slots-read-operation.sql';
import readSlotOperations from './slots-read-operations.sql';
import readInheritedRejections from './slots-read-inherited-rejections.sql';
import readRejectedCandidates from './slots-read-rejected.sql';
import readSelectionFacts from './slots-read-selection.sql';
import lockReviewedSelection from './reviewed-person-identity-lock-selection.sql';

export type Candidate = {
  candidate_id: string;
  statement: unknown;
  rank: 'normal' | 'preferred';
  release: string;
  revision: number;
  view_order: number;
  relation: boolean;
};
export type Adoption = {
  mode: 'inherit' | 'replace' | 'suppress';
  head: number;
  selection: { candidate: string; rank: 'normal' | 'preferred' | 'deprecated' }[];
  revision: number;
};
export function slotId(subject: string, property: string): string {
  return statementSlotId(subject, property);
}

/** The original holder Type is authoritative even when the HTTP address was parsed before opening its home. */
export function candidateSlot(options: { subject: string; property: string; slot?: string }, type: string) {
  const { subject, property, slot } = options;
  if (slot && !singleParentSlot(property, type)) return slot;
  const primary = slotId(subject, property);
  if (slot && slot !== primary) throw new SubjectInputError([{ pointer: '/property', code: 'invalid_format' }]);
  return primary;
}

/** A single bounded resolver for virtual compact state and persisted editorial state. */
export async function latestAdoption(
  tx: CommandTransaction,
  subject: string,
  property: string,
  context: string,
  slot = slotId(subject, property),
): Promise<Adoption | null> {
  const row = (await readLatestAdoption.run(tx, {
    route: routeOf(subject)!,
    subject_id: subject,
    slot_id: slot,
    context_id: context,
  })) as Adoption | null;
  return row;
}

export async function currentAcceptance(
  tx: CommandTransaction,
  subject: string,
  candidate: string,
  context: string,
): Promise<{ head: number; verdict: 'accept' | 'reject' | 'abstain'; revision: number } | null> {
  const row = await readCurrentAcceptance.run(tx, {
    route: routeOf(subject)!,
    subject_id: subject,
    context_id: context,
    candidate_id: candidate,
  });
  return row ?? null;
}

function readSlotHead(tx: CommandTransaction, subject: string, slot: string) {
  return readSlotOperation.run(tx, { route: routeOf(subject)!, subject_id: subject, slot_id: slot });
}

export async function resolveSlot(
  tx: CommandTransaction,
  subject: string,
  property: string,
  context = GLOBAL_CONTEXT,
  slot = slotId(subject, property),
) {
  const last = await readSlotHead(tx, subject, slot);
  return resolveSlotAtHead(tx, subject, property, context, slot, last);
}

type SlotHead = { operation: string };
type CompactRow = Candidate & { operation: string; tx: string };

function compactSelection(rows: readonly CompactRow[]): Candidate[] {
  const live = new Map<string, Candidate>();
  for (const row of rows) {
    live.delete(row.candidate_id);
    if (row.operation === 'assert') live.set(row.candidate_id, row);
  }
  return [...live.values()];
}

async function resolveSlotAtHead(
  tx: CommandTransaction,
  subject: string,
  property: string,
  context: string,
  slot: string,
  last: SlotHead | null,
) {
  const route = routeOf(subject)!;
  // No head means there are no compact facts to resolve in this snapshot.
  if (!last) return { expanded: false, compact: [] as Candidate[], adoption: null };
  if (last.operation === 'expand') {
    const adoption = await latestAdoption(tx, subject, property, context, slot);
    return { expanded: true, compact: [] as Candidate[], adoption };
  }
  const rows = (await readCompactFacts.run(tx, { route, subject_id: subject, slot_id: slot })) as CompactRow[];
  const compact = compactSelection(rows);
  const adoption: Adoption | null =
    context === GLOBAL_CONTEXT && compact.length
      ? {
          mode: 'replace',
          head: new Set(rows.map((row) => row.tx)).size,
          selection: compact.map((row) => ({ candidate: row.candidate_id, rank: row.rank })),
          revision: Math.max(...compact.map((row) => row.revision)),
        }
      : null;
  return { expanded: false, compact, adoption };
}

export function candidateFact(
  property: string,
  candidate: Candidate,
  rank: Statement['rank'] = candidate.rank,
): FactRow {
  return {
    kind: 'statement',
    language: null,
    property,
    statement_id: candidate.candidate_id,
    operation: 'assert',
    body: { ...(candidate.statement as object), rank },
    fact_release: candidate.release,
    fact_revision: candidate.revision,
  };
}

async function selectedCandidates(tx: CommandTransaction, subject: string, selection: Adoption['selection']) {
  if (!selection.length) return [];
  return (await readSelectionFacts.run(tx, {
    route: routeOf(subject)!,
    subject_id: subject,
    selection,
  })) as (Candidate & { adopted_rank: Statement['rank'] })[];
}

async function selectionFacts(
  tx: CommandTransaction,
  subject: string,
  property: string,
  selection: Adoption['selection'],
): Promise<FactRow[]> {
  const rows = await selectedCandidates(tx, subject, selection);
  return rows.map((row) => candidateFact(property, row, row.adopted_rank));
}

async function globalSlotView(
  tx: CommandTransaction,
  subject: string,
  property: string,
  slot: string,
  head: SlotHead | null,
): Promise<FactRow[]> {
  const state = await resolveSlotAtHead(tx, subject, property, GLOBAL_CONTEXT, slot, head);
  if (!state.expanded) return state.compact.map((candidate) => candidateFact(property, candidate));

  const selection = state.adoption?.mode === 'replace' ? state.adoption.selection : [];
  const selected = await selectionFacts(tx, subject, property, selection);
  const rejectedLimit = Math.max(0, 32 - selected.length);
  if (!rejectedLimit) return selected;
  const rows = await readRejectedCandidates.run(tx, {
    route: routeOf(subject)!,
    subject_id: subject,
    context_id: GLOBAL_CONTEXT,
    slot_id: slot,
    rejected_limit: rejectedLimit,
    excluded: selection.map((row) => row.candidate),
  });
  return [...selected, ...rows.map((row) => candidateFact(property, row, 'deprecated'))];
}

export async function hiddenCandidateKeys(
  tx: CommandTransaction,
  entries: readonly { route: number; subject_id: string; candidate_id: string }[],
): Promise<Set<string>> {
  if (entries.length === 0) return new Set();
  const hidden = (await readHiddenCandidates.run(tx, {
    candidates: jsonParameter(entries),
    ...(await statementAudience(tx)),
  })) as { subject_id: string; candidate_id: string }[];
  return new Set(hidden.map((row) => `${row.subject_id}\n${row.candidate_id}`));
}

async function omitHidden(tx: CommandTransaction, subject: string, facts: FactRow[]): Promise<FactRow[]> {
  const route = routeOf(subject)!;
  const entries = facts.flatMap((fact) =>
    fact.kind === 'statement' && fact.statement_id !== null
      ? [{ route, subject_id: subject, candidate_id: fact.statement_id }]
      : [],
  );
  if (entries.length === 0) return facts;
  const gone = await hiddenCandidateKeys(tx, entries);
  if (gone.size === 0) return facts;
  return facts.filter((fact) => fact.statement_id === null || !gone.has(`${subject}\n${fact.statement_id}`));
}

type SlotView = { facts: FactRow[]; resolution?: 'unresolved' | 'suppressed' };

async function readContextSlot(
  tx: CommandTransaction,
  subject: string,
  property: string,
  context: string,
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>>,
  slot: string,
  head: SlotHead | null,
  purpose: 'display' | 'effective',
): Promise<SlotView> {
  const state = await resolveSlotAtHead(tx, subject, property, context, slot, head);
  if ((state.adoption?.mode ?? defaults[property]) === 'suppress') return { facts: [], resolution: 'suppressed' };
  if (!state.expanded) return { facts: state.compact.map((candidate) => candidateFact(property, candidate)) };
  if (state.adoption?.mode === 'replace')
    return { facts: await selectionFacts(tx, subject, property, state.adoption.selection) };

  // Choose the input before local rejection. Display history can outlive the entire selection.
  const global =
    purpose === 'display'
      ? await globalSlotView(tx, subject, property, slot, head)
      : (await currentGlobalSelection(tx, subject, property, slot)).facts;
  if (!global.length) return { facts: global };
  const inherited: FactRow[] = [];
  for (const fact of global) {
    const decision = await currentAcceptance(tx, subject, fact.statement_id!, context);
    if (decision?.verdict !== 'reject') inherited.push(fact);
  }
  return inherited.length ? { facts: inherited } : { facts: inherited, resolution: 'unresolved' };
}

async function disclosedSlotView(
  tx: CommandTransaction,
  subject: string,
  property: string,
  context: string,
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>>,
  slot: string,
  head: SlotHead | null,
  purpose: 'display' | 'effective',
): Promise<SlotView> {
  const view =
    context === GLOBAL_CONTEXT
      ? { facts: await globalSlotView(tx, subject, property, slot, head) }
      : await readContextSlot(tx, subject, property, context, defaults, slot, head, purpose);
  return discloseSlotFacts(tx, subject, view);
}

async function discloseSlotFacts(tx: CommandTransaction, subject: string, view: SlotView): Promise<SlotView> {
  const facts = await omitHidden(tx, subject, view.facts);
  await collectSemanticRecordFacts(tx, subject, facts);
  return { ...view, facts };
}

export type CreditVisibility = {
  scope: 'local' | 'global';
  fact: FactRow;
  slot: string;
  through: string;
  visible: boolean;
};

/** A one-candidate visibility transition never edits a selection or an acceptance.
 * Test its raw Global input here, before hidden or deleted statements are removed.
 * A restore can add back a Global statement missing from the disclosed view.
 */
export async function candidateVisibilityStart(
  tx: CommandTransaction,
  subject: string,
  property: string,
  slot: string,
  candidate: string,
  relation: boolean | null | undefined,
  credit: boolean,
): Promise<{ before: FactRow[]; registrations: string[]; creditVisibility?: CreditVisibility }> {
  const head = await readSlotHead(tx, subject, slot);
  const raw = await globalSlotView(tx, subject, property, slot, head);
  const { facts: before } = await discloseSlotFacts(tx, subject, { facts: raw });
  if (!relation) return { before, registrations: [] };
  const address = { route: routeOf(subject)!, subject_id: subject, slot_id: slot };
  const key = candidate.toLowerCase();
  const inline = 8;
  const global = raw.find((fact) => fact.statement_id?.toLowerCase() === key);
  if (credit && global && (global.body as Statement).rank !== 'deprecated') {
    // Global credit suppressions can come from defaults as well as edits.
    // Capture the registry end before changing disclosure in this transaction.
    const registered = await visibilityContexts.run(tx, {
      ...address,
      after: '00000000-0000-0000-0000-000000000000',
      through: null,
      page_size: inline + 1,
    });
    if (registered.length <= inline) return { before, registrations: registered.map((row) => row.context_id!) };
    const through = registered[0]!.last_context;
    if (!through) throw new Error('Missing Global credit registration bound');
    return {
      before,
      registrations: [],
      creditVisibility: { scope: 'global', fact: global, slot, through, visible: before.includes(global) },
    };
  }
  // Keep the full walk on compact expansion and whenever a caller is collecting
  // source provenance for every Context it reads.
  const localOnly = head?.operation === 'expand' && !currentSemanticRecordSourceSet(tx) && !global;
  if (!localOnly) return { before, registrations: await listRelationContexts.run(tx, address) };
  // Keep the small synchronous path, bounding edited Contexts even when
  // none of the latest heads still select this particular credit.
  const replacements = await listRelationReplacements.run(tx, {
    ...address,
    candidate_id: candidate,
    global_context: GLOBAL_CONTEXT,
    after: null,
    through: null,
    page_size: credit ? inline + 1 : null,
  });
  if (credit && replacements.length > inline) {
    const through = replacements[0]!.last_context;
    const [fact] = await selectionFacts(tx, subject, property, [{ candidate, rank: 'normal' }]);
    if (!fact || !through) throw new Error('Missing local credit repair input');
    const visible = (await omitHidden(tx, subject, [fact])).length === 1;
    return { before, registrations: [], creditVisibility: { scope: 'local', fact, slot, through, visible } };
  }
  const registrations = replacements
    .filter((row) => row.registered && row.selected)
    .map(({ context_id }) => {
      if (!context_id) throw new Error('Missing relation Context');
      return context_id;
    });
  return { before, registrations };
}

export async function slotView(
  tx: CommandTransaction,
  subject: string,
  property: string,
  context = GLOBAL_CONTEXT,
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>> = {},
  slot = slotId(subject, property),
) {
  const head = await readSlotHead(tx, subject, slot);
  return disclosedSlotView(tx, subject, property, context, defaults, slot, head, 'display');
}

type PropertySlotViews = Map<string, SlotView>;

/** All declared scalar slots share one indexed head read on the same subject snapshot. */
export async function propertySlotViews(
  tx: CommandTransaction,
  subject: string,
  properties: readonly string[],
  context: string,
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>>,
  selections?: WeakMap<FactRow, 'inherit' | 'replace'>,
) {
  if (context === GLOBAL_CONTEXT) {
    const [views] = await globalPropertySlotViews(tx, [{ subject, properties }]);
    return views!;
  }
  const display = await selectedSlotFactsBatch(
    tx,
    properties.map((property) => ({ subject, property })),
    { kind: 'display', overlay: { subject, context, defaults } },
  );
  return new Map<string, SlotView>(
    properties.map((property, index) => {
      const { facts, resolution, selection } = display[index]!;
      // Keep the observed choice with the exact rows, including through merged holders.
      // A Global adoption can itself be a replacement. Its mode says nothing about this Context.
      if (selections && selection) for (const fact of facts) selections.set(fact, selection);
      return [property, resolution ? { facts, resolution } : { facts }] as const;
    }),
  );
}

type PropertySlots = { subject: string; properties: readonly string[] };

async function globalPropertySlotViews(
  tx: CommandTransaction,
  groups: readonly PropertySlots[],
): Promise<PropertySlotViews[]> {
  const display = await globalSlotViews(
    tx,
    groups.flatMap(({ subject, properties }) => properties.map((property) => ({ subject, property }))),
  );
  let index = 0;
  return groups.map(
    ({ properties }) => new Map(properties.map((property) => [property, { facts: display[index++]!.facts }])),
  );
}

export type GlobalPropertySlotReader = (subject: string, properties: readonly string[]) => Promise<PropertySlotViews>;

/** Combine only ready scalar reads inside one already authorized holder snapshot. */
export function batchGlobalPropertySlotViews(tx: CommandTransaction, width: number): GlobalPropertySlotReader {
  type Member = PropertySlots & { result: PromiseWithResolvers<Awaited<ReturnType<GlobalPropertySlotReader>>> };
  let pending: Member[] = [];

  async function dispatch(group: Member[]) {
    if (group !== pending) return;
    pending = [];
    try {
      const views = await globalPropertySlotViews(tx, group);
      group.forEach(({ result }, index) => result.resolve(views[index]!));
    } catch (error) {
      for (const { result } of group) result.reject(error);
    }
  }

  return (subject, properties) => {
    if (!properties.length) return Promise.resolve(new Map());
    if (width === 1) return globalPropertySlotViews(tx, [{ subject, properties }]).then(([views]) => views!);
    const result = Promise.withResolvers<Awaited<ReturnType<GlobalPropertySlotReader>>>();
    if (!pending.length) setImmediate(dispatch, pending);
    pending.push({ subject, properties, result });
    if (pending.length === width) void dispatch(pending);
    return result.promise;
  };
}

/** Resolve the current Global selection before display-only rejected candidates are added. */
async function currentGlobalSelection(
  tx: CommandTransaction,
  subject: string,
  property: string,
  slot = slotId(subject, property),
  lockSelected = false,
): Promise<{ facts: FactRow[]; basis: unknown }> {
  const state = await resolveSlot(tx, subject, property, GLOBAL_CONTEXT, slot);
  const selection = state.adoption?.mode === 'replace' ? state.adoption.selection : [];
  if (lockSelected) {
    const locked = (await lockReviewedSelection.run(tx, {
      route: routeOf(subject)!,
      subject_id: subject,
      slot_id: slot,
      expanded: state.expanded,
      selection,
      context_id: GLOBAL_CONTEXT,
      head: state.adoption?.head ?? 0,
    }))!;
    if (state.expanded && (locked.candidates !== selection.length || locked.adoption !== (state.adoption ? 1 : 0)))
      throw new AccessUnavailableError('contention');
  }
  const facts = state.expanded
    ? await selectionFacts(tx, subject, property, selection)
    : state.compact.map((candidate) => candidateFact(property, candidate));
  if (state.expanded && facts.length !== selection.length) throw new AccessUnavailableError('contention');
  return { facts, basis: state.expanded ? state.adoption : state.compact };
}

/** Current Global authority only: rejected display candidates never enter this view.
 * Compact slots contain only their admitted creation facts; subsequent editorial
 * writes expand the slot. Expanded selection is admitted at at most 32 entries.
 */
export async function effectiveGlobalSlotFacts(
  tx: CommandTransaction,
  subject: string,
  property: string,
  slot = slotId(subject, property),
  lockSelected = false,
): Promise<{ facts: FactRow[]; basis: unknown }> {
  const { facts, basis } = await currentGlobalSelection(tx, subject, property, slot, lockSelected);
  const visible = await omitHidden(tx, subject, facts);
  await collectSemanticRecordFacts(tx, subject, visible);
  return { facts: visible, basis };
}

/** Graph admission consumes a boolean predicate, never the neighboring Subject's payload or
 * provenance. Resolve exactly the public selection, including a Context's inherited rejections. */
export async function selectedFollowsEdge(
  tx: CommandTransaction,
  subject: string,
  slot: string,
  context: string,
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>>,
  target: string,
  restoredCandidate?: string,
) {
  const property = 'wdt:P155';
  const view =
    context === GLOBAL_CONTEXT
      ? await currentGlobalSelection(tx, subject, property, slot)
      : await readContextSlot(tx, subject, property, context, defaults, slot, await readSlotHead(tx, subject, slot), 'effective');
  const facts = await omitHidden(tx, subject, view.facts);
  return facts.some((fact) => {
    const { rank, value } = fact.body as Statement;
    return (
      (rank === 'normal' || rank === 'preferred') &&
      value.type === 'value' &&
      value.content === target &&
      (!restoredCandidate || fact.statement_id === restoredCandidate)
    );
  });
}

type GlobalSlot = { subject: string; property: string; slot?: string | undefined };
type SelectedSlotView = SlotView & {
  occupied?: true;
  omitted?: true;
  basis: Candidate[] | Adoption | null;
  selection?: 'inherit' | 'replace';
};

type GlobalHeadRows = Awaited<ReturnType<typeof readGlobalHeads.run>>;
type SlotAddresses = ReturnType<typeof globalSlotAddresses>;
export type ListPageHeads = {
  client: CommandTransaction;
  slots: readonly GlobalSlot[];
  addresses: SlotAddresses;
  rows: GlobalHeadRows;
};

function globalSlotAddresses(slots: readonly GlobalSlot[], offset: number) {
  return slots.map(({ subject, property, slot }, index) => ({
    idx: offset + index,
    route: routeOf(subject)!,
    subject_id: subject,
    slot_id: slot ?? slotId(subject, property),
  }));
}

// This packet lives only in the enclosing list observation's transaction callback.
// Omit slots to observe checkpoints and locators without reading scalar heads.
export async function readListPagePacket<T extends import('pg').QueryResultRow>(
  tx: CommandTransaction,
  holderSql: string,
  values: [number[], string, number[], string[]],
  slots: readonly GlobalSlot[] | undefined,
  relations: readonly { route: number; id: string; property: string }[],
  limit: 1 | 3 | 4,
): Promise<{
  rows: T[];
  prepared?: ListPageHeads;
  locators?: {
    id: string;
    property: string;
    slot: string;
    candidate: string;
    order_key: string;
    source_revision: number;
    source_security_revision: string;
  }[];
}> {
  if ((slots?.length ?? 0) > 256 || relations.length > 512) return tx.query<T>(holderSql, values);
  const encoded = JSON.stringify(relations);
  if (Buffer.byteLength(encoded) > 65_536) return tx.query<T>(holderSql, values);
  const addresses = slots && globalSlotAddresses(slots, 0);
  const result = await tx.query<
    T & {
      section: number;
      head_count: number | null;
      heads: GlobalHeadRows | null;
      locators: Array<{
        id: string;
        property: string;
        slot: string;
        candidate: string;
        order_key: string;
        source_revision: number;
        source_security_revision: string;
      }> | null;
    }
  >(listPublicPageSQL.sql, [
    ...values,
    addresses === undefined ? null : JSON.stringify(addresses),
    GLOBAL_CONTEXT,
    encoded,
    limit,
  ]);
  const rows = result.rows.filter((row) => row.section === 0 || row.section === 1);
  const locatorRows = result.rows.filter((row) => row.section === 3);
  if (
    locatorRows.length === 1 &&
    Array.isArray(locatorRows[0]!.locators) &&
    locatorRows[0]!.locators.length <= relations.length * limit &&
    locatorRows[0]!.locators.every(
      (l) =>
        l &&
        typeof l.id === 'string' &&
        typeof l.slot === 'string' &&
        typeof l.candidate === 'string' &&
        typeof l.order_key === 'string' &&
        typeof l.property === 'string' &&
        Number.isSafeInteger(l.source_revision) &&
        typeof l.source_security_revision === 'string',
    )
  )
    return {
      rows,
      locators: locatorRows[0]!.locators.map((l) => ({
        id: l.id,
        property: l.property,
        slot: l.slot,
        candidate: l.candidate,
        order_key: l.order_key,
        source_revision: l.source_revision,
        source_security_revision: l.source_security_revision,
      })),
    };
  if (!slots || !addresses) return { rows };
  const markers = result.rows.filter((row) => row.section === 2);
  const marker = markers[0];
  if (markers.length !== 1 || !marker || !Array.isArray(marker.heads) || marker.head_count !== marker.heads.length)
    return { rows };
  const seen = new Set<number>();
  for (const head of marker.heads) {
    if (
      !head ||
      !Object.hasOwn(head, 'adoption') ||
      !['expand', 'assert', 'retract'].includes(head.operation) ||
      !Number.isInteger(head.idx) ||
      head.idx < 0 ||
      head.idx >= addresses.length ||
      seen.has(head.idx)
    )
      return { rows };
    seen.add(head.idx);
  }
  return { rows, prepared: { client: tx, slots, addresses, rows: marker.heads } };
}

/** Resolve explicit Global display addresses with the ordinary public selection and disclosure rules. */
export async function globalSlotViews(tx: CommandTransaction, slots: readonly GlobalSlot[]): Promise<SlotView[]> {
  return selectedSlotFactsBatch(tx, slots, { kind: 'display' });
}

/** Resolve addressed Global selections and their disclosure on the caller's single read snapshot. */
export async function effectiveGlobalSlotFactsBatch(
  tx: CommandTransaction,
  slots: readonly GlobalSlot[],
  prepared?: ListPageHeads,
) {
  return selectedSlotFactsBatch(tx, slots, { kind: 'effective', prepared });
}

export function effectiveContextSlotFactsBatch(
  tx: CommandTransaction,
  subject: string,
  slots: readonly GlobalSlot[],
  context: string,
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>>,
) {
  if (slots.some((slot) => slot.subject !== subject)) throw new Error('Context slot batch spans holders');
  return selectedSlotFactsBatch(tx, slots, { kind: 'effective', overlay: { subject, context, defaults } });
}

type DisplayOverlay = {
  subject: string;
  context: string;
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>>;
};

/** Reject inherited candidates before visibility. A hidden survivor is distinct from rejecting every candidate. */
async function filterInheritedSelections(
  tx: CommandTransaction,
  overlay: DisplayOverlay,
  inherited: SlotAddresses,
  views: SelectedSlotView[],
) {
  const ids = inherited.flatMap(({ idx }) => views[idx]!.facts.map((fact) => fact.statement_id!));
  const rejected = new Set<string>();
  for (let start = 0; start < ids.length; start += 256) {
    const rows = await readInheritedRejections.run(tx, {
      route: routeOf(overlay.subject)!,
      subject_id: overlay.subject,
      context_id: overlay.context,
      candidate_ids: ids.slice(start, start + 256),
    });
    for (const row of rows) rejected.add(row.candidate_id);
  }
  if (!rejected.size) return;
  for (const { idx } of inherited) {
    const view = views[idx]!;
    if (!view.facts.length) continue;
    view.facts = view.facts.filter((fact) => !rejected.has(fact.statement_id!));
    if (!view.facts.length) view.resolution = 'unresolved';
  }
}

/** One physical Global choice feeds every inheritor. Apply the local choice before loading statement bytes. */
async function selectedSlotFactsBatch(
  tx: CommandTransaction,
  slots: readonly GlobalSlot[],
  read:
    | { kind: 'display'; overlay?: DisplayOverlay }
    | { kind: 'effective'; prepared?: ListPageHeads | undefined; overlay?: DisplayOverlay },
) {
  const prepared = read.kind === 'effective' ? read.prepared : undefined;
  const overlay = read.overlay;
  const views: SelectedSlotView[] = slots.map(() => ({ facts: [], basis: [] }));
  for (let offset = 0; offset < slots.length; offset += 256) {
    const same =
      offset === 0 &&
      prepared?.client === tx &&
      slots.length === prepared.slots.length &&
      slots.every(
        (s, i) =>
          s.subject === prepared.slots[i]!.subject &&
          s.property === prepared.slots[i]!.property &&
          s.slot === prepared.slots[i]!.slot,
      );
    const addresses = same ? prepared!.addresses : globalSlotAddresses(slots.slice(offset, offset + 256), offset);
    const heads = overlay
      ? await readSlotOperations.run(tx, {
          slots: jsonParameter(
            addresses.map((address) => ({
              ...address,
              fallback: overlay.defaults[slots[address.idx]!.property] ?? 'inherit',
            })),
          ),
          context_id: overlay.context,
          global_context: GLOBAL_CONTEXT,
        })
      : same
        ? prepared!.rows
        : await readGlobalHeads.run(tx, { slots: jsonParameter(addresses), context_id: GLOBAL_CONTEXT });
    const compact = [];
    const candidates = [];
    const expanded: SlotAddresses = [];
    for (const head of heads) {
      const address = addresses[head.idx - offset]!;
      const mode = 'mode' in head ? head.mode : 'inherit';
      if (head.operation !== null && read.kind === 'effective' && singleParentSlot(slots[head.idx]!.property))
        views[head.idx]!.occupied = true;
      if (mode === 'suppress') {
        views[head.idx]!.resolution = 'suppressed';
        continue;
      }
      if (head.operation === null) continue;
      if (overlay && (mode === 'inherit' || mode === 'replace')) views[head.idx]!.selection = mode;
      if (head.operation !== 'expand') {
        compact.push(address);
        continue;
      }
      const adoption = head.adoption as Adoption | null;
      views[head.idx]!.basis = adoption;
      if ((read.kind === 'display' || overlay) && mode === 'inherit') expanded.push(address);
      if (adoption?.mode === 'replace') {
        for (const [ordinal, entry] of adoption.selection.entries())
          candidates.push({ ...address, ordinal, candidate_id: entry.candidate, rank: entry.rank });
      }
    }
    if (compact.length) {
      const histories = new Map<number, CompactRow[]>();
      const rows = await readGlobalCompact.run(tx, { slots: jsonParameter(compact) });
      for (const { idx, ...row } of rows) {
        let history = histories.get(idx);
        if (!history) histories.set(idx, (history = []));
        history.push(row as CompactRow);
      }
      for (const [idx, history] of histories) {
        const current = compactSelection(history);
        const view = views[idx]!;
        view.basis = current;
        view.facts = current.map((row) => candidateFact(slots[idx]!.property, row));
      }
    }
    for (let start = 0; start < candidates.length; start += 256) {
      const page = candidates.slice(start, start + 256);
      const rows = await readGlobalCandidates.run(tx, { candidates: jsonParameter(page) });
      // Every requested occurrence has exactly one current row, including repeated input slots.
      if (read.kind === 'effective' && rows.length !== page.length) throw new AccessUnavailableError('contention');
      for (const row of rows) {
        views[row.idx]!.facts.push(
          candidateFact(slots[row.idx]!.property, row as Candidate, row.adopted_rank as Statement['rank']),
        );
      }
    }
    if (read.kind === 'display' && expanded.length) {
      const remaining = expanded.flatMap((address) => {
        const { facts, basis } = views[address.idx]!;
        const limit = 32 - facts.length;
        const adoption = basis as Adoption | null;
        const excluded = adoption?.mode === 'replace' ? adoption.selection.map((entry) => entry.candidate) : [];
        return limit > 0 ? [{ ...address, cap: limit, excluded }] : [];
      });
      if (remaining.length) {
        const rejected = await readGlobalRejections.run(tx, {
          slots: jsonParameter(remaining),
          context_id: GLOBAL_CONTEXT,
        });
        for (const row of rejected)
          views[row.idx]!.facts.push(candidateFact(slots[row.idx]!.property, row as Candidate, 'deprecated'));
      }
    }
    if (overlay && expanded.length) await filterInheritedSelections(tx, overlay, expanded, views);
    const entries = addresses.flatMap(({ idx, route, subject_id }) =>
      views[idx]!.facts.map((fact) => ({ route, subject_id, candidate_id: fact.statement_id! })),
    );
    const hidden = new Set<string>();
    for (let start = 0; start < entries.length; start += 256) {
      for (const key of await hiddenCandidateKeys(tx, entries.slice(start, start + 256))) hidden.add(key);
    }
    for (const { idx, subject_id } of addresses) {
      const view = views[idx]!;
      if (hidden.size) {
        const count = view.facts.length;
        view.facts = view.facts.filter((fact) => !hidden.has(`${subject_id}\n${fact.statement_id}`));
        if (read.kind === 'effective' && view.facts.length !== count) view.omitted = true;
      }
      await collectSemanticRecordFacts(tx, subject_id, view.facts);
    }
  }
  return views;
}

/** Current selection with the existing Context replacement, suppression and inheritance rules. */
export async function effectiveSlotFacts(
  tx: CommandTransaction,
  subject: string,
  property: string,
  context = GLOBAL_CONTEXT,
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>> = {},
  slot = slotId(subject, property),
): Promise<SlotView> {
  if (context === GLOBAL_CONTEXT) {
    const { facts } = await effectiveGlobalSlotFacts(tx, subject, property, slot);
    return { facts };
  }
  const head = await readSlotHead(tx, subject, slot);
  return disclosedSlotView(tx, subject, property, context, defaults, slot, head, 'effective');
}

/** Insert-CAS: collision with an already written head never overwrites history. */
export async function insertAcceptance(
  tx: CommandTransaction,
  subject: string,
  candidate: string,
  context: string,
  expectedHead: number | null,
  verdict: 'accept' | 'reject' | 'abstain',
  revision: number,
  slot: string,
): Promise<number> {
  const head = (expectedHead ?? 0) + 1;
  const route = routeOf(subject)!;
  const inserted = await insertAcceptanceHead.run(tx, {
    route,
    subject_id: subject,
    context_id: context,
    candidate_id: candidate,
    head,
    verdict,
    revision,
  });
  if (!inserted) throw new StaleEditorialHeadError();
  await insertAcceptanceCurrent.run(tx, {
    route,
    subject_id: subject,
    context_id: context,
    candidate_id: candidate,
    slot_id: slot,
    head,
    verdict,
    revision,
  });
  return head;
}

export async function insertAdoption(
  tx: CommandTransaction,
  subject: string,
  property: string,
  context: string,
  expectedHead: number | null,
  mode: Adoption['mode'],
  selection: Adoption['selection'],
  revision: number,
  slot = slotId(subject, property),
): Promise<number> {
  const head = (expectedHead ?? 0) + 1;
  const inserted = await insertAdoptionHead.run(tx, {
    route: routeOf(subject)!,
    subject_id: subject,
    slot_id: slot,
    context_id: context,
    head,
    mode,
    selection,
    revision,
  });
  if (!inserted) throw new StaleEditorialHeadError();
  return head;
}

export async function expandSlot(
  tx: CommandTransaction,
  subject: string,
  property: string,
  transactionId: string,
  slot = slotId(subject, property),
  relation?: boolean,
): Promise<void> {
  const state = await resolveSlot(tx, subject, property, GLOBAL_CONTEXT, slot);
  if (state.expanded) return;
  await collectSemanticRecordFacts(
    tx,
    subject,
    state.compact.map((row) => candidateFact(property, row)),
  );
  for (const row of state.compact) {
    await insertCandidate.run(tx, {
      route: routeOf(subject)!,
      subject_id: subject,
      candidate_id: row.candidate_id,
      slot_id: slot,
      property,
      rank: row.rank,
      statement: jsonObjectParameter(row.statement),
      release: row.release,
      revision: row.revision,
      view_order: row.view_order,
      relation: row.relation,
    });
    await insertAcceptance(tx, subject, row.candidate_id, GLOBAL_CONTEXT, null, 'accept', row.revision, slot);
  }
  if (state.adoption) {
    const { head, mode, selection, revision } = state.adoption;
    // Materialize the virtual compact head, which can already represent several transactions.
    await insertExpandedAdoption.run(tx, {
      route: routeOf(subject)!,
      subject_id: subject,
      slot_id: slot,
      context_id: GLOBAL_CONTEXT,
      head,
      mode,
      selection,
      revision,
    });
  }
  const route = routeOf(subject);
  if (route === null) throw new RangeError('Subject id must be a canonical routed id');
  await writeFacts(tx, {
    route,
    subject_id: subject,
    transaction_id: transactionId,
    facts: [
      {
        slot_id: slot,
        log_seq: 33,
        operation: 'expand',
        kind: 'statement',
        language: null,
        property,
        statement_id: null,
        body: {},
        release: null,
        relation: relation ?? state.compact.some((row) => row.relation),
      },
    ],
  });
}
