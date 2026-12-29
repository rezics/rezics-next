import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { ACCESS_EVIDENCE_TTL_MS } from '../../src/access/evidence-deadline.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import type { HostedDocumentTarget, HostedResolutionView } from '../../src/content/hosted-chapters-model.ts';
import {
  prepareHostedBookTargetMetadata,
  readHostedBookTarget,
} from '../../src/content/hosted-book-revision-disclosure.ts';
import { prepareHostedTarget } from '../../src/content/hosted-chapters-disclosure.ts';
import {
  prepareManuscriptOpening,
  prepareManuscriptPublicationSource,
} from '../../src/content/manuscript-disclosure.ts';
import { ContentNotFoundError } from '../../src/content/reads.ts';
import { createNativeContentSystemWithWriteRateOverrides, type NativeContentSystem } from './support/native-system.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let system: NativeContentSystem;
beforeAll(async () => {
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL! },
    JSON.stringify({ 'new-account': { write: { maximum: 1000, seconds: 86400 } } }),
  );
});
afterAll(async () => {
  await system?.close();
});

function deps() {
  return { pool: system.database.pool, access: system.access, tokens: system.tokenKeys, clock: () => new Date() };
}
const reader = () => ({ actor: { kind: 'anonymous' as const }, deadline: Date.now() + 60_000 });

async function request<T>(
  path: string,
  viewer: 'author' | 'other' | 'anonymous',
  status: number,
  body?: unknown,
  head?: string,
  method = body === undefined ? 'GET' : head === undefined ? 'POST' : 'PUT',
) {
  const response = await system.kernel.handle(
    new Request(`https://content.test/v1/${path}`, {
      method,
      headers: {
        ...(viewer === 'anonymous' ? {} : { authorization: `Bearer ${system.actors[viewer].bearer}` }),
        ...(body === undefined
          ? {}
          : { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
        ...(head === undefined ? {} : { 'if-match': JSON.stringify(head) }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(status);
  return result as T;
}

const document = (title: string, text: string) => ({
  title,
  body: fromPlainText(text),
  licence: 'MIT',
  subjectIds: [],
});
const command = (path: string, body: unknown) => request<{ revisionId: string }>(path, 'author', 200, body);
const visibility = (opening: HostedDocumentTarget, visibility: 'draft' | 'published') =>
  request<HostedDocumentTarget>(
    `manuscripts/${opening.catalogueId}/visibility`,
    'author',
    200,
    { visibility },
    opening.revisionId,
  );
const revise = (chapter: HostedDocumentTarget) =>
  request<HostedDocumentTarget>(
    `manuscripts/${chapter.catalogueId}/documents/${chapter.documentId}`,
    'author',
    200,
    document('New working title', 'A private revision'),
    chapter.revisionId,
  );

const selectsBody = /SELECT body\b[^;]*?\bFROM content\.manuscript_revision\b/i;

async function book() {
  const opening = await request<HostedDocumentTarget>(
    'manuscripts',
    'author',
    201,
    document('A novel', 'About this novel'),
  );
  const { catalogueId } = opening;
  const path = `hostedCatalogues/${catalogueId}`;
  const source = document('Secret working title', 'A published paragraph');
  const documents = `manuscripts/${catalogueId}/documents`;
  const target = await request<HostedDocumentTarget>(documents, 'author', 201, source);
  const occurrenceId = newId(routeOf(catalogueId)!);
  const occurrence = `${path}/occurrences/${occurrenceId}`;
  const empty = await request<{ revisionId: string }>(path + '?kind=structure', 'author', 200);
  const draft = await command(path + ':appendRootChapter', {
    expectedRevisionId: empty.revisionId,
    occurrenceId,
    title: 'Chapter one',
    target,
  });
  const publish = (expectedRevisionId: string, expectedPublicationId: string | null, occurrenceIds = [occurrenceId]) =>
    command(path + ':publish', { expectedRevisionId, expectedPublicationId, occurrenceIds });
  return { opening, path, source, documents, target, occurrenceId, occurrence, draft, publish };
}

test('an original opens without a forum and an old exact release survives a private save and TOC withdrawal', async () => {
  const { opening, path, source, target, occurrenceId, occurrence, draft, publish } = await book();
  await request(path + '?kind=structure', 'other', 404);
  await request(path + '/history', 'other', 404);
  await request(path + '/history', 'author', 200);
  await request(occurrence + '?kind=structure', 'anonymous', 404);
  const privateRead = await request<HostedResolutionView>(occurrence + '?kind=structure', 'author', 200);
  expect(privateRead.document?.sha256).toBe(target.sha256);
  const visible = await visibility(opening, 'published');
  const release = await publish(draft.revisionId, null);
  await request(path + '/outline?kind=publication', 'other', 404);
  await request(path + '?revisionId=' + draft.revisionId, 'anonymous', 404);
  // A long review can refresh the author's permission but cannot switch to a newer opening.
  const owner = { actor: system.actors.author.actor, deadline: Date.now() + 60_000 };
  const reviewing = await prepareManuscriptOpening(deps(), opening.catalogueId, owner, true);
  await Bun.sleep(ACCESS_EVIDENCE_TTL_MS + 50);
  expect((await reviewing.current()).value.revisionId).toBe(visible.revisionId);
  const retained = await prepareManuscriptOpening(deps(), opening.catalogueId, reader());
  const pending = await revise(visible);
  await expect(reviewing.current()).rejects.toBeInstanceOf(ContentNotFoundError);
  expect((await retained.current()).value.revisionId).toBe(visible.revisionId);
  const saved = await revise(target);
  const repin = await command(path + ':revise', {
    expectedRevisionId: draft.revisionId,
    placements: [{ occurrenceId, kind: 'chapter', parentId: null, position: 0, title: 'New title', target: saved }],
  });
  const exact = `revisionId=${release.revisionId}`;
  const guessed = await request<HostedResolutionView>(
    `${occurrence}/body?${exact}&targetDocumentId=${saved.documentId}&targetRevisionId=${saved.revisionId}&targetSha256=${saved.sha256}`,
    'anonymous',
    200,
  );
  expect(guessed.document).toBeNull();
  expect(guessed.occurrence).toEqual({
    occurrenceId,
    parentId: null,
    position: 0,
    kind: 'chapter',
    availability: 'unavailable',
  });
  await publish(repin.revisionId, release.revisionId, []);
  await request(occurrence, 'anonymous', 404);
  const observer = observeSql(system.database.pool);
  try {
    const catalogue = await request<{ title: string }>(path + '?includeTitle=1&' + exact, 'anonymous', 200);
    expect(catalogue.title).toBe('A novel');
    const page = await request<{ items: unknown[] }>(path + '/children?' + exact, 'anonymous', 200);
    const meta = await request<Omit<HostedResolutionView, 'document'>>(occurrence + '/metadata?' + exact, 'other', 200);
    expect(meta.occurrence).toMatchObject({ title: 'Chapter one', target });
    expect(page.items).toEqual([meta.occurrence]);
    expect(JSON.stringify(meta)).not.toContain(source.title);
    const bodies = () => observer.records.filter(({ statement }) => selectsBody.test(statement));
    expect(bodies()).toHaveLength(0);
    const opened = await request<HostedResolutionView>(occurrence + '?' + exact, 'anonymous', 200);
    expect(opened.document).toEqual({
      encoding: 'base64',
      canonicalBytes: Buffer.from(serializeDocument(source.body)).toString('base64'),
      sha256: target.sha256,
      authorId: system.actors.author.actor.accountId,
      byline: { label: '@author' },
      licence: 'MIT',
      subjectIds: source.subjectIds,
    });
    expect(bodies()).toHaveLength(1);
    expect(observer.records.some(({ statement }) => /\bcontent\.(post|thread|board)\b/i.test(statement))).toBe(false);
  } finally {
    await observer.close();
  }
  await visibility(pending, 'draft');
  await expect(retained.current()).rejects.toBeInstanceOf(ContentNotFoundError);
  await request(occurrence + '?' + exact, 'anonymous', 404);
});

test('a public observation never grants a guessed chapter, draft, occurrence or alternative', async () => {
  const { opening, target, occurrenceId, occurrence, documents, draft, publish } = await book();
  const alternative = await request<HostedDocumentTarget>(
    documents,
    'author',
    201,
    document('Secret translation', 'Un chapitre'),
  );
  const unplaced = await request<HostedDocumentTarget>(
    documents,
    'author',
    201,
    document('No release', 'Private notes'),
  );
  const bound = await command(occurrence + ':bindLanguage', {
    expectedRevisionId: draft.revisionId,
    language: 'fr',
    title: 'Chapitre un',
    target: alternative,
  });
  await visibility(opening, 'published');
  const publication = await publish(bound.revisionId, null);
  const membership = {
    catalogueId: opening.catalogueId,
    publicationId: publication.revisionId,
    occurrenceId,
    sourceRevisionId: target.revisionId,
  };
  const observation = await prepareManuscriptPublicationSource(deps(), opening.catalogueId, unplaced, reader());
  expect((await observation.current()).value).not.toHaveProperty('canonicalBytes');
  expect(await prepareHostedTarget(deps(), unplaced, reader())).toBeNull();
  const observer = observeSql(system.database.pool);
  try {
    for (const [source, address, language] of [
      [target, { ...membership, publicationId: bound.revisionId }, null],
      [target, { ...membership, occurrenceId: newId(routeOf(occurrenceId)!) }, null],
      [target, { ...membership, sourceRevisionId: unplaced.revisionId }, null],
      [target, { ...membership, catalogueId: newId(routeOf(occurrenceId)!) }, null],
      [unplaced, { ...membership, sourceRevisionId: unplaced.revisionId }, null],
      [opening, { ...membership, sourceRevisionId: opening.revisionId }, null],
      [{ ...target, sha256: '0'.repeat(64) }, membership, null],
      [target, membership, 'fr'],
      [alternative, { ...membership, sourceRevisionId: alternative.revisionId }, null],
      [alternative, { ...membership, sourceRevisionId: alternative.revisionId }, 'es'],
    ] as const) {
      expect(await readHostedBookTarget(deps(), source, address, reader(), language)).toBeNull();
      expect(await prepareHostedBookTargetMetadata(deps(), source, address, reader(), language)).toBeNull();
    }
    expect(observer.records.some(({ statement }) => selectsBody.test(statement))).toBe(false);
  } finally {
    await observer.close();
  }
  const selected = await request<HostedResolutionView>(occurrence + '/body?language=fr', 'anonymous', 200);
  expect(selected.occurrence).toMatchObject({ selectedLanguage: 'fr', title: 'Chapitre un', target: alternative });
  expect(selected.document?.sha256).toBe(alternative.sha256);
  const guarded = await prepareHostedBookTargetMetadata(
    deps(),
    alternative,
    { ...membership, sourceRevisionId: alternative.revisionId },
    reader(),
    'fr',
  );
  expect(guarded).not.toBeNull();
  await request(`${documents}/${alternative.documentId}:erase`, 'author', 200, {}, alternative.revisionId, 'POST');
  expect(await guarded!.final()).toBeNull();
  const exact = await request<HostedResolutionView>(
    `${occurrence}/body?revisionId=${publication.revisionId}&language=fr&targetDocumentId=${alternative.documentId}&targetRevisionId=${alternative.revisionId}&targetSha256=${alternative.sha256}`,
    'anonymous',
    200,
  );
  expect(exact.occurrence).toEqual({
    occurrenceId,
    kind: 'chapter',
    parentId: null,
    position: 0,
    availability: 'unavailable',
  });
  expect(exact.document).toBeNull();
  const fallback = await request<HostedResolutionView>(occurrence + '/body?language=fr', 'anonymous', 200);
  expect(fallback.document?.sha256).toBe(target.sha256);
});

test('a source change after the bytes were selected withholds the whole slot until a fresh exact read', async () => {
  const { opening, target, occurrence, occurrenceId, draft, publish } = await book();
  await visibility(opening, 'published');
  await publish(draft.revisionId, null);
  const observer = observeSql(system.database.pool);
  try {
    await request(occurrence, 'anonymous', 200);
    const query = observer.records.find(({ statement }) => selectsBody.test(statement));
    expect(query).toBeDefined();
    const barrier = observer.hold({ statement: query!.statement }, 'after');
    const pending = request<HostedResolutionView>(occurrence, 'anonymous', 200);
    try {
      await Promise.race([
        barrier.entered,
        pending.then(() => {
          throw new Error('The read completed without selecting the body');
        }),
      ]);
      await revise(target);
    } finally {
      barrier.release();
    }
    const changed = await pending;
    expect(changed.occurrence).toEqual({
      occurrenceId,
      kind: 'chapter',
      position: 0,
      parentId: null,
      availability: 'unavailable',
    });
    expect(changed.document).toBeNull();
    expect((await request<HostedResolutionView>(occurrence, 'anonymous', 200)).document?.sha256).toBe(target.sha256);
  } finally {
    await observer.close();
  }
});
