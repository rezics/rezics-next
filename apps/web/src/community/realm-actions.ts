import { createServerFn } from '@tanstack/react-start';
import { validateRealmClaimStatusRead, type RealmClaimStatusInput } from './realm-claim-status';
import { readRealmClaimStatus, type RealmClaimStatusEnv } from './realm-claim-status-native';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, requestLocale } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import type { RealmPublicationCategory } from './contract/visit';
import * as v from 'valibot';
import { prepareSession, viewerCredential } from '../session/request';
import { idempotencyKeyPattern, validateAddress, validateCursor, validateRealm } from './realm-action-input';
import { setupCredential, setupReadPreparation } from './realm-setup-session.server';
import {
  commandSetup,
  readSetup,
  readSetupChoice,
  setupCommandSchema,
  setupReadSchema,
  setupChoiceSchema,
  type SetupFailure,
  type SetupReaderProvenance,
} from './realm-setup';
import {
  requestRealmMembership,
  requestRealmMemberAddition,
  loadRealmPageWithOrigin,
  locateRealmWithOrigin,
  namePublishedTypes,
  loadRealmShelfPageWithOrigin,
  type Located,
  type MembershipResult,
  type RealmMemberAdditionInput,
  type ReaderOrigin,
  type ShelfPage,
  type PublishedSubject,
  type RealmPageData,
} from './realm-page-model';
import { loadRealmBans, loadRealmBanTarget, validateBanRead, validateBanWrite, writeRealmBan } from './realm-bans';
import {
  realmAppearanceReadSchema,
  realmAppearanceCommandSchema,
  realmAppearanceChoiceSchema,
} from './realm-presentation';
import { readRealmAppearance, changeRealmAppearance, selectRealmAppearance } from './realm-presentation-native';
import { lifecycleReadSchema, lifecycleCommandSchema, lifecycleDestinationSchema } from './container-lifecycle-input';
import { nativeContainerLifecycleAdapter } from './container-lifecycle-native';
import { readRealmClaim, writeRealmClaim } from './realm-claim-native';
import { validateRealmClaimInput, type RealmClaimInput } from './realm-claim';
import { setupContextDirectorySchema } from './setup-context-native';
import { readNativeContextDirectory } from '../kernel/context-directory';
import { requestLanguages } from '../kernel/languages';
import { reportVerificationConfig } from '../report/verification-config';
import { rulesOpeningSchema } from './realm-rules-authoring/contract';
import { prepareRealmRules, publishRealmRulesOpening } from './realm-rules-authoring/native';

function validateChange(input: unknown): { realmId: string; action: 'join' | 'leave'; idempotencyKey: string } {
  if (
    !input ||
    typeof input !== 'object' ||
    !('realmId' in input) ||
    typeof input.realmId !== 'string' ||
    input.realmId.length === 0 ||
    input.realmId.length > 128 ||
    !('action' in input) ||
    (input.action !== 'join' && input.action !== 'leave') ||
    !('idempotencyKey' in input) ||
    typeof input.idempotencyKey !== 'string' ||
    !idempotencyKeyPattern.test(input.idempotencyKey)
  )
    throw new Error('Invalid Realm membership request');
  return { realmId: input.realmId, action: input.action, idempotencyKey: input.idempotencyKey };
}

function validateMemberAddition(input: unknown): RealmMemberAdditionInput {
  if (
    !input ||
    typeof input !== 'object' ||
    !('realmId' in input) ||
    typeof input.realmId !== 'string' ||
    !idempotencyKeyPattern.test(input.realmId) ||
    !('accountId' in input) ||
    typeof input.accountId !== 'string' ||
    !idempotencyKeyPattern.test(input.accountId) ||
    !('idempotencyKey' in input) ||
    typeof input.idempotencyKey !== 'string' ||
    !idempotencyKeyPattern.test(input.idempotencyKey)
  )
    throw new Error('Invalid Realm member addition');
  return { realmId: input.realmId, accountId: input.accountId, idempotencyKey: input.idempotencyKey };
}

export const readRealmPage = createServerFn({ method: 'GET' })
  .validator(validateAddress)
  .handler(async ({ data }): Promise<RealmPageData & { readerOrigin: ReaderOrigin }> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const result = await loadRealmPageWithOrigin(
      kernelClient(),
      request,
      env as Partial<SessionEnv>,
      { ...data, languages: requestLanguages(requestLocale(request) ?? 'en') },
      data.credentialMode,
    );
    return {
      ...(await namePublishedTypes(result.value, requestLocale(request) ?? 'en')),
      reportVerification: reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]),
      readerOrigin: result.readerOrigin,
    };
  });

export const locateRealmPage = createServerFn({ method: 'GET' })
  .validator(validateRealm)
  .handler(async ({ data }): Promise<Located & { readerOrigin: ReaderOrigin }> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const result = await locateRealmWithOrigin(
      kernelClient(),
      request,
      env as Partial<SessionEnv>,
      { ...data, languages: requestLanguages(requestLocale(request) ?? 'en') },
      data.credentialMode,
    );
    const located = result.value;
    return located.kind === 'page'
      ? {
          ...located,
          page: {
            ...(await namePublishedTypes(located.page, requestLocale(request) ?? 'en')),
            reportVerification: reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]),
          },
          readerOrigin: result.readerOrigin,
        }
      : { ...located, readerOrigin: result.readerOrigin };
  });

export const changeRealmMembership = createServerFn({ method: 'POST' })
  .validator(validateChange)
  .handler(async ({ data }): Promise<MembershipResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    try {
      return await requestRealmMembership(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
    } catch {
      return { outcome: 'refused' };
    }
  });

export const addRealmMember = createServerFn({ method: 'POST' })
  .validator(validateMemberAddition)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return requestRealmMemberAddition(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const readRealmClaimState = createServerFn({ method: 'GET' })
  .validator(validateRealm)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return readRealmClaim(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const readOwnRealmClaimStatus = createServerFn({ method: 'GET' })
  .validator((input: RealmClaimStatusInput) => validateRealmClaimStatusRead(input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return readRealmClaimStatus(kernelClient(), getRequest(), env as RealmClaimStatusEnv, data);
  });

export const submitRealmClaim = createServerFn({ method: 'POST' })
  .validator((input: RealmClaimInput) => validateRealmClaimInput(input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return writeRealmClaim(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

function withSetupReader<T extends object>(
  result: T,
  reader: SetupReaderProvenance,
): T & { reader: SetupReaderProvenance } {
  return { ...result, reader };
}

function setupReadDenied(reader: SetupReaderProvenance): SetupFailure {
  return withSetupReader({ kind: 'failure', reason: 'denied', status: 401 } as const, reader);
}

async function lifecycleAdapter() {
  const authorization = await setupCredential();
  return nativeContainerLifecycleAdapter(kernelClient(), authorization, requestLocale() ?? 'en');
}

export const readContainerLifecycle = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(lifecycleReadSchema, input))
  .handler(async ({ data }) => (await lifecycleAdapter()).read(data.target, data.contextId));

export const changeContainerLifecycle = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(lifecycleCommandSchema, input))
  .handler(async ({ data }) => (await lifecycleAdapter()).change(data));

export const readContainerLifecycleDestination = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(lifecycleDestinationSchema, input))
  .handler(async ({ data }) => (await lifecycleAdapter()).destination(data.target, data.contextId));

export const readRealmSetup = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(setupReadSchema, input))
  .handler(async ({ data }) => {
    const prepared = await setupReadPreparation();
    const result = prepared.authorization
      ? await readSetup(kernelClient(), prepared.authorization, data.realmId)
      : setupReadDenied(prepared.reader);
    return withSetupReader(result, prepared.reader);
  });

export const resolveRealmSetupChoice = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(setupChoiceSchema, input))
  .handler(async ({ data }) => {
    const prepared = await setupReadPreparation();
    const result = prepared.authorization
      ? await readSetupChoice(kernelClient(), prepared.authorization, data, requestLocale() ?? 'en')
      : setupReadDenied(prepared.reader);
    return withSetupReader(result, prepared.reader);
  });

export const searchRealmSetupContexts = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(setupContextDirectorySchema, input))
  .handler(async ({ data }) => {
    const prepared = await setupReadPreparation();
    const result = prepared.authorization
      ? await readNativeContextDirectory(kernelClient().contexts, prepared.authorization, {
          query: data.query,
          ...(data.cursor !== undefined ? { cursor: data.cursor } : {}),
          signal: prepared.request.signal,
        })
      : { kind: 'denied' as const };
    return withSetupReader(result, prepared.reader);
  });

export const changeRealmSetup = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(setupCommandSchema, input))
  .handler(async ({ data }) => commandSetup(kernelClient(), await setupCredential(), data));

function validateShelf(input: unknown) {
  return { ...validateRealm(input), ...validateCursor(input) };
}

function validatePublicationShelf(
  input: unknown,
): ReturnType<typeof validateShelf> & { category?: RealmPublicationCategory } {
  const shelf = validateShelf(input);
  if (!input || typeof input !== 'object' || !('category' in input) || input.category === undefined) return shelf;
  if (input.category !== 'characters' && input.category !== 'works' && input.category !== 'concepts')
    throw new Error('Invalid Realm publication category');
  return { ...shelf, category: input.category };
}

export const readRealmPublications = createServerFn({ method: 'GET' })
  .validator(validatePublicationShelf)
  .handler(async ({ data }): Promise<ShelfPage<PublishedSubject> & { readerOrigin: ReaderOrigin }> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const result = await loadRealmShelfPageWithOrigin(kernelClient(), request, env as Partial<SessionEnv>, {
      ...data,
      languages: requestLanguages(requestLocale(request) ?? 'en'),
    });
    if (result.value.kind !== 'page') return { ...result.value, readerOrigin: result.readerOrigin };
    const { typeNames } = await import('../subject/definitions');
    const primary = (subject: PublishedSubject) => subject.primaryType ?? subject.types[0];
    const types = result.value.items.map(primary).filter((type) => type !== undefined);
    const names = await typeNames([...new Set(types)], requestLocale(request) ?? 'en');
    return {
      ...result.value,
      readerOrigin: result.readerOrigin,
      items: result.value.items.map((subject) => {
        const typeName = names.get(primary(subject) ?? '');
        return { ...subject, ...(typeName ? { typeName } : {}) };
      }),
    };
  });

export const readRealmBans = createServerFn({ method: 'GET' })
  .validator(validateBanRead)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadRealmBans(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const resolveRealmBanTarget = createServerFn({ method: 'GET' })
  .validator((handle: unknown) => {
    if (typeof handle !== 'string' || handle.length > 64) throw new Error('Invalid account handle');
    return handle;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadRealmBanTarget(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const changeRealmBan = createServerFn({ method: 'POST' })
  .validator(validateBanWrite)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return writeRealmBan(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const readRealmAppearanceSettings = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(realmAppearanceReadSchema, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    return readRealmAppearance(kernelClient(), viewerCredential(request), data.realmId);
  });

export const readRealmRulesAuthoring = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(realmAppearanceReadSchema, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    return authorization
      ? prepareRealmRules(kernelClient(), authorization, data.realmId, request.signal)
      : { kind: 'denied' as const };
  });

export const publishRulesOpening = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(rulesOpeningSchema, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    return authorization
      ? publishRealmRulesOpening(kernelClient(), authorization, data, request.signal)
      : { ok: false as const, reason: 'forbidden' as const };
  });

export const changeRealmAppearanceSettings = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(realmAppearanceCommandSchema, input))
  .handler(async ({ data }) => {
    return changeRealmAppearance(data, kernelClient(), await setupCredential());
  });

export const resolveRealmAppearanceChoice = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(realmAppearanceChoiceSchema, input))
  .handler(async ({ data }) => {
    return selectRealmAppearance(data, kernelClient(), await setupCredential());
  });
