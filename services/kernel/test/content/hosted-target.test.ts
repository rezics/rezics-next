import { expect, test } from 'bun:test';
import { Value } from 'typebox/value';
import { newId } from '../../src/route/route.ts';
import { InvalidHostedStructureError } from '../../src/content/hosted-chapters-model.ts';
import { HostedChapterTargetSchema } from '../../src/content/hosted-chapters-schemas.ts';
import { RevisionDisclosureTargetSchema } from '../../src/content/revision-disclosure-schemas.ts';
import {
  hostedDocumentId,
  hostedSourceKey,
  hostedTargetFromKey,
  hostedTargetKey,
  sameHostedSource,
  sameHostedTarget,
  validateHostedTarget,
} from '../../src/content/hosted-target.ts';

const route = 483;
const catalogueId = newId(route);
const documentId = newId(route);
const revisionId = newId(route);
const sha256 = '34'.repeat(32);
const manuscript = { catalogueId, documentId, revisionId, sha256 };
const post = { threadId: catalogueId, postId: documentId, revisionId, sha256 };

test('a Post and an original with the same UUIDs retain distinct identities through staging and replay', () => {
  expect(hostedTargetKey(post)).not.toBe(hostedTargetKey(manuscript));
  expect(sameHostedSource(post, manuscript)).toBe(false);
  expect(sameHostedSource(manuscript, post)).toBe(false);
  for (const target of [manuscript, post]) {
    const reloaded = hostedTargetFromKey(hostedSourceKey(target), hostedDocumentId(target), revisionId, sha256);
    expect(reloaded).toEqual(target);
    expect(sameHostedTarget(target, reloaded)).toBe(true);
    const next = { ...target, revisionId: newId(route) };
    expect(sameHostedSource(target, next)).toBe(true);
    expect(sameHostedTarget(target, next)).toBe(false);
    expect(sameHostedTarget(target, { ...target, sha256: 'ff'.repeat(32) })).toBe(false);
  }
});

test('the enclosing Book can reference another home’s Post but cannot borrow another Book’s private chapter', () => {
  validateHostedTarget(manuscript, catalogueId);
  validateHostedTarget(post, newId(793));
  const invalid = [
    { ...manuscript, catalogueId: newId(route) },
    { ...manuscript, documentId: catalogueId },
    { ...manuscript, documentId: newId(route + 1) },
    { ...post, revisionId: newId(route + 1) },
    { ...post, postId: newId(route + 1) },
    { ...post, ...manuscript },
    { ...manuscript, sha256: sha256.toUpperCase() + 'XX' },
  ];
  for (const target of invalid)
    expect(() => validateHostedTarget(target, catalogueId)).toThrow(InvalidHostedStructureError);
  for (const key of [catalogueId, 'book/', 'book//' + catalogueId, 'article/' + catalogueId])
    expect(() => hostedTargetFromKey(key, documentId, revisionId, sha256)).toThrow(InvalidHostedStructureError);
});

test('closed targets forbid hybrid addresses and only a real Post can request revision disclosure', () => {
  const consent = RevisionDisclosureTargetSchema();
  expect(Value.Check(HostedChapterTargetSchema, post)).toBe(true);
  expect(Value.Check(HostedChapterTargetSchema, manuscript)).toBe(true);
  expect(Value.Check(consent, post)).toBe(true);
  expect(Value.Check(consent, manuscript)).toBe(false);
  for (const target of [
    { ...post, ...manuscript },
    { ...manuscript, threadId: null },
    { ...post, documentId },
    { documentId, revisionId, sha256 },
    { catalogueId, postId: documentId, revisionId, sha256 },
  ]) {
    expect(Value.Check(HostedChapterTargetSchema, target)).toBe(false);
    expect(Value.Check(consent, target)).toBe(false);
  }
});
