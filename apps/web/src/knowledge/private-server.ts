import {
  memoViewSet,
  readMemoViews,
  replaceMemoViews,
  type MemoViewsRead,
  type MemoViewsWrite,
} from './memo-views-data';
import { admitBodyPage, validBodyQuery, type BodyRead } from './body-read';
import { admitTitlePage, type TitleRead } from './title-read';
import { memoChange, memoQuery, readMemo, writeMemo, type MemoResult, type MemoOutcome } from './memo';
import {
  readAccountTable,
  tableIntent,
  tableQuery,
  writeAccountTable,
  type TableFailure,
  type TablePage,
  type TableRead,
  type TableSaved,
} from './table-account-wire';
import { admitCommandReferences, parseReferenceTarget } from './reference-model';
import { inspectKnowledgeReference, type ReferenceInspection } from './reference-read';
import {
  parseOrganizationRequest,
  readOrganization,
  moveOrganizationPlacement,
  type OrganizationReadResult,
  type OrganizationMoveResult,
} from './organization-read';
import {
  copyKnowledgeTransfer,
  exportKnowledgeTransfer,
  parseKnowledgeTransferSource,
  readKnowledgeCopy,
  type KnowledgeCopyResult,
  type KnowledgeCopyReadback,
  type KnowledgeExportResult,
} from './transfer';
import {
  downloadKnowledgeNotebookBackup,
  isKnowledgeRestoreDigest,
  knowledgeRestoreMaxBytes,
  parseKnowledgeRestoreAddress,
  previewKnowledgeRestore,
  restoreKnowledgeFile,
  type KnowledgeNotebookBackupResult,
  type KnowledgeRestorePreviewResult,
  type KnowledgeRestoreResult,
} from './restore-transfer';
import { parseDocument, type DocumentSnapshot } from '@rezics/document';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { lookupIdentity } from '../accounts/resource-access/read';
import { readPageAuthors } from '../identity/read';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { cookie, SESSION_COOKIE } from '../session/cookies';
import { isSessionUnavailableError } from '../session/unavailable';
import {
  admitKnowledgeOutline,
  KNOWLEDGE_NAVIGATION_PAGE_LIMIT,
  parseKnowledgeNavigationCursor,
  readKnowledgeOutline,
  readKnowledgeOwnedNotebooks,
  type KnowledgeOutlineRead,
  type KnowledgeOwnedNotebooksRead,
} from './navigation.ts';
import {
  admitKnowledgePrivateHead,
  admitKnowledgeRevisionResult,
  knowledgeRevisionBody,
  createKnowledgePrivateDocument,
  createKnowledgePrivateNotebook,
  readKnowledgePrivateHead,
  reviseKnowledgePrivateDocument,
} from './private-document';
import { parseKnowledgePrivateAddress } from './notebook-address';
import {
  isKnowledgeId,
  type KnowledgeDocumentCommand,
  type KnowledgePrivateAddress,
  type KnowledgePrivateHead,
  type KnowledgeRevisionCommand,
} from './private-knowledge';

import type { NotebookRenameReadResult, NotebookRenameResult } from './notebook-rename-panel';
import {
  admitKnowledgeNotebookTrash,
  KNOWLEDGE_NOTEBOOK_TRASH_LIMIT,
  KNOWLEDGE_NOTEBOOK_TRASH_QUERY_MAX,
  type KnowledgeNotebookTrashRead,
} from './notebook-trash-read';
import {
  knowledgePublicationDigest,
  readKnowledgePublicationPreview,
  selectKnowledgePublication,
  type KnowledgePublicationPreviewResult,
} from './publication';
import { parseKnowledgeReadRequest, readKnowledgePublicDocument } from './public-read';
import {
  changeKnowledgeLifecycle,
  readKnowledgeLifecycle,
  isKnowledgeLifecycleGeneration,
  type KnowledgeLifecycleRead,
} from './lifecycle';
import {
  parseKnowledgeNavigationRequest,
  readKnowledgeNavigation,
  type KnowledgeNavigationResult,
} from './navigation-read';

import {
  admitKnowledgeHistoryComparison,
  parseKnowledgeHistoryCursor,
  parseKnowledgeHistoryPair,
  readKnowledgeHistory,
  readKnowledgeHistoryComparison,
  type KnowledgeHistoryRead,
  type KnowledgeHistoryCompareRead,
} from './history';
import { parseKnowledgeBacklinksRequest, readKnowledgeBacklinks, type KnowledgeBacklinksRead } from './backlinks-read';

import {
  admitKnowledgeCollaboration,
  admitKnowledgeCollaborationIdentity,
  admitKnowledgeCollaborators,
  collaborationReadFailure,
  isKnowledgeCollaboratorRole,
  KNOWLEDGE_COLLABORATOR_PAGE_SIZE,
  normalizeKnowledgeCollaboratorHandle,
  type KnowledgeCollaborationRead,
  type KnowledgeCollaboratorChangeResult,
  type KnowledgeCollaboratorTarget,
  type KnowledgeCollaboratorLookup,
  type KnowledgeCollaboratorsRead,
} from './notebook-collaboration';

const domain = 'rezics:knowledge-private-visit:v1';
const tokenPattern = /^[A-Za-z0-9_-]{1,8192}$/;
const commandKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

type Identity = { viewer: string; csrfToken: string; authorization: string };
type Preparation = { state: 'ready'; viewer: string; csrfToken: string; credential: string };
type ClosedIdentity = { state: 'signed-out' } | { state: 'unavailable'; status?: number } | { state: 'retired' };
export type KnowledgePrivatePreparation = Preparation | { state: 'signed-out' | 'unavailable' | 'retired' };
export type KnowledgePrivateVisitRead =
  | { state: 'ready'; viewer: string; csrfToken: string; credential: string; head: KnowledgePrivateHead }
  | { state: 'denied'; status: 401 | 403 }
  | { state: 'not-found'; status: 404 }
  | { state: 'unavailable'; status: number }
  | { state: 'signed-out' | 'retired' };

async function currentIdentity(): Promise<Identity | 'signed-out' | 'unavailable'> {
  const request = getRequest();
  try {
    await prepareSession(request, env as Partial<SessionEnv>);
    const viewer = sessionSubject(request);
    const authorization = viewerCredential(request);
    const csrfToken = requestCsrfToken(request);
    if (!viewer || !authorization || !csrfToken) return 'signed-out';
    return { viewer, authorization, csrfToken };
  } catch (error) {
    if (isSessionUnavailableError(error)) return 'unavailable';
    throw error;
  }
}

function boundIdentity(value: unknown): { viewer: string; csrfToken: string } | null {
  if (!record(value) || typeof value.viewer !== 'string' || !value.viewer || typeof value.csrfToken !== 'string')
    return null;
  return { viewer: value.viewer, csrfToken: value.csrfToken };
}

function currentFor(
  expected: { viewer: string; csrfToken: string },
  current: Identity | 'signed-out' | 'unavailable',
): Identity | ClosedIdentity {
  if (current === 'unavailable') return { state: 'unavailable' };
  if (current === 'signed-out') return { state: 'signed-out' };
  if (current.viewer !== expected.viewer || current.csrfToken !== expected.csrfToken) return { state: 'retired' };
  return current;
}

function envContext(environment: Partial<SessionEnv>): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify([domain, environment.AUTH_ISSUER, environment.API_RESOURCE, environment.WEBSITE_CLIENT_ID]),
  );
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

async function encryptionKey(environment: Partial<SessionEnv>): Promise<CryptoKey> {
  if (!environment.WEBSITE_CLIENT_KEY) throw new Error('Missing Web credential key');
  const raw = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${domain}\n${environment.WEBSITE_CLIENT_KEY}`),
  );
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

function tokenOf(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesOf(token: string): Uint8Array {
  const base64 = token.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (character) =>
    character.charCodeAt(0),
  );
}

async function captureCredential(request: Request, identity: Identity): Promise<string> {
  const sessionId = cookie(request, SESSION_COOKIE);
  if (!sessionId) throw new Error('Missing signed-in session cookie');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(
    JSON.stringify({
      binding: [new URL(request.url).origin, sessionId, identity.viewer],
      viewer: identity.viewer,
      csrfToken: identity.csrfToken,
      authorization: identity.authorization,
    }),
  );
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: arrayBuffer(iv),
        additionalData: arrayBuffer(envContext(env as Partial<SessionEnv>)),
      },
      await encryptionKey(env as Partial<SessionEnv>),
      arrayBuffer(plaintext),
    ),
  );
  const token = tokenOf(new Uint8Array([...iv, ...encrypted]));
  if (!tokenPattern.test(token)) throw new Error('Knowledge session credential exceeds form bound');
  return token;
}

async function originalCredential(request: Request, identity: Identity, token: string): Promise<string | null> {
  if (!tokenPattern.test(token)) return null;
  try {
    const bytes = bytesOf(token);
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: arrayBuffer(bytes.slice(0, 12)),
        additionalData: arrayBuffer(envContext(env as Partial<SessionEnv>)),
      },
      await encryptionKey(env as Partial<SessionEnv>),
      arrayBuffer(bytes.slice(12)),
    );
    const captured = JSON.parse(new TextDecoder().decode(plaintext)) as {
      binding: unknown;
      viewer: string;
      csrfToken: string;
      authorization: string;
    };
    const sessionId = cookie(request, SESSION_COOKIE);
    const binding = [new URL(request.url).origin, sessionId, identity.viewer];
    return sessionId &&
      captured.viewer === identity.viewer &&
      captured.csrfToken === identity.csrfToken &&
      JSON.stringify(captured.binding) === JSON.stringify(binding) &&
      typeof captured.authorization === 'string'
      ? captured.authorization
      : null;
  } catch {
    return null;
  }
}

function expectedViewer(value: unknown): string {
  if (typeof value !== 'string' || !isKnowledgeId(value)) throw new Error('Invalid Knowledge viewer');
  return value;
}

function expectedSession(value: unknown) {
  const expected = boundIdentity(value);
  if (!expected || !isKnowledgeId(expected.viewer) || !expected.csrfToken)
    throw new Error('Invalid Knowledge session binding');
  return expected;
}

function address(value: unknown): KnowledgePrivateAddress {
  const parsed = parseKnowledgePrivateAddress(value);
  if (!parsed) throw new Error('Invalid private Knowledge address');
  return parsed;
}

function boundedText(value: unknown, maximum: number, label: string, minimum = 1): string {
  if (typeof value !== 'string' || value.length < minimum || value.length > maximum)
    throw new Error(`Invalid Knowledge ${label}`);
  return value;
}

function boundedId(value: unknown, label: string): string {
  if (!isKnowledgeId(value)) throw new Error(`Invalid Knowledge ${label}`);
  return value;
}

function language(value: unknown): string | null {
  if (value === null) return null;
  return boundedText(value, 64, 'language');
}

function documentBody(value: unknown): DocumentSnapshot {
  try {
    return parseDocument(value);
  } catch {
    throw new Error('Invalid Knowledge document body');
  }
}

function commandKey(value: unknown): string {
  if (typeof value !== 'string' || !commandKeyPattern.test(value)) throw new Error('Invalid Knowledge command key');
  return value;
}

function credential(value: unknown): string {
  if (typeof value !== 'string' || !tokenPattern.test(value)) throw new Error('Invalid Knowledge command credential');
  return value;
}

export const prepareKnowledgePrivateVisit = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    if (!record(value) || !isKnowledgeId(value.subjectId)) throw new Error('Invalid Knowledge Subject');
    return { subjectId: value.subjectId, expectedViewer: expectedViewer(value.expectedViewer) };
  })
  .handler(async ({ data }): Promise<KnowledgePrivatePreparation> => {
    setResponseHeader('cache-control', 'private, no-store');
    const current = await currentIdentity();
    if (current === 'unavailable' || current === 'signed-out') return { state: current };
    if (current.viewer !== data.expectedViewer) return { state: 'retired' };
    const identity = current;
    try {
      const token = await captureCredential(getRequest(), identity);
      return { state: 'ready', viewer: identity.viewer, csrfToken: identity.csrfToken, credential: token };
    } catch {
      return { state: 'unavailable' };
    }
  });

export const readKnowledgePrivateVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid private Knowledge read');
    return { address: address(value.address), expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<KnowledgePrivateVisitRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) {
      return identity.state === 'unavailable' ? { state: 'unavailable', status: 503 } : { state: identity.state };
    }
    try {
      const result = await readKnowledgePrivateHead(kernelClient(), {
        ...data.address,
        accountId: identity.viewer,
        authorization: identity.authorization,
      });
      if (result.state !== 'ready') return result;
      const token = await captureCredential(getRequest(), identity);
      return {
        state: 'ready',
        viewer: identity.viewer,
        csrfToken: identity.csrfToken,
        credential: token,
        head: result.head,
      };
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable', status: 503 };
      return { state: 'unavailable', status: 503 };
    }
  });

type CommandBinding = { viewer: string; csrfToken: string; credential: string; idempotencyKey: string };

async function commandIdentity(binding: CommandBinding): Promise<Identity | ClosedIdentity> {
  const identity = currentFor(binding, await currentIdentity());
  if ('state' in identity) return identity;
  const authorization = await originalCredential(getRequest(), identity, binding.credential);
  return authorization ? { ...identity, authorization } : { state: 'retired' };
}

function commandBinding(value: Record<string, unknown>): CommandBinding {
  const expected = expectedSession(value);
  return {
    ...expected,
    credential: credential(value.credential),
    idempotencyKey: commandKey(value.idempotencyKey),
  };
}

export const readKnowledgeLifecycleVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge lifecycle read');
    return { address: address(value.address), expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<KnowledgeLifecycleRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return identity.state === 'unavailable' ? { state: 'unavailable', status: 503 } : identity;
    try {
      const result = await readKnowledgeLifecycle(kernelClient(), {
        ...data.address,
        accountId: identity.viewer,
        authorization: identity.authorization,
      });
      if (result.state !== 'ready') return result;
      return {
        ...result,
        binding: {
          viewer: identity.viewer,
          csrfToken: identity.csrfToken,
          credential: await captureCredential(getRequest(), identity),
        },
      };
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable', status: 503 };
      throw error;
    }
  });

export const changeKnowledgeLifecycleRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (
      !record(value) ||
      !(value.action === 'trash' || value.action === 'restore') ||
      !isKnowledgeLifecycleGeneration(value.expectedGeneration)
    )
      throw new Error('Invalid Knowledge lifecycle command');
    return {
      address: address(value.address),
      action: value.action as 'trash' | 'restore',
      expectedStructureRevisionId: boundedId(value.expectedStructureRevisionId, 'structure revision'),
      expectedGeneration: value.expectedGeneration,
      binding: commandBinding(value),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return identity;
    try {
      return await changeKnowledgeLifecycle(kernelClient(), {
        ...data,
        idempotencyKey: data.binding.idempotencyKey,
        authorization: identity.authorization,
      });
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'unavailable', status: 503 } : { state: 'uncertain' as const };
    }
  });

export const createKnowledgePrivateNotebookRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !isKnowledgeId(value.subjectId)) throw new Error('Invalid Knowledge notebook command');
    return {
      subjectId: value.subjectId,
      title: boundedText(value.title, 256, 'notebook title'),
      binding: commandBinding(value),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return identity;
    try {
      return await createKnowledgePrivateNotebook(kernelClient(), {
        subjectId: data.subjectId,
        title: data.title,
        idempotencyKey: data.binding.idempotencyKey,
        authorization: identity.authorization,
      });
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'unavailable', status: 503 } : { state: 'uncertain' };
    }
  });

function parentPlacement(value: unknown): string | null {
  if (value === null) return null;
  return boundedId(value, 'parent placement');
}

function navigationCursor(value: unknown): string | null {
  const parsed = parseKnowledgeNavigationCursor(value);
  if (parsed === undefined) throw new Error('Invalid Knowledge navigation cursor');
  return parsed;
}

function createDocumentInput(value: unknown): Omit<KnowledgeDocumentCommand, 'authorization'> & {
  viewer: string;
  csrfToken: string;
  credential: string;
} {
  if (!record(value) || !isKnowledgeId(value.subjectId) || !isKnowledgeId(value.notebookId))
    throw new Error('Invalid Knowledge document command');
  if (value.requireUnshared !== undefined && value.requireUnshared !== true)
    throw new Error('Invalid notebook audience');
  const subjectIds = value.subjectIds;
  if (
    subjectIds !== undefined &&
    (!Array.isArray(subjectIds) ||
      subjectIds.length > 64 ||
      !subjectIds.every(isKnowledgeId) ||
      new Set([value.subjectId, ...subjectIds]).size > 64)
  )
    throw new Error('Invalid Knowledge document subjects');
  const expected = expectedSession(value);
  const body = documentBody(value.body);
  const references = admitCommandReferences(body, value.references);
  if (!references) throw new Error('Invalid Knowledge reference manifest or component');
  return {
    ...expected,
    credential: credential(value.credential),
    idempotencyKey: commandKey(value.idempotencyKey),
    subjectId: value.subjectId,
    ...(subjectIds === undefined ? {} : { subjectIds }),
    ...(value.requireUnshared === true ? { requireUnshared: true } : {}),
    notebookId: value.notebookId,
    structureRevisionId: boundedId(value.structureRevisionId, 'structure revision'),
    parentPlacementId: parentPlacement(value.parentPlacementId),
    title: boundedText(value.title, 512, 'document title'),
    language: language(value.language),
    body,
    references,
    licence: boundedText(value.licence, 128, 'licence'),
  };
}

export const readKnowledgeOwnedNotebooksRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge notebook inventory read');
    return { expected: expectedSession(value), cursor: navigationCursor(value.cursor) };
  })
  .handler(async ({ data }): Promise<KnowledgeOwnedNotebooksRead | ClosedIdentity> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return identity;
    try {
      return await readKnowledgeOwnedNotebooks(kernelClient(), {
        accountId: identity.viewer,
        cursor: data.cursor,
        authorization: identity.authorization,
      });
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable', status: 503 };
      return { state: 'unavailable', status: 503 };
    }
  });

export const readKnowledgeOutlineRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !isKnowledgeId(value.notebookId)) throw new Error('Invalid Knowledge outline read');
    if (value.appliedSubjectId !== undefined && !isKnowledgeId(value.appliedSubjectId))
      throw new Error('Invalid applied Subject');
    return {
      expected: expectedSession(value),
      appliedSubjectId: value.appliedSubjectId,
      notebookId: value.notebookId,
      parentPlacementId: parentPlacement(value.parentPlacementId),
      cursor: navigationCursor(value.cursor),
    };
  })
  .handler(async ({ data }): Promise<KnowledgeOutlineRead | ClosedIdentity> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return identity;
    try {
      return await readKnowledgeOutline(kernelClient(), {
        accountId: identity.viewer,
        notebookId: data.notebookId,
        parentPlacementId: data.parentPlacementId,
        cursor: data.cursor,
        ...(data.appliedSubjectId === undefined ? {} : { appliedSubjectId: data.appliedSubjectId }),
        authorization: identity.authorization,
      });
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable', status: 503 };
      return { state: 'unavailable', status: 503 };
    }
  });

export const createKnowledgePrivateDocumentRequest = createServerFn({ method: 'POST' })
  .validator(createDocumentInput)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data);
    if ('state' in identity) return identity;
    try {
      return await createKnowledgePrivateDocument(kernelClient(), { ...data, authorization: identity.authorization });
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'unavailable', status: 503 } : { state: 'uncertain' };
    }
  });

function reviseInput(value: unknown): Omit<KnowledgeRevisionCommand, 'authorization'> & {
  viewer: string;
  csrfToken: string;
  credential: string;
} {
  if (!record(value) || !isKnowledgeId(value.documentId)) throw new Error('Invalid Knowledge revision command');
  const guard = value.unsharedDestination;
  if (guard !== undefined && !record(guard)) throw new Error('Invalid Knowledge revision destination');
  const expected = expectedSession(value);
  if (!Array.isArray(value.subjectIds) || value.subjectIds.length > 64 || !value.subjectIds.every(isKnowledgeId))
    throw new Error('Invalid Knowledge revision subjects');
  const body = documentBody(value.body);
  const references = admitCommandReferences(body, value.references);
  if (!references) throw new Error('Invalid Knowledge reference manifest or component');
  return {
    ...expected,
    credential: credential(value.credential),
    idempotencyKey: commandKey(value.idempotencyKey),
    documentId: value.documentId,
    ...(guard && {
      unsharedDestination: {
        notebookId: boundedId(guard.notebookId, 'notebook'),
        placementId: boundedId(guard.placementId, 'placement'),
        structureRevisionId: boundedId(guard.structureRevisionId, 'structure revision'),
        metadataRevisionId: boundedId(guard.metadataRevisionId, 'metadata revision'),
      },
    }),
    expectedHeadRevisionId: boundedId(value.expectedHeadRevisionId, 'head revision'),
    title: boundedText(value.title, 512, 'document title'),
    language: language(value.language),
    body,
    references,
    licence: boundedText(value.licence, 128, 'licence'),
    subjectIds: [...value.subjectIds],
  };
}

export const reviseKnowledgePrivateDocumentRequest = createServerFn({ method: 'POST' })
  .validator(reviseInput)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data);
    if ('state' in identity) return identity;
    try {
      return await reviseKnowledgePrivateDocument(kernelClient(), { ...data, authorization: identity.authorization });
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'unavailable', status: 503 } : { state: 'uncertain' };
    }
  });

export const readKnowledgePublishedRevisionVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.selection)) throw new Error('Invalid Knowledge publication selection');
    const { documentId, publicationId, locale } = value.selection;
    const request = parseKnowledgeReadRequest({ documentId, locale });
    if (!request || !isKnowledgeId(publicationId)) throw new Error('Invalid Knowledge publication selection');
    return { request, publicationId, expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<string | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return null;
    try {
      const result = await readKnowledgePublicDocument(kernelClient(data.request.locale), data.request);
      return result.state === 'ready' && result.document.publicationId === data.publicationId
        ? result.document.revisionId
        : null;
    } catch {
      return null;
    }
  });

export const readKnowledgePublicationPreviewVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.input)) throw new Error('Invalid Knowledge publication preview');
    const input = value.input;
    return {
      expected: expectedSession(value.expected),
      input: {
        notebookId: boundedId(input.notebookId, 'notebook'),
        documentId: boundedId(input.documentId, 'document'),
        expectedHeadRevisionId: boundedId(input.expectedHeadRevisionId, 'head revision'),
        expectedPublicationId:
          input.expectedPublicationId === null ? null : boundedId(input.expectedPublicationId, 'publication'),
        revisionId: boundedId(input.revisionId, 'selected revision'),
      },
    };
  })
  .handler(async ({ data }): Promise<KnowledgePublicationPreviewResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      return await readKnowledgePublicationPreview(kernelClient(), {
        ...data.input,
        accountId: identity.viewer,
        authorization: identity.authorization,
      });
    } catch {
      return { state: 'unavailable' };
    }
  });

/** The existing prepared-session binding also fences publication and exact replay. */
export const selectKnowledgePublicationRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge publication command');
    const proof = value.previewSha256;
    if (
      value.revisionId === null
        ? proof !== undefined
        : typeof proof !== 'string' || !knowledgePublicationDigest.test(proof)
    )
      throw new Error('Invalid Knowledge publication proof');
    return {
      ...commandBinding(value),
      documentId: boundedId(value.documentId, 'document'),
      expectedHeadRevisionId: boundedId(value.expectedHeadRevisionId, 'head revision'),
      expectedPublicationId:
        value.expectedPublicationId === null ? null : boundedId(value.expectedPublicationId, 'publication'),
      revisionId: value.revisionId === null ? null : boundedId(value.revisionId, 'selected revision'),
      ...(typeof proof === 'string' ? { previewSha256: proof } : {}),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data);
    if ('state' in identity) return identity;
    try {
      return await selectKnowledgePublication(kernelClient(), { ...data, authorization: identity.authorization });
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'unavailable', status: 503 } : { state: 'uncertain' };
    }
  });

/** Private navigation shares the editor's prepared session and exact CSRF/viewer admission. */
export const readKnowledgeNavigationVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge navigation read');
    const request = parseKnowledgeNavigationRequest(value.request);
    if (!request) throw new Error('Invalid Knowledge navigation address');
    return { request, expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<KnowledgeNavigationResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      return await readKnowledgeNavigation(kernelClient(), {
        request: data.request,
        accountId: identity.viewer,
        authorization: identity.authorization,
      });
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable' };
      throw error;
    }
  });

export const readNotebookBodies = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || typeof value.q !== 'string' || !validBodyQuery(value.q))
      throw new Error('Invalid notebook phrase');
    return {
      notebookId: boundedId(value.notebookId, 'notebook'),
      expected: expectedSession(value.expected),
      q: value.q.trim(),
      cursor: navigationCursor(value.cursor),
    };
  })
  .handler(async ({ data }): Promise<BodyRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      const result = await kernelClient()
        .accounts({ accountId: identity.viewer })
        .knowledge.notebooks({ notebookId: data.notebookId })
        .documents.$search.post(
          { q: data.q, ...(data.cursor ? { cursor: data.cursor } : {}) },
          {
            headers: { authorization: identity.authorization },
            fetch: { ...notebookFetch, signal: getRequest().signal },
          },
        );
      return admitBodyPage(result.status, result.error ? null : result.data, data.notebookId, data);
    } catch {
      return { state: 'unavailable' };
    }
  });

export const readNotebookTitles = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || typeof value.collaboration !== 'boolean') throw new Error('Invalid notebook title read');
    const titlePrefix = boundedText(value.titlePrefix, 512, 'title prefix').trim();
    if (!titlePrefix || titlePrefix.includes('\0')) throw new Error('Invalid notebook title prefix');
    return {
      notebookId: boundedId(value.notebookId, 'notebook'),
      expected: expectedSession(value.expected),
      collaboration: value.collaboration,
      titlePrefix,
      cursor: navigationCursor(value.cursor),
    };
  })
  .handler(async ({ data }): Promise<TitleRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    const options = {
      query: {
        limit: KNOWLEDGE_NAVIGATION_PAGE_LIMIT,
        titlePrefix: data.titlePrefix,
        ...(data.cursor ? { cursor: data.cursor } : {}),
      },
      headers: { authorization: identity.authorization },
      fetch: notebookFetch,
    };
    const client = kernelClient();
    try {
      const result = data.collaboration
        ? await client.knowledge.notebooks({ id: data.notebookId }).collaboration.outline.get(options)
        : await client
            .accounts({ accountId: identity.viewer })
            .knowledge.notebooks({ notebookId: data.notebookId })
            .outline.get(options);
      return admitTitlePage(result.status, result.error ? null : result.data, data.notebookId, data);
    } catch {
      return { state: 'unavailable' };
    }
  });

/** Explicit private history reads use the prepared viewer, never an account supplied by the browser. */
export const readKnowledgeHistoryVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge history read');
    const cursor = parseKnowledgeHistoryCursor(value.cursor);
    if (cursor === undefined) throw new Error('Invalid Knowledge history cursor');
    return { address: address(value.address), expected: expectedSession(value.expected), cursor };
  })
  .handler(async ({ data }): Promise<KnowledgeHistoryRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return identity;
    try {
      return await readKnowledgeHistory(kernelClient(), {
        ...data.address,
        cursor: data.cursor,
        accountId: identity.viewer,
        authorization: identity.authorization,
      });
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable', status: 503 };
      throw error;
    }
  });

export const readKnowledgeHistoryComparisonVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge comparison read');
    const pair = parseKnowledgeHistoryPair(value.pair);
    if (!pair) throw new Error('Invalid Knowledge comparison pair');
    return { address: address(value.address), expected: expectedSession(value.expected), pair };
  })
  .handler(async ({ data }): Promise<KnowledgeHistoryCompareRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return identity;
    try {
      return await readKnowledgeHistoryComparison(kernelClient(), {
        ...data.address,
        ...data.pair,
        accountId: identity.viewer,
        authorization: identity.authorization,
      });
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable', status: 503 };
      throw error;
    }
  });

export const readKnowledgeBacklinksVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge backlinks read');
    const request = parseKnowledgeBacklinksRequest(value.request);
    if (!request) throw new Error('Invalid Knowledge backlinks request');
    return { address: address(value.address), request, expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<KnowledgeBacklinksRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return identity;
    try {
      return await readKnowledgeBacklinks(kernelClient(), {
        ...data.address,
        request: data.request,
        accountId: identity.viewer,
        authorization: identity.authorization,
      });
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable', status: 503 };
      throw error;
    }
  });

/** Transfer reuses the editor's prepared-session envelope and original command credential. */
export const exportKnowledgeOwnTransferRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge export');
    const source = parseKnowledgeTransferSource(value.source);
    if (!source || source.representation !== 'authoring') throw new Error('Invalid Knowledge authoring source');
    return { source, expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<KnowledgeExportResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    if (data.source.accountId !== identity.viewer) return { state: 'retired' };
    return exportKnowledgeTransfer(
      (decorate) => kernelClient(undefined, undefined, decorate),
      data.source,
      identity.authorization,
    );
  });

export const prepareKnowledgeTransferRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge transfer preparation');
    return expectedSession(value);
  })
  .handler(async ({ data }): Promise<KnowledgePrivatePreparation> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    return {
      state: 'ready',
      viewer: identity.viewer,
      csrfToken: identity.csrfToken,
      credential: await captureCredential(getRequest(), identity),
    };
  });

function portableRestoreFile(value: Record<string, unknown>) {
  const address = parseKnowledgeRestoreAddress(value.address);
  if (!address) throw new Error('Invalid Knowledge restore destination');
  return { address, bytes: boundedText(value.bytes, knowledgeRestoreMaxBytes(address.kind), 'restore file') };
}

export const previewKnowledgeRestoreRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge restore preview');
    return { ...portableRestoreFile(value), expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<KnowledgeRestorePreviewResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      return await previewKnowledgeRestore(kernelClient(), data, identity.authorization);
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
    }
  });

export const restoreKnowledgeFileRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.selection) || !isKnowledgeRestoreDigest(value.sha256))
      throw new Error('Invalid Knowledge restore command');
    const file = portableRestoreFile(value);
    if (file.address.kind !== value.selection.kind) throw new Error('Invalid Knowledge restore selection');
    const selection =
      file.address.kind === 'document'
        ? {
            kind: 'document' as const,
            expectedStructureRevisionId: boundedId(value.selection.expectedStructureRevisionId, 'structure revision'),
          }
        : { kind: 'notebook' as const };
    return { ...file, selection, sha256: value.sha256, binding: commandBinding(value) };
  })
  .handler(async ({ data }): Promise<KnowledgeRestoreResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return { state: identity.state === 'unavailable' ? 'uncertain' : identity.state };
    try {
      return await restoreKnowledgeFile(
        kernelClient(),
        { ...data, idempotencyKey: data.binding.idempotencyKey },
        identity.authorization,
      );
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'uncertain' };
    }
  });

export const downloadKnowledgeNotebookBackupRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge backup request');
    return { notebookId: boundedId(value.notebookId, 'notebook'), expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<KnowledgeNotebookBackupResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      return await downloadKnowledgeNotebookBackup(
        (decorate) => kernelClient(undefined, undefined, decorate),
        { accountId: identity.viewer, notebookId: data.notebookId },
        identity.authorization,
      );
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
    }
  });

export const copyKnowledgeTransferRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge copy command');
    const source = parseKnowledgeTransferSource(value.source);
    if (!source) throw new Error('Invalid Knowledge copy source');
    return {
      source,
      notebookId: boundedId(value.notebookId, 'destination notebook'),
      expectedStructureRevisionId: boundedId(value.expectedStructureRevisionId, 'structure revision'),
      parentPlacementId: parentPlacement(value.parentPlacementId),
      binding: commandBinding(value),
    };
  })
  .handler(async ({ data }): Promise<KnowledgeCopyResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return { state: identity.state };
    try {
      return await copyKnowledgeTransfer(
        kernelClient(),
        { ...data, idempotencyKey: data.binding.idempotencyKey },
        identity.authorization,
      );
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable' };
      // The POST may have committed before its transport failed. Only exact explicit replay can resolve it.
      return { state: 'uncertain' };
    }
  });

export const readKnowledgeCopyRequest = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.receipt)) throw new Error('Invalid Knowledge copy readback');
    const receipt = value.receipt;
    return {
      expected: expectedSession(value.expected),
      receipt: {
        notebookId: boundedId(receipt.notebookId, 'notebook'),
        documentId: boundedId(receipt.documentId, 'document'),
        revisionId: boundedId(receipt.revisionId, 'revision'),
        placementId: boundedId(receipt.placementId, 'placement'),
        structureRevisionId: boundedId(receipt.structureRevisionId, 'structure revision'),
      },
    };
  })
  .handler(async ({ data }): Promise<KnowledgeCopyReadback> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    return readKnowledgeCopy(kernelClient(), data.receipt, identity.viewer, identity.authorization);
  });

export const prepareKnowledgeOrganizationVisit = createServerFn({ method: 'POST' })
  .validator(expectedSession)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    return {
      state: 'ready' as const,
      binding: {
        viewer: identity.viewer,
        csrfToken: identity.csrfToken,
        credential: await captureCredential(getRequest(), identity),
      },
    };
  });

const notebookFetch = { cache: 'no-store', redirect: 'manual' } as const;

function notebookCommandOptions(identity: Identity, idempotencyKey: string) {
  return {
    headers: { authorization: identity.authorization, 'idempotency-key': JSON.stringify(idempotencyKey) },
    fetch: notebookFetch,
  };
}

export const readKnowledgeNotebookMetadataVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge notebook metadata read');
    return { notebookId: boundedId(value.notebookId, 'notebook'), expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<NotebookRenameReadResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      const result = await kernelClient()
        .accounts({ accountId: identity.viewer })
        .knowledge.notebooks({ notebookId: data.notebookId })
        .get({ headers: { authorization: identity.authorization }, fetch: notebookFetch });
      if (result.status === 401 || result.status === 403) return { state: 'denied' };
      if (result.status === 404) return { state: 'not-found' };
      const value = result.data;
      if (
        result.status !== 200 ||
        result.error ||
        !value ||
        value.notebookId !== data.notebookId ||
        !isKnowledgeId(value.subjectId) ||
        !isKnowledgeId(value.metadataRevisionId) ||
        typeof value.unshared !== 'boolean' ||
        typeof value.title !== 'string' ||
        !value.title.trim() ||
        value.title.length > 256
      )
        return { state: 'unavailable' };
      return {
        state: 'ready',
        metadata: {
          notebookId: value.notebookId,
          subjectId: value.subjectId,
          metadataRevisionId: value.metadataRevisionId,
          unshared: value.unshared,
          title: value.title,
        },
      };
    } catch {
      return { state: 'unavailable' };
    }
  });

export const renameKnowledgeNotebookVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.binding)) throw new Error('Invalid Knowledge notebook rename');
    const title = boundedText(value.title, 256, 'notebook title');
    if (!title.trim() || title.includes('\0')) throw new Error('Invalid Knowledge notebook title');
    return {
      notebookId: boundedId(value.notebookId, 'notebook'),
      title,
      expectedMetadataRevisionId: boundedId(value.expectedMetadataRevisionId, 'metadata revision'),
      binding: commandBinding({ ...value.binding, idempotencyKey: value.idempotencyKey }),
    };
  })
  .handler(async ({ data }): Promise<NotebookRenameResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return { state: identity.state };
    try {
      const result = await kernelClient().knowledge.notebooks({ id: data.notebookId }).$rename.post(
        {
          title: data.title,
          expectedMetadataRevisionId: data.expectedMetadataRevisionId,
        },
        notebookCommandOptions(identity, data.binding.idempotencyKey),
      );
      if (!result.response || result.status >= 500 || result.status === 409) return { state: 'uncertain' };
      if (result.status === 401 || result.status === 403) return { state: 'denied' };
      if (result.status === 404) return { state: 'not-found' };
      if (result.status === 412) return { state: 'conflict' };
      if (result.status !== 200) return { state: 'rejected' };
      const value = result.data;
      if (result.error || !value || value.notebookId !== data.notebookId || !isKnowledgeId(value.metadataRevisionId))
        return { state: 'uncertain' };
      return {
        state: 'acknowledged',
        receipt: { notebookId: value.notebookId, metadataRevisionId: value.metadataRevisionId },
      };
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'unavailable' } : { state: 'uncertain' };
    }
  });

export const readKnowledgeNotebookTrashVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.request)) throw new Error('Invalid Knowledge notebook trash read');
    const q = boundedText(value.request.q, KNOWLEDGE_NOTEBOOK_TRASH_QUERY_MAX, 'trash title query', 0).trim();
    if (q.includes('\0')) throw new Error('Invalid Knowledge notebook trash query');
    return {
      notebookId: boundedId(value.notebookId, 'notebook'),
      expected: expectedSession(value.expected),
      q,
      cursor: navigationCursor(value.request.cursor),
    };
  })
  .handler(async ({ data }): Promise<KnowledgeNotebookTrashRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return admitKnowledgeNotebookTrash(identity.state === 'unavailable' ? 503 : 401, null);
    try {
      const result = await kernelClient()
        .accounts({ accountId: identity.viewer })
        .knowledge.notebooks({ notebookId: data.notebookId })
        .trash.get({
          query: {
            limit: KNOWLEDGE_NOTEBOOK_TRASH_LIMIT,
            ...(data.q ? { q: data.q } : {}),
            ...(data.cursor === null ? {} : { cursor: data.cursor }),
          },
          headers: { authorization: identity.authorization },
          fetch: notebookFetch,
        });
      return admitKnowledgeNotebookTrash(result.status, result.error ? null : result.data, data.cursor);
    } catch {
      return { state: 'unavailable', status: 503 };
    }
  });

export const readKnowledgeOrganizationVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge organization read');
    const request = parseOrganizationRequest(value.request);
    if (!request) throw new Error('Invalid Knowledge organization address');
    return { request, expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<OrganizationReadResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      return await readOrganization(kernelClient(), {
        request: data.request,
        accountId: identity.viewer,
        authorization: identity.authorization,
      });
    } catch (error) {
      if (isPlatformClosedError(error)) return { state: 'unavailable' };
      throw error;
    }
  });

export const moveKnowledgeOrganizationPlacement = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.binding)) throw new Error('Invalid Knowledge move');
    return {
      notebookId: boundedId(value.notebookId, 'notebook'),
      placementId: boundedId(value.placementId, 'placement'),
      expectedStructureRevisionId: boundedId(value.expectedStructureRevisionId, 'structure revision'),
      destinationParentPlacementId: parentPlacement(value.destinationParentPlacementId),
      beforePlacementId: parentPlacement(value.beforePlacementId),
      binding: commandBinding({ ...value.binding, idempotencyKey: value.idempotencyKey }),
    };
  })
  .handler(async ({ data }): Promise<OrganizationMoveResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return { state: identity.state };
    try {
      return await moveOrganizationPlacement(kernelClient(), {
        ...data,
        idempotencyKey: data.binding.idempotencyKey,
        authorization: identity.authorization,
      });
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'unavailable' } : { state: 'uncertain' };
    }
  });

/** Selected inspection reuses the editor's session/CSRF fence, never a browser-supplied account. */
export const inspectKnowledgePrivateReferenceRequest = createServerFn({ method: 'POST', strict: { output: false } })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid Knowledge reference inspection');
    const target = parseReferenceTarget(value.target);
    if (!target) throw new Error('Invalid Knowledge reference target');
    if (value.notebookId !== null && !isKnowledgeId(value.notebookId))
      throw new Error('Invalid Knowledge target notebook');
    return {
      target,
      notebookId: value.notebookId as string | null,
      locale: boundedText(value.locale, 64, 'locale'),
      expected: expectedSession(value.expected),
    };
  })
  .handler(async ({ data }): Promise<ReferenceInspection> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    return inspectKnowledgeReference(kernelClient(data.locale), data, {
      accountId: identity.viewer,
      authorization: identity.authorization,
    });
  });

function collaborationVisit(value: unknown) {
  if (!record(value)) throw new Error('Invalid Knowledge collaboration visit');
  return { notebookId: boundedId(value.notebookId, 'notebook'), expected: expectedSession(value.expected) };
}

export const readKnowledgeCollaborationVisit = createServerFn({ method: 'POST' })
  .validator(collaborationVisit)
  .handler(async ({ data }): Promise<KnowledgeCollaborationRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      const result = await kernelClient()
        .knowledge.notebooks({ id: data.notebookId })
        .collaboration.get({ headers: { authorization: identity.authorization }, fetch: notebookFetch });
      return result.status === 200 && !result.error
        ? admitKnowledgeCollaboration(result.data, data.notebookId)
        : collaborationReadFailure(result.status);
    } catch {
      return { state: 'unavailable' };
    }
  });

export const readKnowledgeCollaboratorsVisit = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const visit = collaborationVisit(value);
    if (!record(value)) throw new Error('Invalid Knowledge collaborators visit');
    return { ...visit, cursor: navigationCursor(value.cursor) };
  })
  .handler(async ({ data }): Promise<KnowledgeCollaboratorsRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      const client = kernelClient(undefined, identity.authorization);
      const result = await client
        .accounts({ accountId: identity.viewer })
        .knowledge.notebooks({ notebookId: data.notebookId })
        .collaborators.get({
          query: { limit: KNOWLEDGE_COLLABORATOR_PAGE_SIZE, ...(data.cursor === null ? {} : { cursor: data.cursor }) },
          fetch: notebookFetch,
        });
      if (result.error || result.status !== 200) return collaborationReadFailure(result.status);
      const page = admitKnowledgeCollaborators(result.data);
      if (!page) return { state: 'unavailable' };
      const authors = await readPageAuthors(
        client,
        page.collaborators.map((row) => row.accountId),
        getRequest().signal,
      );
      return {
        state: 'ready',
        credential: await captureCredential(getRequest(), identity),
        page: {
          ...page,
          collaborators: page.collaborators.map((row) => {
            const account = admitKnowledgeCollaborationIdentity(authors?.[row.accountId]);
            return account?.accountId === row.accountId ? { ...row, identity: account } : row;
          }),
        },
      };
    } catch {
      return { state: 'unavailable' };
    }
  });

export const lookupKnowledgeCollaborator = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || typeof value.handle !== 'string') throw new Error('Invalid collaborator account lookup');
    const handle = normalizeKnowledgeCollaboratorHandle(value.handle);
    if (!handle) throw new Error('Invalid collaborator handle');
    return { expected: expectedSession(value.expected), handle };
  })
  .handler(async ({ data }): Promise<KnowledgeCollaboratorLookup> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state };
    try {
      const account = admitKnowledgeCollaborationIdentity(
        await lookupIdentity(kernelClient(), identity.authorization, data.handle, getRequest().signal),
      );
      return account && account.accountId !== identity.viewer
        ? { state: 'ready', identity: account }
        : { state: 'missing' };
    } catch {
      return { state: 'unavailable' };
    }
  });

export const changeKnowledgeCollaborator = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value) || !(value.role === null || isKnowledgeCollaboratorRole(value.role)))
      throw new Error('Invalid collaborator role change');
    let target: KnowledgeCollaboratorTarget;
    if ('realmId' in value) {
      if ('accountId' in value || value.role !== null) throw new Error('Invalid Realm removal');
      target = { realmId: boundedId(value.realmId, 'Realm'), role: null };
    } else {
      target = { accountId: boundedId(value.accountId, 'collaborator'), role: value.role };
    }
    return { notebookId: boundedId(value.notebookId, 'notebook'), target, binding: commandBinding(value) };
  })
  .handler(async ({ data }): Promise<KnowledgeCollaboratorChangeResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return { state: identity.state };
    const { target } = data;
    const collaborators = kernelClient()
      .accounts({ accountId: identity.viewer })
      .knowledge.notebooks({ notebookId: data.notebookId }).collaborators;
    const options = notebookCommandOptions(identity, data.binding.idempotencyKey);
    try {
      const result =
        'realmId' in target
          ? await collaborators.realms({ realmId: target.realmId }).delete(undefined, options)
          : target.role === null
            ? await collaborators({ collaboratorId: target.accountId }).delete(undefined, options)
            : await collaborators({ collaboratorId: target.accountId }).put({ role: target.role }, options);
      if (!result.response || result.status >= 500 || result.status === 409) return { state: 'uncertain' };
      if (result.status === 401 || result.status === 403 || result.status === 404)
        return collaborationReadFailure(result.status);
      if (result.status !== 200) return { state: 'rejected' };
      const receipt = result.data;
      if (result.error || !receipt || receipt.role !== target.role) return { state: 'uncertain' };
      const matches =
        'realmId' in target
          ? 'realmId' in receipt && receipt.realmId === target.realmId
          : 'accountId' in receipt && receipt.accountId === target.accountId;
      if (!matches) return { state: 'uncertain' };
      return { state: 'acknowledged' };
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'unavailable' } : { state: 'uncertain' };
    }
  });

export const readKnowledgeCollaborativeOutline = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const visit = collaborationVisit(value);
    if (!record(value)) throw new Error('Invalid collaborative outline request');
    return {
      ...visit,
      cursor: navigationCursor(value.cursor),
      parentPlacementId: parentPlacement(value.parentPlacementId),
    };
  })
  .handler(async ({ data }): Promise<KnowledgeOutlineRead | ClosedIdentity> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return identity;
    try {
      const result = await kernelClient()
        .knowledge.notebooks({ id: data.notebookId })
        .collaboration.outline.get({
          query: {
            limit: KNOWLEDGE_NAVIGATION_PAGE_LIMIT,
            ...(data.cursor === null ? {} : { cursor: data.cursor }),
            ...(data.parentPlacementId === null ? {} : { parentPlacementId: data.parentPlacementId }),
          },
          headers: { authorization: identity.authorization },
          fetch: notebookFetch,
        });
      return admitKnowledgeOutline(result.status, result.error ? null : result.data, data);
    } catch {
      return { state: 'unavailable', status: 503 };
    }
  });

export const readKnowledgeCollaborativeHead = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid collaborative Knowledge read');
    return { address: address(value.address), expected: expectedSession(value.expected) };
  })
  .handler(async ({ data }): Promise<KnowledgePrivateVisitRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) {
      return identity.state === 'unavailable' ? { state: 'unavailable', status: 503 } : { state: identity.state };
    }
    try {
      const result = await kernelClient()
        .knowledge.notebooks({ id: data.address.notebookId })
        .collaboration.documents({ documentId: data.address.documentId })
        .get({ headers: { authorization: identity.authorization }, fetch: notebookFetch });
      const head = await admitKnowledgePrivateHead(result.status, result.error ? null : result.data, {
        ...data.address,
        accountId: identity.viewer,
      });
      if (head.state !== 'ready') return head;
      return {
        ...head,
        viewer: identity.viewer,
        csrfToken: identity.csrfToken,
        credential: await captureCredential(getRequest(), identity),
      };
    } catch {
      return { state: 'unavailable', status: 503 };
    }
  });

export const reviseKnowledgeCollaborativeHead = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid collaborative Knowledge revision');
    if (value.unsharedDestination !== undefined) throw new Error('Owner destination required');
    return { ...reviseInput(value), notebookId: boundedId(value.notebookId, 'notebook') };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data);
    if ('state' in identity) return identity;
    try {
      const result = await kernelClient()
        .knowledge.notebooks({ id: data.notebookId })
        .collaboration.documents({ documentId: data.documentId })
        .patch(knowledgeRevisionBody(data), notebookCommandOptions(identity, data.idempotencyKey));
      return admitKnowledgeRevisionResult(result);
    } catch (error) {
      return isPlatformClosedError(error)
        ? { state: 'unavailable' as const, status: 503 }
        : { state: 'uncertain' as const };
    }
  });

export const readKnowledgeCollaborativeComparison = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid collaborative Knowledge comparison');
    const pair = parseKnowledgeHistoryPair(value.pair);
    if (!pair) throw new Error('Invalid Knowledge comparison pair');
    return { address: address(value.address), expected: expectedSession(value.expected), pair };
  })
  .handler(async ({ data }): Promise<KnowledgeHistoryCompareRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return identity;
    try {
      const result = await kernelClient()
        .knowledge.notebooks({ id: data.address.notebookId })
        .collaboration.documents({ documentId: data.address.documentId })
        .compare.get({ query: data.pair, headers: { authorization: identity.authorization }, fetch: notebookFetch });
      return await admitKnowledgeHistoryComparison(result.status, result.error ? null : result.data, {
        ...data.address,
        ...data.pair,
        accountId: identity.viewer,
      });
    } catch {
      return { state: 'unavailable', status: 503 };
    }
  });

export const readKnowledgeMemoVisit = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid memo read');
    return { expected: expectedSession(value.expected), request: memoQuery(value.request) };
  })
  .handler(async ({ data }): Promise<MemoResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state === 'unavailable' ? 'unavailable' : 'retired' };
    try {
      return await readMemo(kernelClient(undefined, identity.authorization), identity.viewer, data.request);
    } catch {
      return { state: 'unavailable' };
    }
  });

export const writeKnowledgeMemoVisit = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.binding)) throw new Error('Invalid memo command');
    const change = memoChange(value.change);
    if (value.receiptOnly !== undefined && (value.receiptOnly !== true || change.kind !== 'create'))
      throw new Error('Invalid receipt lookup');
    return {
      binding: commandBinding(value.binding),
      change,
      ...(value.receiptOnly === true ? { receiptOnly: true as const } : {}),
    };
  })
  .handler(async ({ data }): Promise<MemoOutcome> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return { state: identity.state === 'unavailable' ? 'unavailable' : 'retired' };
    try {
      return await writeMemo(kernelClient(undefined, identity.authorization), data);
    } catch {
      return { state: 'uncertain' };
    }
  });

export const readKnowledgeTableVisit = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => {
    if (!record(value)) throw new Error('Invalid research table read');
    return { expected: expectedSession(value.expected), query: tableQuery(value.query) };
  })
  .handler(async ({ data }): Promise<TablePage | TableRead | TableFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data.expected, await currentIdentity());
    if ('state' in identity) return { state: identity.state === 'unavailable' ? 'unavailable' : 'retired' };
    try {
      return await readAccountTable(kernelClient(undefined, identity.authorization), identity.viewer, data.query);
    } catch {
      return { state: 'unavailable' };
    }
  });

export const writeKnowledgeTableVisit = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.binding)) throw new Error('Invalid research table command');
    const binding = commandBinding(value.binding);
    return { binding, change: tableIntent(value.change, binding.idempotencyKey) };
  })
  .handler(async ({ data }): Promise<TableSaved | TableFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!data.change) return { state: 'invalid' };
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return { state: identity.state === 'unavailable' ? 'unavailable' : 'retired' };
    try {
      return await writeAccountTable(kernelClient(undefined, identity.authorization), identity.viewer, data.change);
    } catch {
      return { state: 'uncertain' };
    }
  });

export const readMemoViewsVisit = createServerFn({ method: 'POST', strict: false })
  .validator(expectedSession)
  .handler(async ({ data }): Promise<MemoViewsRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = currentFor(data, await currentIdentity());
    if ('state' in identity) return { state: identity.state === 'unavailable' ? 'unavailable' : 'retired' };
    try {
      return await readMemoViews(kernelClient(undefined, identity.authorization), identity.viewer);
    } catch {
      return { state: 'unavailable' };
    }
  });

export const replaceMemoViewsVisit = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => {
    if (!record(value) || !record(value.binding)) throw new Error('Invalid memo view command');
    return { binding: commandBinding(value.binding), set: memoViewSet(value.expectedVersionId, value.views) };
  })
  .handler(async ({ data }): Promise<MemoViewsWrite> => {
    setResponseHeader('cache-control', 'private, no-store');
    const identity = await commandIdentity(data.binding);
    if ('state' in identity) return { state: identity.state === 'unavailable' ? 'unavailable' : 'retired' };
    try {
      return await replaceMemoViews(kernelClient(undefined, identity.authorization), data.binding, data.set);
    } catch {
      return { state: 'uncertain' };
    }
  });
