import { expectedCandidateReader } from '../../subject/candidate-admission';
import { MAX_SLOT_SELECTION, relationHasTargetSlot } from '@rezics/definitions/contract';
import { platformRegistry, profileDigest, validateProfile, type PresentationProfile } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import {
  activatePublishedProfile,
  publishProfile,
  publishProfileOnly,
  type ActivationInput,
  type CurationFailure,
  type PublishInput,
  type PublishReceipt,
  type PublishResult,
} from './curate';
import { admitCurationReads, type NativeReadResponse } from './curation-read-response';
import { admitCurationOpening, type CurationAdvice } from './curation-advice';
import { readNativeCurationOpening, type NativeCurationOpeningClient } from './curation-opening-read';
import { pickText } from '@rezics/composition';
import { readRelease } from '../../subject/definitions';
import {
  captureDraftPreview,
  loadDraftPreview,
  type DraftPreviewClient,
  type DraftPreviewResult,
} from './draft-preview';
import {
  loadPresentationPreview,
  presentationPreviewClient,
  previewInput,
  type PresentationPreview,
} from './presentation-preview';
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

export type CurationRead =
  | { ok: true; reader: string; digest: string; head: number; profile: PresentationProfile; advice?: CurationAdvice }
  | { ok: false; reason: 'signed-out' }
  | CurationFailure;

type CurationReadInput = { expectedReader?: string } | undefined;
type PublicationRequest = { expectedReader: string; intent: PublishInput | CurationFailure };
type ActivationRequest = PublicationRequest & { digest: string };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/i;

function validateInput(input: unknown): PublishInput | CurationFailure {
  if (
    !input ||
    typeof input !== 'object' ||
    !('profile' in input) ||
    !('expectedHead' in input) ||
    !Number.isSafeInteger(input.expectedHead) ||
    (input.expectedHead as number) < 0 ||
    !('keys' in input) ||
    !input.keys ||
    typeof input.keys !== 'object' ||
    !('publish' in input.keys) ||
    typeof input.keys.publish !== 'string' ||
    !uuid.test(input.keys.publish) ||
    !('activate' in input.keys) ||
    typeof input.keys.activate !== 'string' ||
    !uuid.test(input.keys.activate) ||
    input.keys.publish === input.keys.activate
  )
    throw new Error('Invalid curation request');
  const errors = validateProfile(platformRegistry, input.profile);
  if (errors.length > 0) return { ok: false, reason: 'invalid', errors };
  return {
    profile: input.profile as PresentationProfile,
    expectedHead: input.expectedHead as number,
    keys: { publish: input.keys.publish, activate: input.keys.activate },
  };
}

function expectedReaderInput(input: unknown): CurationReadInput {
  if (input === undefined) return undefined;
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    !('expectedReader' in input) ||
    typeof input.expectedReader !== 'string' ||
    !uuid.test(input.expectedReader) ||
    Object.keys(input).some((key) => key !== 'expectedReader')
  )
    throw new Error('Invalid curation reader');
  return { expectedReader: input.expectedReader };
}

function validatePublicationRequest(input: unknown): PublicationRequest {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    !('expectedReader' in input) ||
    typeof input.expectedReader !== 'string' ||
    !uuid.test(input.expectedReader) ||
    !('intent' in input)
  )
    throw new Error('Invalid curation reader');
  const intent = validateInput(input.intent);
  return { expectedReader: input.expectedReader, intent };
}

function validateActivationRequest(input: unknown): ActivationRequest {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    !('digest' in input) ||
    typeof input.digest !== 'string' ||
    !/^sha256:[0-9a-f]{64}$/.test(input.digest)
  )
    throw new Error('Invalid curation activation');
  const publication = validatePublicationRequest(input);
  if ('ok' in publication.intent || profileDigest(publication.intent.profile) !== input.digest)
    throw new Error('Invalid curation activation');
  return { ...publication, digest: input.digest };
}

async function sessionBearer() {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  return viewerCredential(request);
}

/** The reader and credential are both taken from the same prepared request. */
async function curationAdmission() {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  return {
    authorization: viewerCredential(request),
    reader: sessionSubject(request),
  };
}

// POST server functions use the site's origin and session-token CSRF middleware.
// Composition props are typed as unknown; validateProfile checks their JSON shape.
export const readCuration = createServerFn({ method: 'POST', strict: false })
  .validator(expectedReaderInput)
  .handler(async ({ data }): Promise<CurationRead> => {
    const { signal } = getRequest();
    const { authorization, reader } = await curationAdmission();
    signal.throwIfAborted();
    if (!authorization) return { ok: false, reason: 'signed-out' };
    if (!reader || (data?.expectedReader !== undefined && data.expectedReader !== reader))
      return { ok: false, reason: 'forbidden', admissionChanged: true };
    try {
      // Keep the additive consumer shape local until the complete mounted client declarations can be emitted.
      const client = kernelClient() as unknown as NativeCurationOpeningClient<NativeReadResponse>;
      const result = await readNativeCurationOpening(client, authorization, signal);
      signal.throwIfAborted();
      return admitCurationOpening(reader, result);
    } catch {
      signal.throwIfAborted();
      return { ok: false, reason: 'unavailable' };
    }
  });

/** Publication recovery observes active state only; action advice never acknowledges its invocation. */
export const readCurationActive = createServerFn({ method: 'POST', strict: false })
  .validator(expectedReaderInput)
  .handler(async ({ data }) => {
    const { authorization, reader } = await curationAdmission();
    if (!authorization) return { ok: false as const, reason: 'signed-out' as const };
    if (!reader || (data?.expectedReader !== undefined && data.expectedReader !== reader))
      return { ok: false as const, reason: 'forbidden' as const, admissionChanged: true };
    try {
      const client = kernelClient();
      const active = await client.presentation.active.get({ headers: { authorization } });
      return await admitCurationReads(reader, active, (digest) =>
        client.presentation.profiles({ digest }).get({ headers: { authorization } }),
      );
    } catch {
      return { ok: false as const, reason: 'unavailable' as const };
    }
  });

export const publishCuration = createServerFn({ method: 'POST' })
  .validator(validatePublicationRequest)
  .handler(async ({ data }): Promise<PublishResult> => {
    const { authorization, reader } = await curationAdmission();
    if (!authorization) return { ok: false, reason: 'forbidden', admissionChanged: true };
    if (!reader || reader !== data.expectedReader) return { ok: false, reason: 'forbidden', admissionChanged: true };
    if ('ok' in data.intent) return data.intent;
    return publishProfile(kernelClient(), { ...data.intent, authorization });
  });

/** Publish and activation have distinct native receipts; this call never attempts activation. */
export const publishCurationOnly = createServerFn({ method: 'POST' })
  .validator(validatePublicationRequest)
  .handler(async ({ data }): Promise<PublishReceipt> => {
    const { authorization, reader } = await curationAdmission();
    if (!authorization) return { ok: false, reason: 'forbidden', admissionChanged: true };
    if (!reader || reader !== data.expectedReader) return { ok: false, reason: 'forbidden', admissionChanged: true };
    if ('ok' in data.intent) return data.intent;
    return publishProfileOnly(kernelClient(), { ...data.intent, authorization });
  });

/** Activate the exact immutable profile whose publish receipt is already held by the editor. */
export const activateCuration = createServerFn({ method: 'POST' })
  .validator(validateActivationRequest)
  .handler(async ({ data }): Promise<PublishResult> => {
    const { authorization, reader } = await curationAdmission();
    if (!authorization) return { ok: false, reason: 'forbidden', admissionChanged: true };
    if (!reader || reader !== data.expectedReader) return { ok: false, reason: 'forbidden', admissionChanged: true };
    const intent = data.intent as PublishInput;
    const input: ActivationInput = {
      digest: data.digest,
      expectedHead: intent.expectedHead,
      key: intent.keys.activate,
    };
    return activatePublishedProfile(kernelClient(), { ...input, authorization });
  });

/** Prepared reader binding precedes native admission; native execution strips curator authority from sources. */
export const readDraftPreview = createServerFn({ method: 'POST', strict: false })
  .validator(captureDraftPreview)
  .handler(async ({ data }): Promise<DraftPreviewResult> => {
    const request = getRequest();
    const admission = await curationAdmission();
    if (!data) return { ok: false, reason: 'invalid' };
    return loadDraftPreview(kernelClient() as unknown as DraftPreviewClient, data, admission, request.signal);
  });

/** Inspection uses the current session only at the BFF; every native read is explicitly anonymous. */
export const readPresentationPreview = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => previewInput(value))
  .handler(async ({ data }): Promise<PresentationPreview> => {
    const authorization = await sessionBearer();
    if (!authorization) return { ok: false, reason: 'denied' };
    if (!data) return { ok: false, reason: 'invalid' };
    const origin = (env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN;
    // No fixture fallback can claim to be the current native public page.
    if (!origin) return { ok: false, reason: 'unavailable' };
    return loadPresentationPreview(presentationPreviewClient(origin, globalThis.fetch), data, getRequest().signal);
  });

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
      // Relation slots require a target address; this picker lists descriptive property slots only.
      const admitted = new Set(release.types[result.public.subject.type]?.properties ?? []);
      const fields = Object.entries(release.properties)
        .flatMap(([id, definition]) => {
          if (!admitted.has(id)) return [];
          if (!data.slot && relationHasTargetSlot(id, definition.relation)) return [];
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
