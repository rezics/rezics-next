import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import reporterCases from '../../src/content/reporter-history-cases.sql';
import { REPORTER_HISTORY_PAGE_SIZE, type ReporterHistoryEntry } from '../../src/content/reporter-history.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { createReporterHistoryFixture } from './support/reporter-history-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

type Fixture = Awaited<ReturnType<typeof createReporterHistoryFixture>>;
const draft = (title: string) => ({ title, body: fromPlainText(title + ' text'), licence: 'MIT', subjectIds: [] });
const match = (target: HostedDocumentTarget) => ({ headers: { 'if-match': JSON.stringify(target.revisionId) } });

async function reportedReleases(fixture: Fixture) {
  const { call, command, author, other } = fixture;
  const opening = await command<HostedDocumentTarget>('POST', '/v1/manuscripts', draft('Opening'));
  const { catalogueId } = opening;
  const catalogue = '/v1/hostedCatalogues/' + catalogueId;
  const documents = `/v1/manuscripts/${catalogueId}/documents`;
  const visibility = `/v1/manuscripts/${catalogueId}/visibility`;
  const occurrenceId = newId(routeOf(catalogueId)!);
  const first = await command<HostedDocumentTarget>('POST', documents, draft('Private working title A'));
  const head = await call('GET', catalogue + '?kind=structure', { bearer: author.bearer });
  expect(head.response.status).toBe(200);
  const published = await command<HostedDocumentTarget>('PUT', visibility, { visibility: 'published' }, match(opening));

  async function report(target: HostedDocumentTarget, publicationId?: string) {
    const result = await call('POST', '/v1/reports', {
      bearer: other.bearer,
      key: crypto.randomUUID(),
      body: {
        target: { kind: 'manuscript', id: target.documentId },
        revisionId: target.revisionId,
        reason: 'spam',
        manuscript: { catalogueId, sha256: target.sha256, ...(publicationId && { occurrenceId, publicationId }) },
      },
    });
    expect(result.response.status, result.text).toBe(201);
    const id = result.value!.reportId as string;
    await fixture.project(id);
    const href = publicationId
      ? `${catalogue}/occurrences/${occurrenceId}/body?kind=publication&revisionId=${publicationId}`
      : `${catalogue}/opening`;
    return { id, target, href };
  }
  async function release(
    target: HostedDocumentTarget,
    expectedRevisionId: string,
    expectedPublicationId: string | null,
  ) {
    const action = expectedPublicationId ? 'updateDraftPoint' : 'appendRootChapter';
    const structure = await command<{ revisionId: string }>(
      'POST',
      `${catalogue}:${action}`,
      { expectedRevisionId, occurrenceId, target, title: 'Published placement' },
      { expectedStatus: 200 },
    );
    const publication = await command<{ revisionId: string }>(
      'POST',
      catalogue + ':publish',
      { expectedRevisionId: structure.revisionId, expectedPublicationId, occurrenceIds: [occurrenceId] },
      { expectedStatus: 200 },
    );
    return { structure, publication, report: await report(target, publication.revisionId) };
  }

  const book = await report(published);
  const beforeRelease = await call('GET', `/v1/reports/me?reportId=${book.id}`, { bearer: other.bearer });
  expect(beforeRelease.response.status).toBe(200);
  expect(beforeRelease.value!.entries[0]).toMatchObject({
    id: book.id,
    targetSummary: { state: 'available', label: null, href: book.href },
    actions: { target: { method: 'GET', href: book.href } },
  });
  const exact = await call('GET', `/v1/reports/${book.id}`, { bearer: other.bearer });
  expect(exact.response.status).toBe(200);
  expect(exact.value!.report.targetAvailability).toBe('available');
  const publicOpening = await call('GET', book.href);
  expect(publicOpening.response.status).toBe(200);
  expect(publicOpening.value).toMatchObject(published);

  const previous = await release(first, head.value!.revisionId, null);
  const path = `${documents}/${first.documentId}`;
  const second = await command<HostedDocumentTarget>('PUT', path, draft('Private working title B'), match(first));
  const latest = await release(second, previous.structure.revisionId, previous.publication.revisionId);
  const saved = await command<HostedDocumentTarget>('PUT', path, draft('Private unpublished head'), match(second));
  return { reports: [previous.report, latest.report, book] as const, saved, published, visibility };
}

test('reporter history rechecks each frozen release of the same manuscript and withholds withdrawn targets', async () => {
  const fixture = await createReporterHistoryFixture();
  const { call, command, system, other } = fixture;
  const pool = system.database.pool;
  const moderator = system.actors.moderator;
  try {
    await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, other.accountId, ['report:create']);
    await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, moderator.actor.accountId, ['moderation:takedown']);
    const { reports, saved, published, visibility } = await reportedReleases(fixture);
    const [previous, latest, book] = reports;
    const reporter = { bearer: other.bearer };
    const history = `/v1/reports/me?reportId=${previous.id}`;
    // Put the releases on a continuation page. The exact selection also appears on page one.
    for (let i = 0; i < REPORTER_HISTORY_PAGE_SIZE; i++)
      await fixture.submit({ kind: 'thread', id: fixture.mainTarget.threadId }, reporter);
    const first = await call('GET', history, reporter);
    expect(first.response.status, first.text).toBe(200);
    expect(first.value!.entries[0]).toMatchObject({ id: previous.id, targetSummary: { href: previous.href } });
    const cursor = first.value!.nextCursor as string;
    expect(cursor).toBeString();
    const page = () => call('GET', `${history}&cursor=${encodeURIComponent(cursor)}`, reporter);

    async function check(available: string[]) {
      const result = await page();
      expect(result.response.status, result.text).toBe(200);
      expect(result.value!.selectedReportId).toBe(previous.id);
      expect(result.value!.retry.cursor).toBe(cursor);
      const entries = result.value!.entries as ReporterHistoryEntry[];
      expect(entries).toHaveLength(reports.length);
      for (const { id, target, href } of reports) {
        const exact = await call('GET', `/v1/reports/${id}`, reporter);
        expect(exact.response.status, exact.text).toBe(200);
        const visible = available.includes(id);
        expect(exact.value!.report.targetAvailability).toBe(visible ? 'available' : 'unavailable');
        const entry = entries.find((row) => row.id === id)!;
        expect(entry.target).toEqual({ kind: 'manuscript', id: target.documentId });
        expect(entry.revisionId).toBe(target.revisionId);
        expect(entry.targetSummary).toEqual(
          visible ? { state: 'available', label: null, href } : { state: 'unavailable' },
        );
        expect(entry.actions.target).toEqual(visible ? { method: 'GET', href } : null);
        expect(entry).not.toHaveProperty('manuscript');
        expect(result.text).not.toContain(target.sha256);
        if (visible) {
          const current = await call('GET', href);
          expect(current.response.status, current.text).toBe(200);
          if (id === book.id) expect(current.value).toMatchObject(target);
          else expect(current.value!.document.sha256).toBe(target.sha256);
        } else expect(result.text).not.toContain(href);
      }
      for (const secret of [
        'Private working title',
        'Private unpublished head',
        saved.revisionId,
        saved.sha256,
        '/v1/manuscripts/',
      ])
        expect(result.text).not.toContain(secret);
    }

    await check([previous.id, latest.id, book.id]);

    // Pause the first query of the second native fill, after observing both releases.
    const homes = new Set(reports.map(({ id }) => partitionOf(routeOf(id)!)));
    const observer = observeSql(pool);
    const barrier = observer.hold({ statement: reporterCases.sql, occurrence: homes.size + 1 }, 'before');
    const reading = page();
    try {
      await Promise.race([
        barrier.entered,
        reading.then(() => {
          throw new Error('History ended before the second fill');
        }),
      ]);
      await command(
        'POST',
        `/v1/manuscript-documents/${previous.target.documentId}:restrictRevision`,
        { revisionId: previous.target.revisionId, mode: 'public', reason: 'Withhold only the earlier release' },
        { bearer: moderator.bearer, expectedStatus: 200 },
      );
    } finally {
      barrier.release();
      await reading.finally(() => observer.close());
    }
    const changed = await reading;
    expect(changed.response.status).toBe(503);
    expect(changed.response.headers.get('retry-after')).toBe('1');
    expect(changed.value!.code).toBe('dependency_unavailable');
    expect(changed.value).not.toHaveProperty('nextCursor');
    expect(changed.value).not.toHaveProperty('entries');
    await check([latest.id, book.id]);

    const withdrawn = await command<HostedDocumentTarget>('PUT', visibility, { visibility: 'draft' }, match(published));
    await check([]);
    expect((await call('GET', book.href)).response.status).toBe(404);

    // The same opening text under a fresh public revision cannot stand in for the reported version.
    const republished = await command<HostedDocumentTarget>(
      'PUT',
      visibility,
      { visibility: 'published' },
      match(withdrawn),
    );
    expect(republished.revisionId).not.toBe(published.revisionId);
    expect(republished.sha256).toBe(published.sha256);
    expect((await call('GET', book.href)).value).toMatchObject(republished);
    await check([latest.id]);
  } finally {
    await system.close();
  }
}, 180_000);
