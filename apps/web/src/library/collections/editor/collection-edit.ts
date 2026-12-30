import { collectionCapabilities } from '../collection-capabilities';
import { collectionIntroductionPatch } from '../collection-introduction';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../../kernel/client';
import { readCollectionTypeOptions } from '../collection-presentation';
import { readRelease } from '../../../subject/definitions';
import type { SessionEnv } from '../../../session/client';
import {
  addCollectionMemberRecord,
  createCollectionRecord,
  deleteCollectionRecord,
  followCollectionRecord,
  isRecord,
  moveCollectionMemberRecord,
  removeCollectionMemberWithUndoRecord,
  restoreCollectionMemberRecord,
  unfollowCollectionRecord,
  updateCollectionRecord,
  updateMemberNoteRecord,
  visibilityOf,
  type CollectionPresentationSelection,
  type CollectionWriteResult,
} from '../collection-records';

export type { CollectionWriteResult } from '../collection-records';

function serverEnv(): Partial<SessionEnv> {
  return env as Partial<SessionEnv>;
}

function text(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  if (typeof value !== 'string' || value.length > 20_000) throw new Error('Invalid collection input');
  return value;
}

function identifier(input: Record<string, unknown>, key: string): string {
  const value = text(input, key);
  if (value.length === 0 || value.length > 128) throw new Error('Invalid collection input');
  return value;
}

function revision(input: Record<string, unknown>): number {
  const value = input.revision;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new Error('Invalid collection input');
  return value;
}

function record(input: unknown): Record<string, unknown> {
  if (!isRecord(input)) throw new Error('Invalid collection input');
  return input;
}

function selection(value: Record<string, unknown>) {
  const selected: CollectionPresentationSelection = {};
  if (value.capabilities !== undefined) selected.capabilities = collectionCapabilities(value.capabilities);
  for (const key of ['presentationKind', 'coverMediaId'] as const) {
    const choice = value[key];
    if (choice === undefined) continue;
    if (choice !== null && (typeof choice !== 'string' || choice.length === 0 || choice.length > 128))
      throw new Error('Invalid collection input');
    selected[key] = choice;
  }
  return selected;
}

function validateCreate(input: unknown) {
  const value = record(input);
  return {
    ...selection(value),
    title: text(value, 'title'),
    description: text(value, 'description'),
    visibility: text(value, 'visibility'),
    idempotencyKey: text(value, 'idempotencyKey'),
  };
}

function validateUpdate(input: unknown) {
  const value = record(input);
  const introduction = collectionIntroductionPatch(value.introduction);
  if (value.introduction !== undefined && !introduction) throw new Error('Invalid collection introduction');
  return {
    ...(introduction ? { introduction } : {}),
    collectionId: identifier(value, 'collectionId'),
    revision: value.revision === 0 ? 0 : revision(value),
    ...selection(value),
    title: text(value, 'title'),
    description: text(value, 'description'),
    visibility: text(value, 'visibility'),
    idempotencyKey: text(value, 'idempotencyKey'),
  };
}

function validateAddMember(input: unknown) {
  const value = record(input);
  const expectedVisibility = visibilityOf(value.expectedVisibility);
  if (value.revision === undefined ? !expectedVisibility : value.expectedVisibility !== undefined)
    throw new Error('Invalid collection destination');
  const note = value.note;
  if (note !== null && note !== undefined && (typeof note !== 'string' || note.length > 20_000))
    throw new Error('Invalid collection input');
  return {
    collectionId: identifier(value, 'collectionId'),
    subjectId: identifier(value, 'subjectId'),
    note: (typeof note === 'string' ? note : null) as string | null,
    idempotencyKey: text(value, 'idempotencyKey'),
    ...(expectedVisibility ? { expectedVisibility } : { revision: revision(value) }),
  };
}

function validateDelete(input: unknown) {
  const value = record(input);
  return {
    collectionId: identifier(value, 'collectionId'),
    revision: revision(value),
    idempotencyKey: text(value, 'idempotencyKey'),
  };
}

function validateMove(input: unknown) {
  const value = record(input);
  if (
    Object.keys(value).some((key) => !['collectionId', 'memberId', 'revision', 'after', 'idempotencyKey'].includes(key))
  )
    throw new Error('Invalid collection input');
  const after = value.after;
  if (
    after !== undefined &&
    after !== null &&
    (typeof after !== 'string' || after.length === 0 || after.length > 128)
  ) {
    throw new Error('Invalid collection input');
  }
  return {
    collectionId: identifier(value, 'collectionId'),
    memberId: identifier(value, 'memberId'),
    revision: revision(value),
    ...(after === undefined ? {} : { after: after as string | null }),
    idempotencyKey: text(value, 'idempotencyKey'),
  };
}

function validateNote(input: unknown) {
  const value = record(input);
  const note = value.note;
  if (note !== null && (typeof note !== 'string' || note.length > 20_000)) throw new Error('Invalid collection input');
  return {
    collectionId: identifier(value, 'collectionId'),
    memberId: identifier(value, 'memberId'),
    revision: revision(value),
    note: note as string | null,
    idempotencyKey: text(value, 'idempotencyKey'),
  };
}

function validateMember(input: unknown) {
  const value = record(input);
  return {
    collectionId: identifier(value, 'collectionId'),
    memberId: identifier(value, 'memberId'),
    revision: revision(value),
    idempotencyKey: text(value, 'idempotencyKey'),
  };
}

function validateFollow(input: unknown) {
  const value = record(input);
  if (typeof value.follow !== 'boolean') throw new Error('Invalid collection input');
  return {
    collectionId: identifier(value, 'collectionId'),
    follow: value.follow,
    idempotencyKey: text(value, 'idempotencyKey'),
  };
}

export const readNewCollection = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', 'private, no-store');
  const types = await readRelease().then(readCollectionTypeOptions, () => null);
  return { idempotencyKey: crypto.randomUUID(), types };
});

export const createCollection = createServerFn({ method: 'POST' })
  .validator(validateCreate)
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return createCollectionRecord(kernelClient(), getRequest(), serverEnv(), data);
  });

export const updateCollection = createServerFn({ method: 'POST' })
  .validator(validateUpdate)
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return updateCollectionRecord(kernelClient(), getRequest(), serverEnv(), data, true);
  });

export const addCollectionMember = createServerFn({ method: 'POST' })
  .validator(validateAddMember)
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return addCollectionMemberRecord(kernelClient(), getRequest(), serverEnv(), data);
  });

export const deleteCollection = createServerFn({ method: 'POST' })
  .validator(validateDelete)
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return deleteCollectionRecord(kernelClient(), getRequest(), serverEnv(), data);
  });

export const moveCollectionMember = createServerFn({ method: 'POST' })
  .validator(validateMove)
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return moveCollectionMemberRecord(kernelClient(), getRequest(), serverEnv(), data);
  });

export const updateMemberNote = createServerFn({ method: 'POST' })
  .validator(validateNote)
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return updateMemberNoteRecord(kernelClient(), getRequest(), serverEnv(), data);
  });

export const removeCollectionMember = createServerFn({ method: 'POST' })
  .validator(validateMember)
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return removeCollectionMemberWithUndoRecord(kernelClient(), getRequest(), serverEnv(), data);
  });

export const setCollectionFollow = createServerFn({ method: 'POST' })
  .validator(validateFollow)
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { follow, ...input } = data;
    return follow
      ? followCollectionRecord(kernelClient(), getRequest(), serverEnv(), input)
      : unfollowCollectionRecord(kernelClient(), getRequest(), serverEnv(), input);
  });

export const restoreCollectionMember = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const value = record(input);
    return { ...validateMember(value), deletionId: identifier(value, 'deletionId') };
  })
  .handler(async ({ data }): Promise<CollectionWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return restoreCollectionMemberRecord(kernelClient(), getRequest(), serverEnv(), data);
  });
