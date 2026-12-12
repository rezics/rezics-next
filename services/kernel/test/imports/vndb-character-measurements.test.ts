import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CrossMediaDumpFiles,
  crossMediaAliases,
  planCrossMediaSeed,
  seedCrossMedia,
} from '../../../importer/src/dev-fixtures/seed/cross-media-seed.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { openCrossMediaRuntime, openTrustedEditor } from './cross-media-fixture.ts';
import { charsHeader, writeFamilyDump } from './cross-media-dump.ts';

const globalContext = GLOBAL_CONTEXT;
const centimeter = 'http://www.wikidata.org/entity/Q174728';
const kilogram = 'http://www.wikidata.org/entity/Q11570';

function charsLine(id: string, height: string, weight: string) {
  return `${id}\t\\N\t\\N\t\\N\t\\N\t\\N\t\\N\t\\N\t\\N\t0\t\\N\t\\N\t\\N\t\\N\t${height}\t${weight}\t\\N\t\\N`;
}

function authoredDump(directory: string, heroine = { height: '157', weight: '48' }) {
  return writeFamilyDump(directory, {
    chars: [
      charsHeader,
      `${charsLine('c1', heroine.height, heroine.weight)}\n${charsLine('c2', '161', '52')}\n${charsLine('c3', '0', '\\N')}`,
    ],
    chars_vns: ['id\tvid\trid\trole\tspoil', 'c1\tv1\t\\N\tmain\t0\nc2\tv1\t\\N\tside\t0\nc3\tv1\t\\N\tside\t0'],
  });
}

type Candidate = {
  id: string;
  head: number | null;
  retracted: number | null;
  source?: unknown;
  statement: { value: { content: unknown }; rank?: 'normal' | 'preferred'; references?: unknown[] };
};

test('production operator imports authored VNDB character measurements through ordinary accept and current reads', async () => {
  const runtime = await openCrossMediaRuntime();
  const directory = await mkdtemp(join(tmpdir(), 'vndb-character-measurements-native-'));
  try {
    const editor = await openTrustedEditor(runtime);
    const path = join(directory, 'state.sqlite');
    const first = await seedCrossMedia(
      await planCrossMediaSeed(await authoredDump(directory)),
      path,
      runtime.importTransport,
      {
        origin: 'https://kernel.import.test',
      },
    );
    expect(first.status === 'imported' || first.status === 'imported-with-gaps').toBe(true);
    const subjectId = (row: (typeof first.readings)[number] | undefined) =>
      (row?.subject as { subject?: { id: string } }).subject?.id ?? (row?.subject as { id?: string }).id;
    const heroineId = subjectId(first.readings.find((row) => row.externalId === 'c1'));
    const sideId = subjectId(first.readings.find((row) => row.externalId === 'c2'));
    const unknownId = subjectId(first.readings.find((row) => row.externalId === 'c3'));
    expect(heroineId && sideId && unknownId).toBeTruthy();
    expect(new Set([heroineId, sideId, unknownId]).size).toBe(3);
    async function acceptAdopt(subject: string, property: string) {
      const page = await editor.http(
        `/v1/subjects/${subject}/candidates?${new URLSearchParams({ property, context: globalContext, limit: '100' })}`,
      );
      expect(page.status).toBe(200);
      const listing = page.body as { candidates: Candidate[]; adoption: { head: number } | null };
      const candidate = listing.candidates.find((item) => item.source) ?? listing.candidates[0]!;
      const accepted = await editor.http(`/v1/subjects/${subject}/candidates/${candidate.id}:accept`, {
        context: globalContext,
        expected_head: candidate.head,
      });
      expect(accepted.status).toBe(200);
      const adopted = await editor.http(`/v1/subjects/${subject}:adopt`, {
        context: globalContext,
        property,
        mode: 'replace',
        expected_head: listing.adoption?.head ?? null,
        selection: [{ candidate: candidate.id, rank: candidate.statement.rank ?? 'normal' }],
      });
      expect(adopted.status).toBe(200);
    }
    await acceptAdopt(heroineId!, 'schema:height');
    await acceptAdopt(heroineId!, 'schema:weight');
    await acceptAdopt(sideId!, 'schema:height');
    await acceptAdopt(sideId!, 'schema:weight');
    const read = async (id: string) => {
      const response = await editor.http(`/v1/subjects/${id}?context=${globalContext}`);
      expect(response.status).toBe(200);
      return response.body as {
        subject: {
          type: string;
          statements: Record<string, { value: { content: unknown }; references?: unknown[] }[]>;
        };
      };
    };
    const heroine = await read(heroineId!);
    expect(heroine.subject.type).toBe('wd:Q95074');
    expect(heroine.subject.statements['schema:height']?.[0]?.value.content).toEqual({
      amount: '+157',
      unit: centimeter,
    });
    expect(heroine.subject.statements['schema:weight']?.[0]?.value.content).toEqual({
      amount: '+48',
      unit: kilogram,
    });
    expect(JSON.stringify(heroine.subject.statements['schema:height']?.[0]?.references)).toContain(
      'https://vndb.org/c1',
    );
    const side = await read(sideId!);
    expect(side.subject.statements['schema:height']?.[0]?.value.content).toEqual({
      amount: '+161',
      unit: centimeter,
    });
    const unknown = await read(unknownId!);
    expect(unknown.subject.statements['schema:height'] ?? []).toEqual([]);
    expect(unknown.subject.statements['schema:weight'] ?? []).toEqual([]);
    const again = await seedCrossMedia(
      await planCrossMediaSeed(new CrossMediaDumpFiles(join(directory, 'bangumi'), join(directory, 'vndb'))),
      path,
      runtime.importTransport,
      {
        origin: 'https://kernel.import.test',
      },
    );
    expect(
      again.readings.find((row) => row.externalId === 'c1') &&
        subjectId(again.readings.find((row) => row.externalId === 'c1')),
    ).toBe(heroineId);
    expect(again.runs.vndb?.counts.unchanged).toBeGreaterThan(0);
    const refreshed = join(directory, 'refresh');
    await seedCrossMedia(
      await planCrossMediaSeed(await authoredDump(refreshed, { height: '158', weight: '48' })),
      path,
      runtime.importTransport,
      { origin: 'https://kernel.import.test' },
    );
    const heights = await editor.http(
      `/v1/subjects/${heroineId}/candidates?${new URLSearchParams({ property: 'schema:height', context: globalContext, limit: '100' })}`,
    );
    const amounts = (heights.body as { candidates: Candidate[] }).candidates.map(
      (item) => (item.statement.value.content as { amount?: string }).amount,
    );
    expect(amounts).toEqual(expect.arrayContaining(['+157', '+158']));
    const fence = await editor.http('/v1/sourceFences:takedown', {
      source: crossMediaAliases.vndb,
      externalId: 'c1',
      fieldGroup: 'facts',
      reason: 'Rights complaint',
    });
    expect(fence.status).toBe(200);
    const blocked = join(directory, 'fenced');
    await seedCrossMedia(
      await planCrossMediaSeed(await authoredDump(blocked, { height: '159', weight: '49' })),
      path,
      runtime.importTransport,
      { origin: 'https://kernel.import.test' },
    );
    const fenced = await editor.http(
      `/v1/subjects/${heroineId}/candidates?${new URLSearchParams({ property: 'schema:height', context: globalContext, limit: '100' })}`,
    );
    expect(
      (fenced.body as { candidates: Candidate[] }).candidates.some(
        (item) => (item.statement.value.content as { amount?: string }).amount === '+159',
      ),
    ).toBe(false);
  } finally {
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);
