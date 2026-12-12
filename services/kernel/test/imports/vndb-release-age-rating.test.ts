import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readVndbReleaseBindings } from '../../../importer/src/dev-fixtures/showcase/vndb/vndb-release-fidelity.ts';
import { CrossMediaDumpFiles, crossMediaAliases } from '../../../importer/src/dev-fixtures/seed/cross-media-seed.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { openCrossMediaRuntime, openTrustedEditor } from './cross-media-fixture.ts';
import { replaceVndbRows, writeReleaseDump } from './cross-media-dump.ts';
import { importVndbReleaseFidelity } from '../../../importer/src/dev-fixtures/seed/selected-import.ts';

const context = GLOBAL_CONTEXT;
type Candidate = {
  id: string;
  head: number | null;
  statement: {
    value: { content: unknown };
    rank?: 'normal' | 'preferred';
    references?: { parts: { property: { id: string }; value: { content: unknown } }[] }[];
  };
  source?: unknown;
};

function releaseRows(age: string) {
  return `r1\t\\N\t${age}`;
}

function authoredCopy(directory: string) {
  return writeReleaseDump(directory, {
    vn: ['id\tolang\tdevstatus\talias', 'v1\tja\t\\N\t\\N\nv2\tja\t\\N\t\\N'],
    vn_titles: [
      'id\tlang\tofficial\ttitle\tlatin',
      'v1\tja\tt\tAuthored work one\t\\N\nv2\tja\tt\tAuthored work two\t\\N',
    ],
    entry_meta: ['id\trevision\tlastmod', 'v1\t1\t2026-10-25 00:00:00+00\nv2\t1\t2026-10-25 00:00:00+00'],
    releases: ['id\treleased\tminage', releaseRows('15')],
    releases_titles: ['id\tlang\tmtl\ttitle\tlatin', 'r1\tja\tt\tAuthored release\t\\N'],
    releases_vn: ['id\tvid\trtype', 'r1\tv1\tcomplete\nr1\tv2\tpartial'],
  });
}

test('release age candidate is independently adopted, current, cited, fenced and idempotent after reopen', async () => {
  const runtime = await openCrossMediaRuntime();
  const directory = await mkdtemp(join(tmpdir(), 'vndb-release-age-native-'));
  try {
    const editor = await openTrustedEditor(runtime);
    const path = join(directory, 'state.sqlite');
    const bindings = await readVndbReleaseBindings(runtime.importTransport, []);
    const first = await importVndbReleaseFidelity({
      tables: await authoredCopy(directory),
      path,
      port: runtime.importTransport,
      bindings,
      destination: { origin: 'https://kernel.import.test' },
    });
    const idOf = (row: (typeof first.readings)[number]) =>
      (row.subject as { subject?: { id: string } }).subject?.id ?? (row.subject as { id?: string }).id;
    const releaseId = idOf(first.readings.find((row) => row.externalId === 'r1')!);
    const workIds = ['v1', 'v2'].map((id) => idOf(first.readings.find((row) => row.externalId === id)!));
    expect(releaseId && workIds.every(Boolean)).toBeTruthy();
    async function page(id: string, property: string) {
      const query = new URLSearchParams({ property, context, limit: '100' });
      const result = await editor.http(`/v1/subjects/${id}/candidates?${query}`);
      expect(result.status).toBe(200);
      return result;
    }
    const agePage = await page(releaseId!, 'wdt:P2899');
    const candidate = (agePage.body as { candidates: Candidate[] }).candidates.find((item) => item.source)!;
    expect(candidate.statement.value.content).toEqual({ amount: '+15', unit: 'http://www.wikidata.org/entity/Q577' });
    expect(
      candidate.statement.references?.some((reference) =>
        reference.parts.some(
          (part) => part.property.id === 'schema:url' && part.value.content === 'https://vndb.org/r1',
        ),
      ),
    ).toBe(true);
    const links = await page(releaseId!, 'schema:exampleOfWork');
    expect((links.body as { candidates: Candidate[] }).candidates.map((item) => item.statement.value.content)).toEqual(
      expect.arrayContaining(workIds),
    );
    expect(((await page(workIds[0]!, 'wdt:P2899')).body as { candidates: Candidate[] }).candidates).toEqual([]);

    const accepted = await editor.http(`/v1/subjects/${releaseId}/candidates/${candidate.id}:accept`, {
      context,
      expected_head: candidate.head,
    });
    expect(accepted.status).toBe(200);
    const listing = agePage.body as { adoption: { head: number } | null };
    expect(
      (
        await editor.http(`/v1/subjects/${releaseId}:adopt`, {
          context,
          property: 'wdt:P2899',
          mode: 'replace',
          expected_head: listing.adoption?.head ?? null,
          selection: [{ candidate: candidate.id, rank: candidate.statement.rank ?? 'normal' }],
        })
      ).status,
    ).toBe(200);
    const read = async () => {
      const response = await editor.http(`/v1/subjects/${releaseId}?context=${context}`);
      expect(response.status).toBe(200);
      return response.body as { subject: { statements: Record<string, { value: { content: unknown } }[]> } };
    };
    expect((await read()).subject.statements['wdt:P2899']?.[0]?.value.content).toEqual(
      candidate.statement.value.content,
    );

    const again = await importVndbReleaseFidelity({
      tables: new CrossMediaDumpFiles(join(directory, 'bangumi'), directory),
      path,
      port: runtime.importTransport,
      bindings,
      destination: { origin: 'https://kernel.import.test' },
    });
    expect(idOf(again.readings.find((row) => row.externalId === 'r1')!)).toBe(releaseId);
    const fence = await editor.http('/v1/sourceFences:takedown', {
      source: crossMediaAliases.vndb,
      externalId: 'r1',
      fieldGroup: 'facts',
      reason: 'Rights complaint',
    });
    expect(fence.status).toBe(200);
    await importVndbReleaseFidelity({
      tables: await replaceVndbRows(directory, 'releases', releaseRows('18')),
      path,
      port: runtime.importTransport,
      bindings,
      destination: { origin: 'https://kernel.import.test' },
    });
    const finalCandidates = (await page(releaseId!, 'wdt:P2899')).body as { candidates: Candidate[] };
    expect(
      finalCandidates.candidates.some((item) => JSON.stringify(item.statement.value.content).includes('+18')),
    ).toBe(false);
    expect((await read()).subject.statements['wdt:P2899']?.[0]?.value.content).toEqual(
      candidate.statement.value.content,
    );
  } finally {
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);
