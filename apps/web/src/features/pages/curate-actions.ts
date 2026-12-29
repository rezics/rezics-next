import { platformRegistry, profileDigest, validateProfile, type PresentationProfile } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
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
import { curationAdmission, uuid } from './curation-request';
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

export type CurationRead =
  | { ok: true; reader: string; digest: string; head: number; profile: PresentationProfile; advice?: CurationAdvice }
  | { ok: false; reason: 'signed-out' }
  | CurationFailure;

type CurationReadInput = { expectedReader?: string } | undefined;
type PublicationRequest = { expectedReader: string; intent: PublishInput | CurationFailure };
type ActivationRequest = PublicationRequest & { digest: string };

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
