import { expectedCandidateReader } from '../../subject/candidate-admission';
import { MAX_SLOT_SELECTION, relationHasTargetSlot } from '@rezics/definitions/contract';
import { pickText } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { kernelClient } from '../../kernel/client';
import { readRelease } from '../../subject/definitions';
import {
  candidateContext,
  candidateViewerActionsFor,
  readCandidates,
  readCandidateAuthority,
  selectCandidate,
  type CandidateCommand,
  type CandidateSlot,
  type CandidateSelection,
  type CandidateRead,
  type CandidateResult,
} from '../../subject/candidates';
import { curationAdmission, uuid } from './curation-request';

function candidateAddress(input: unknown) {
  if (!input || typeof input !== 'object' || !('id' in input) || typeof input.id !== 'string' || !uuid.test(input.id))
    throw new Error('Invalid subject');
  const value = input as Record<string, unknown>;
  if (
    value.property !== undefined &&
    (typeof value.property !== 'string' || !value.property || value.property.length > 256)
  )
    throw new Error('Invalid field');
  if (value.cursor !== undefined && (typeof value.cursor !== 'string' || value.cursor.length > 8192))
    throw new Error('Invalid continuation');
  let slot: CandidateSlot | undefined;
  if (value.slot !== undefined) {
    if (!value.slot || typeof value.slot !== 'object' || Array.isArray(value.slot)) throw new Error('Invalid slot');
    const address = value.slot as Record<string, unknown>;
    if (
      Object.keys(address).some((key) => !['target', 'sameAs', 'key'].includes(key)) ||
      (address.target !== undefined && (typeof address.target !== 'string' || !uuid.test(address.target))) ||
      (address.sameAs !== undefined &&
        (typeof address.sameAs !== 'string' ||
          address.sameAs.length > 8192 ||
          !/^[A-Za-z][A-Za-z0-9+.-]*:[^\s]+$/.test(address.sameAs))) ||
      (address.target !== undefined && address.sameAs !== undefined) ||
      (address.key !== undefined && (typeof address.key !== 'string' || !uuid.test(address.key) || !address.target))
    )
      throw new Error('Invalid slot');
    slot = address as CandidateSlot;
  }
  if (value.session !== undefined && (typeof value.session !== 'string' || value.session.length > 8192))
    throw new Error('Invalid session continuity');
  return {
    expectedReader: expectedCandidateReader(input),
    id: input.id,
    property: value.property as string | undefined,
    cursor: value.cursor as string | undefined,
    ...(slot ? { slot } : {}),
    ...(typeof value.session === 'string' ? { session: value.session } : {}),
  };
}

// Candidate data is an explicitly opened, session-scoped region, never part of public SSR or its query cache.
export const readSubjectCandidates = createServerFn({ method: 'POST', strict: false })
  .validator(candidateAddress)
  .handler(async ({ data }): Promise<CandidateRead> => {
    const { authorization, reader } = await curationAdmission();
    if (!authorization || reader !== data.expectedReader) return { ok: false, reason: 'denied' };
    try {
      const locale = (await import('../../kernel/client')).requestLocale() ?? 'en';
      const client = kernelClient();
      const [release, result, authority] = await Promise.all([
        readRelease(),
        readCandidates(client, authorization, data.id, data.property, data.cursor, data.slot, data.session),
        readCandidateAuthority(client, authorization, candidateContext, [data.id]),
      ]);
      if (!result.ok) return result;
      if (authority.disclosure === 'unreadable')
        return { ok: false, reason: 'unavailable', clearPrivate: true } as const;
      // This picker lists property slots, including the single application of a software release.
      const admitted = new Set(release.types[result.public.subject.type]?.properties ?? []);
      const fields = Object.entries(release.properties)
        .flatMap(([id, definition]) => {
          if (!admitted.has(id)) return [];
          if (!data.slot && relationHasTargetSlot(id, definition.relation, result.public.subject.type)) return [];
          const label = pickText(definition.labels ?? {}, locale).text;
          return label ? [{ id, label, multivalued: definition.multivalued === true }] : [];
        })
        .sort((a, b) => a.label.localeCompare(b.label, locale));
      if (data.property && !fields.some((field) => field.id === data.property))
        return { ok: false, reason: 'unavailable' };
      return {
        ...result,
        actions: candidateViewerActionsFor(authority, data.id),
        fields,
        names: Object.fromEntries(Object.entries(release.properties).map(([id, value]) => [id, value.labels ?? {}])),
      };
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  });

export const confirmSubjectCandidate = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown): CandidateCommand => {
    const address = candidateAddress(input);
    const value = input as Record<string, unknown>;
    if (
      !address.property ||
      typeof value.candidate !== 'string' ||
      !uuid.test(value.candidate) ||
      typeof value.key !== 'string' ||
      !uuid.test(value.key) ||
      (value.operation !== 'accept' && value.operation !== 'reject' && value.operation !== 'adopt') ||
      (value.head !== null && (!Number.isSafeInteger(value.head) || Number(value.head) < 1))
    )
      throw new Error('Invalid candidate confirmation');
    let selection: CandidateSelection[] | undefined;
    if (value.selection !== undefined) {
      if (value.operation !== 'adopt' || !Array.isArray(value.selection) || value.selection.length > MAX_SLOT_SELECTION)
        throw new Error('Invalid selection');
      selection = value.selection.map((entry: unknown) => {
        if (
          !entry ||
          typeof entry !== 'object' ||
          !('candidate' in entry) ||
          typeof entry.candidate !== 'string' ||
          !uuid.test(entry.candidate) ||
          !('rank' in entry) ||
          (entry.rank !== 'normal' && entry.rank !== 'preferred')
        )
          throw new Error('Invalid selected value or rank');
        return { candidate: entry.candidate, rank: entry.rank };
      });
      if (new Set(selection.map((entry) => entry.candidate)).size !== selection.length)
        throw new Error('Duplicate selected value');
    }
    if (value.rank !== undefined && value.rank !== 'normal' && value.rank !== 'preferred')
      throw new Error('Invalid rank');
    return {
      expectedReader: address.expectedReader,
      id: address.id,
      property: address.property,
      candidate: value.candidate,
      operation: value.operation,
      head: value.head as number | null,
      key: value.key,
      ...(address.slot ? { slot: address.slot } : {}),
      ...(address.session ? { session: address.session } : {}),
      ...(selection ? { selection } : {}),
      ...(value.rank === 'normal' || value.rank === 'preferred' ? { rank: value.rank } : {}),
    };
  })
  .handler(async ({ data }): Promise<CandidateResult> => {
    const { authorization, reader } = await curationAdmission();
    if (!authorization || reader !== data.expectedReader) return { ok: false, reason: 'denied' };
    return selectCandidate(kernelClient(), authorization, data);
  });
