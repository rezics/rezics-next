import type { KernelClient, SubjectRead } from '@rezics/client';
import { MAX_SLOT_SELECTION, type PropertyDefinition, type Release, type TypeDefinition } from '@rezics/definitions';
import { checkStatementInput } from '@rezics/definitions/validate';
import {
  effectiveRelationTargets,
  isProjectedRelation,
  singleParentSlot,
  relationHasTargetSlot,
  statementRelationSlot,
} from '@rezics/definitions/contract';
import { pickText } from '@rezics/composition';
import {
  candidateContext,
  candidateFailure,
  readCandidates,
  readCandidateAuthority,
  type CandidateAuthority,
  selectCandidate,
  sameCandidateSelection,
  type Candidate,
  type CandidateCommand,
  type CandidateFailure,
  type CandidatePage,
  type CandidateSlot,
  type CandidateResult,
} from './candidates';

export type RelationSlot = CandidateSlot & { property: string; context?: string };
export type RelationQualifier = {
  id: string;
  label: string;
  datatype: PropertyDefinition['datatype'];
  targets: readonly string[];
};
export type RelationField = RelationQualifier & {
  group: string;
  /** A draft identifies the proposed parent. The native review compares all parents. */
  singleParent?: true;
  disclosure?: 'sourceOrConsent';
  slotKey?: string;
  qualifiers: RelationQualifier[];
};
export type RelationTypeDescriptor = {
  typeId: string;
  releaseDigest: string;
  definition: TypeDefinition;
  properties: Record<string, PropertyDefinition>;
};
export type RelationTypeDescriptorRead =
  | { ok: true; descriptor: RelationTypeDescriptor }
  | { ok: false; reason: 'missing' | 'unavailable' };
export type RelationTypeDescriptorReader = (typeId: string, locale: string) => Promise<RelationTypeDescriptorRead>;
export type RelationRead =
  | CandidateFailure
  | {
      ok: true;
      /** Profile-owned comparison seeds have no action evidence until the private read completes. */
      viewer?: 'signed-in';
      creditUnconfirmed?: true;
      authority?: CandidateAuthority;
      public: SubjectRead;
      descriptor?: RelationTypeDescriptor;
      fields: RelationField[];
      names: Record<string, Record<string, string>>;
      page: CandidatePage | null;
      session?: string;
    };
export type RelationDraft = Pick<Candidate['statement'], 'property' | 'value' | 'qualifiers'> & {
  references: { parts: Candidate['statement']['qualifiers'] }[];
};
type InputSnak = { property: { id: string }; value: RelationDraft['value'] };
export type RelationStatementInput = InputSnak & {
  qualifiers: InputSnak[];
  references: { parts: InputSnak[] }[];
};
export type RelationProposal = {
  id: string;
  slot: RelationSlot;
  statement: RelationDraft;
  /** Exact selected statement reviewed in a batch. Null requires a previously empty slot. */
  basis?: string | null;
  key: string;
  /** Sent only when replaying a command whose first native response was uncertain. */
  retry?: true;
};
export type RelationConfirmation = Omit<CandidateCommand, 'property' | 'slot' | 'operation'> & {
  slot: RelationSlot;
  operation: 'accept' | 'reject' | 'adopt';
  /** Request public credit readback only. Never part of a native write. */
  credit?: true;
  cursor?: string;
};
export type RelationResult = CandidateResult | { ok: true; kind: 'rejected'; public: SubjectRead | null };
export type RelationProposalResult =
  | (CandidateFailure & { retry?: true })
  | { ok: true; candidate: string; session?: string };
export type RelationTransport = {
  read: (slot?: RelationSlot, cursor?: string, session?: string) => Promise<RelationRead>;
  propose: (input: RelationProposal) => Promise<RelationProposalResult>;
  confirm: (input: RelationConfirmation) => Promise<RelationResult>;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validRelationSlot(slot: RelationSlot): boolean {
  return (
    typeof slot.property === 'string' &&
    slot.property.length > 0 &&
    slot.property.length <= 256 &&
    ((typeof slot.target === 'string' && uuid.test(slot.target) && slot.sameAs === undefined) ||
      (typeof slot.sameAs === 'string' &&
        slot.target === undefined &&
        /^[A-Za-z][A-Za-z0-9+.-]*:[^\s]+$/.test(slot.sameAs))) &&
    (slot.key === undefined || (typeof slot.key === 'string' && slot.target !== undefined && uuid.test(slot.key))) &&
    (slot.context === undefined || (typeof slot.context === 'string' && uuid.test(slot.context)))
  );
}

/** Review the submitted statement in its own slot, including any qualifier key or unresolved identity. */
export function candidateSlotForStatement(
  statement: { property: { id: string }; value: unknown; qualifiers?: unknown },
  release: Pick<Release, 'properties'>,
  holder?: string,
) {
  const property = statement.property.id;
  const slot = statementRelationSlot(
    property, release.properties[property]?.relation, statement, (id) => uuid.test(id), holder,
  );
  if (slot && validRelationSlot({ property, ...slot })) return slot;
}

// A proposed parent needs a target in the editor. All story works still compete for one native head.
export function editableRelation(id: string, relation?: { group?: string }) {
  return id === 'rezics:storyWork' ? isProjectedRelation(id, relation) : relationHasTargetSlot(id, relation);
}

/** A relation draft always identifies a target, including a correction to a single parent. */
export function relationFields(descriptor: RelationTypeDescriptor, locale: string): RelationField[];
/** Profile-specific editors still consume their already selected full release. */
export function relationFields(release: Release, type: string, locale: string): RelationField[];
export function relationFields(
  metadata: RelationTypeDescriptor | Release,
  typeOrLocale: string,
  selectedLocale?: string,
): RelationField[] {
  return releasedFields(metadata, typeOrLocale, selectedLocale, editableRelation);
}

/** A release's single parent is a graph edge even though its editorial slot has no target key. */
export function graphRelationFields(release: Release, type: string, locale: string): RelationField[] {
  return releasedFields(release, type, locale, isProjectedRelation);
}

function releasedFields(
  metadata: RelationTypeDescriptor | Release,
  typeOrLocale: string,
  selectedLocale: string | undefined,
  includes: typeof isProjectedRelation,
): RelationField[] {
  const descriptor = selectedLocale === undefined ? (metadata as RelationTypeDescriptor) : undefined;
  const release = selectedLocale === undefined ? undefined : (metadata as Release);
  const locale = selectedLocale ?? typeOrLocale;
  const properties = descriptor?.properties ?? release!.properties;
  const propertyIds = descriptor?.definition.properties ?? release!.types[typeOrLocale]?.properties ?? [];
  const named = (id: string): RelationQualifier | undefined => {
    const property = properties[id];
    const label = property && pickText(property.labels, locale).text;
    return label ? { id, label, datatype: property!.datatype, targets: property!.targets ?? [] } : undefined;
  };
  return propertyIds
    .flatMap((id) => {
      const property = properties[id];
      const field = named(id);
      if (!field || property?.datatype !== 'wikibase-item' || !property.relation || !includes(id, property.relation))
        return [];
      return [
        {
          ...field,
          targets: effectiveRelationTargets(descriptor?.typeId ?? typeOrLocale, id, field.targets),
          group: property.relation.group,
          ...(singleParentSlot(id, descriptor?.typeId ?? typeOrLocale) && { singleParent: true as const }),
          ...(property.disclosure ? { disclosure: property.disclosure } : {}),
          ...(property.relation.slotKey ? { slotKey: property.relation.slotKey } : {}),
          qualifiers: property.qualifiers.flatMap((id) => {
            const value = named(id);
            return value ? [value] : [];
          }),
        },
      ];
    })
    .sort((a, b) => a.label.localeCompare(b.label, locale));
}

function completeRelationDescriptor(descriptor: RelationTypeDescriptor, typeId: string): boolean {
  if (
    descriptor.typeId !== typeId ||
    typeof descriptor.releaseDigest !== 'string' ||
    !descriptor.releaseDigest ||
    !descriptor.definition ||
    !Array.isArray(descriptor.definition.properties) ||
    !descriptor.properties ||
    typeof descriptor.properties !== 'object'
  )
    return false;
  for (const id of descriptor.definition.properties) {
    const property = descriptor.properties[id];
    if (!property || !property.labels || typeof property.labels !== 'object' || !Object.keys(property.labels).length)
      return false;
    if (editableRelation(id, property.relation)) {
      if (!Array.isArray(property.qualifiers)) return false;
      for (const qualifier of property.qualifiers) {
        const definition = descriptor.properties[qualifier];
        if (!definition || !definition.labels || !Object.keys(definition.labels).length) return false;
      }
    }
  }
  return true;
}

export function relationSlotMatches(
  statement: Candidate['statement'] | RelationDraft,
  slot: RelationSlot,
  field: RelationField,
): boolean {
  if (statement.property.id !== slot.property || !validRelationSlot(slot)) return false;
  if (field.singleParent)
    return !slot.key && !!slot.target && statement.value.type === 'value' && statement.value.content === slot.target;
  const address = statementRelationSlot(slot.property, field, statement, (id) => uuid.test(id));
  return !!address && address.target === slot.target && address.key === slot.key && address.sameAs === slot.sameAs;
}

export function relationDraft(statement: Candidate['statement']): RelationDraft {
  return structuredClone({
    property: statement.property,
    value: statement.value,
    qualifiers: statement.qualifiers,
    references: statement.references.map(({ parts }) => ({ parts })),
  });
}

/** Native inputs omit the datatype and reference hashes supplied only by read DTOs. */
function statementInput(draft: RelationDraft): RelationStatementInput {
  const snak = ({ property, value }: InputSnak): InputSnak => ({ property: { id: property.id }, value });
  return {
    ...snak(draft),
    qualifiers: draft.qualifiers.map(snak),
    references: draft.references.map(({ parts }) => ({ parts: parts.map(snak) })),
  };
}

/** Native structure caps and the ordinary 1 MiB command envelope apply before private intent hydration. */
export function relationDraftWithinBounds(draft: RelationDraft): boolean {
  if (
    !Array.isArray(draft.qualifiers) ||
    draft.qualifiers.length > 16 ||
    !Array.isArray(draft.references) ||
    draft.references.length > 16 ||
    draft.references.some(
      (reference) => !Array.isArray(reference?.parts) || reference.parts.length < 1 || reference.parts.length > 16,
    )
  )
    return false;
  try {
    return new TextEncoder().encode(JSON.stringify({ statement: statementInput(draft) })).byteLength <= 1_048_576;
  } catch {
    return false;
  }
}

// A Subject preview can omit the entire addressed credit. Read one public head, never walk a directory
// or promote the viewer's private candidate rank to proof of publication.
async function readPublicCredit(client: KernelClient, current: SubjectRead, slot: RelationSlot, session?: string) {
  if (!slot.target) return;
  const { id, context } = current.subject;
  try {
    const page = await client.subjects({ id }).relations.get({
      query: {
        property: slot.property,
        target: slot.target,
        ...(slot.key ? { key: slot.key } : {}),
        context,
        limit: MAX_SLOT_SELECTION,
      },
      ...(session ? { headers: { 'rezics-session-token': session } } : {}),
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (
      page.status !== 200 ||
      !page.data ||
      !('relations' in page.data) ||
      page.data.next !== null ||
      !page.data.freshness.caught_up ||
      page.data.relations.length > MAX_SLOT_SELECTION
    )
      return;
    const related = { ...current.related };
    const statements = [];
    for (const row of page.data.relations) {
      if (
        row.target !== slot.target ||
        row.statement.property.id !== slot.property ||
        row.statement.value.type !== 'value' ||
        row.statement.value.content !== slot.target ||
        row.statement.rank === 'deprecated'
      )
        return;
      statements.push(row.statement);
      if (row.summary && row.summary.id === slot.target) {
        const { label, type } = row.summary;
        related[slot.target] = { type, labels: label ? { [label.language]: label.value } : {} };
      }
      for (const [target, entry] of Object.entries(row.related ?? {})) {
        if (!entry) continue;
        related[target] = {
          type: entry.type,
          labels: entry.label ? { [entry.label.language]: entry.label.value } : {},
          ...(entry.redirect ? { redirect: entry.redirect } : {}),
        };
      }
    }
    return { statements, related };
  } catch {
    return;
  }
}

export async function readRelationEditor(
  client: KernelClient,
  authorization: string,
  descriptor: RelationTypeDescriptorReader,
  id: string,
  locale: string,
  slot?: RelationSlot,
  cursor?: string,
  session?: string,
  context = slot?.context ?? candidateContext,
): Promise<RelationRead> {
  if (slot && !validRelationSlot(slot)) return candidateFailure(400);
  const result = await readCandidates(client, authorization, id, slot?.property, cursor, slot, session, context);
  if (!result.ok) return result;
  if (result.public.subject.id !== id || result.public.subject.context !== context) return candidateFailure(400);
  let exact: RelationTypeDescriptorRead;
  try {
    exact = await descriptor(result.public.subject.type, locale);
  } catch {
    return candidateFailure(503);
  }
  if (!exact.ok || !completeRelationDescriptor(exact.descriptor, result.public.subject.type))
    return candidateFailure(503);
  const fields = relationFields(exact.descriptor, locale);
  if (
    slot &&
    (!validRelationSlot(slot) || !fields.some((field) => field.id === slot.property && (!slot.key || field.slotKey)))
  )
    return candidateFailure(400);
  const field = fields.find((entry) => entry.id === slot?.property);
  let creditUnconfirmed = false;
  if (slot?.target && field?.group === 'credit') {
    const subject = result.public.subject;
    const preview = subject.statements[slot.property] ?? [];
    const matches = (item: Candidate['statement']) => relationSlotMatches(item, slot, field);
    const selected = result.page?.candidates.filter((item) => item.rank === 'normal' || item.rank === 'preferred') ?? [];
    if (
      preview.length >= 12 ||
      !preview.some((item) => matches(item) && item.rank !== 'deprecated') ||
      selected.some((item) => !preview.some((row) => row.id === item.id && row.rank === item.rank))
    ) {
      const exact = await readPublicCredit(client, result.public, slot, result.session ?? session);
      if (!exact || !exact.statements.every(matches)) creditUnconfirmed = true;
      else {
        subject.statements[slot.property] = [...exact.statements, ...preview.filter((item) => !matches(item))];
        result.public.related = exact.related;
        creditUnconfirmed = selected.some(
          (item) => !exact.statements.some((row) => row.id === item.id && row.rank === item.rank),
        );
      }
    }
  }
  return {
    ...result,
    ...(creditUnconfirmed ? { creditUnconfirmed: true as const } : {}),
    viewer: 'signed-in',
    authority: await readCandidateAuthority(
      client,
      authorization,
      context,
      [id, slot?.target, slot?.key].filter((value): value is string => value !== undefined),
    ),
    descriptor: exact.descriptor,
    fields,
    names: Object.fromEntries(Object.entries(exact.descriptor.properties).map(([id, value]) => [id, value.labels])),
  };
}

export async function proposeRelation(
  client: KernelClient,
  authorization: string,
  descriptor: RelationTypeDescriptorReader,
  input: RelationProposal,
  locale = 'en',
): Promise<RelationProposalResult> {
  if (!relationDraftWithinBounds(input.statement)) return candidateFailure(400);
  if (!input.retry) {
    const current = await readRelationEditor(
      client,
      authorization,
      descriptor,
      input.id,
      locale,
      input.slot,
      undefined,
      undefined,
      input.slot.context,
    );
    if (!current.ok) return current;
    if (!current.descriptor) return candidateFailure(503);
    if (input.basis !== undefined) {
      if (!current.page || current.authority?.disclosure !== 'available') return candidateFailure(503);
      // Rank belongs to this slot. The public subject preview may stop before a late chapter.
      const selected = current.page.candidates.filter((row) => row.rank === 'normal' || row.rank === 'preferred');
      const matches =
        input.basis === null
          ? !selected.length && !current.page.next
          : selected.length === 1 && selected[0]?.id === input.basis;
      if (!matches) return candidateFailure(409);
    }
    const field = current.fields.find((field) => field.id === input.slot.property);
    const statement = statementInput(input.statement);
    if (
      !field ||
      !relationSlotMatches(input.statement, input.slot, field) ||
      checkStatementInput(statement, current.descriptor, { allowUnknownReferences: true }).violations.length
    )
      return candidateFailure(400);
  }
  try {
    const statement = statementInput(input.statement);
    const result = await client.subjects({ id: input.id }).candidates.post(
      { statement },
      {
        headers: { authorization, 'idempotency-key': JSON.stringify(input.key) } as { 'idempotency-key': string },
      },
    );
    const session = new Headers(result.headers).get('rezics-session-token');
    return result.status === 201 && result.data
      ? { ok: true, candidate: result.data.candidate, ...(session ? { session } : {}) }
      : result.status >= 500 || result.status === 201
        ? { ...candidateFailure(result.status), retry: true }
        : candidateFailure(result.status);
  } catch {
    return { ...candidateFailure(503), retry: true };
  }
}

/** Both decision and adoption keep their own heads; only the addressed slot is replaced. */
export async function confirmRelation(
  client: KernelClient,
  authorization: string,
  input: RelationConfirmation,
): Promise<RelationResult> {
  const current = await readCandidates(
    client,
    authorization,
    input.id,
    input.slot.property,
    input.cursor,
    input.slot,
    input.session,
    input.context ?? input.slot.context ?? candidateContext,
  );
  if (!current.ok) return current;
  const candidate = current.page?.candidates.find((candidate) => candidate.id === input.candidate);
  if (!candidate || candidate.retracted !== null) return candidateFailure(400);
  if (
    input.operation === 'adopt' &&
    (candidate.decision !== 'accepted' ||
      candidate.rank === 'deprecated' ||
      (input.rank !== undefined && input.rank !== 'normal' && input.rank !== 'preferred'))
  )
    return candidateFailure(400);
  if (input.operation === 'reject') {
    try {
      const endpoint = client.subjects({ id: input.id });
      const result = await endpoint
        .candidates({ candidate: input.candidate })
        .$reject.post(
          { context: input.context ?? input.slot.context ?? candidateContext, expected_head: input.head },
          { headers: { authorization, 'idempotency-key': JSON.stringify(input.key) } as { 'idempotency-key': string } },
        );
      if (result.status !== 200 || !result.data) return candidateFailure(result.status);
      let publicRead: SubjectRead | null = null;
      try {
        const session = new Headers(result.headers).get('rezics-session-token');
        const read = await endpoint.get({
          query: { context: input.context ?? input.slot.context ?? candidateContext },
          headers: { authorization, ...(session ? { 'rezics-session-token': session } : {}) },
        });
        if (
          read.status === 200 &&
          read.data?.subject.id === input.id &&
          read.data.subject.context === (input.context ?? input.slot.context ?? candidateContext)
        )
          publicRead = read.data;
      } catch {
        /* Read remains unavailable. */
      }
      return { ok: true, kind: 'rejected', public: publicRead };
    } catch {
      return candidateFailure(503);
    }
  }
  const { slot, credit, ...command } = input;
  const result = await selectCandidate(client, authorization, {
    ...command,
    ...(singleParentSlot(slot.property, current.public.subject.type) ? {} : { slot }),
    context: input.context ?? input.slot.context ?? candidateContext,
    operation: input.operation,
    property: input.slot.property,
  });
  if (
    result.ok &&
    result.public &&
    (result.public.subject.id !== input.id ||
      result.public.subject.context !== (input.context ?? input.slot.context ?? candidateContext))
  )
    return { ...result, public: null, kind: input.operation === 'accept' ? 'accepted' : 'pending' };
  if (
    result.ok &&
    result.public?.subject.context === candidateContext &&
    credit &&
    slot.target &&
    (result.kind === 'pending' || result.kind === 'accepted')
  ) {
    const exact = await readPublicCredit(client, result.public, slot, result.session);
    if (exact) {
      const selected = exact.statements.some((row) => row.id === candidate.id) &&
        (input.operation === 'accept' ||
          sameCandidateSelection(
            exact.statements.map((row) => ({ candidate: row.id, rank: row.rank === 'preferred' ? 'preferred' : 'normal' })),
            input.selection ?? [{ candidate: candidate.id, rank: input.rank ?? 'normal' }],
          ));
      if (selected) {
        const subject = result.public.subject;
        const preview = subject.statements[slot.property] ?? [];
        subject.statements[slot.property] = [...exact.statements, ...preview.filter(
          (row) => !exact.statements.some((item) => item.id === row.id),
        )];
        result.public.related = exact.related;
        return { ...result, kind: 'selected' };
      }
    }
  }
  if (
    result.ok &&
    result.kind === 'selected' &&
    !result.public?.subject.statements[input.slot.property]?.some(
      (statement) => statement.id === candidate.id && statement.rank !== 'deprecated',
    )
  )
    return { ...result, kind: input.operation === 'accept' ? 'accepted' : 'pending' };
  return result;
}
