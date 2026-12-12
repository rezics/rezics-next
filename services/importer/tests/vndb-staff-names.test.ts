import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { converter_revision, convertCrossMediaEntity } from '@rezics/conversion/cross-media-entities';
import type { BatchCommand } from '@rezics/definitions/bulk';
import {
  planCrossMediaSeed,
  seedCrossMedia,
  type CrossMediaTables,
} from '../src/dev-fixtures/seed/cross-media-seed.ts';
import { familyTables, writeFamilyDump } from './support/cross-media-dump.ts';
import { vndbReleasePortFixture } from './support/vndb-release.ts';

function families(
  aliases: Record<string, unknown>[] = [
    { id: 's4', aid: '10', name: 'Preferred Alias', latin: null },
    { id: 's4', aid: '20', name: 'Later Alias', latin: null },
  ],
  extra: Record<string, Record<string, unknown>[]> = {},
): CrossMediaTables {
  return familyTables({
    'vndb/vn_staff': [{ id: 'v1', aid: '20', role: 'scenario', note: 'Writer Alias' }],
    'vndb/staff_alias': aliases,
    'vndb/staff': [{ id: 's4', gender: null, lang: 'ja', main: '10', description: '', prod: null }],
    ...extra,
  });
}

const vndbSeed = { providers: ['vndb'] as const, mediaDeadlineMs: 0, entitiesFirst: true };

function staffNames(commands: BatchCommand[]) {
  return commands.flatMap((command) =>
    command.op === 'propose' &&
    command.source.external_id === 's4' &&
    command.statement.property.id === 'schema:name' &&
    command.statement.value.type === 'value'
      ? [command.statement.value.content]
      : [],
  );
}

test('staff planning keeps preferred aliases stable and rejects foreign ownership', async () => {
  const plan = await planCrossMediaSeed(families());
  const staff = plan.entities.vndb.find((row) => row.key === 's4')!;
  expect(staff.payload).toMatchObject({
    main: '10',
    aliases: [
      { id: 's4', aid: '10', name: 'Preferred Alias' },
      { id: 's4', aid: '20', name: 'Later Alias' },
    ],
  });
  expect(staff.payload).not.toHaveProperty('name');
  const shuffled = await planCrossMediaSeed(
    families([
      { id: 's4', aid: '20', name: 'Later Alias', latin: null },
      { id: 's4', aid: '10', name: 'Preferred Alias', latin: null },
    ]),
  );
  expect(
    convertCrossMediaEntity({
      external_id: 's4',
      record_revision: null,
      record: shuffled.entities.vndb.find((row) => row.key === 's4')!.payload,
    }).digest,
  ).toBe(convertCrossMediaEntity({ external_id: 's4', record_revision: null, record: staff.payload }).digest);
  const outsider = await planCrossMediaSeed(
    families(undefined, {
      'vndb/staff_alias': [
        { id: 's4', aid: '20', name: 'Later Alias', latin: null },
        { id: 's4', aid: '10', name: 'Preferred Alias', latin: null },
        { id: 's9', aid: '30', name: 'Preferred Alias', latin: null },
      ],
      'vndb/staff': [
        { id: 's4', gender: null, lang: 'ja', main: '10', description: '', prod: null },
        { id: 's9', gender: null, lang: 'ja', main: '30', description: '', prod: null },
      ],
    }),
  );
  expect(outsider.entities.vndb.map((row) => row.key)).toEqual(['s4']);
  expect(
    (outsider.entities.vndb[0]!.payload as { aliases: { id: string }[] }).aliases.every((alias) => alias.id === 's4'),
  ).toBe(true);
  const foreignPreferred = await planCrossMediaSeed(
    families(undefined, {
      'vndb/vn_staff': [{ id: 'v1', aid: '20', role: 'scenario', note: 'Writer Alias' }],
      'vndb/staff_alias': [
        { id: 's4', aid: '10', name: 'Preferred Alias', latin: null },
        { id: 's4', aid: '20', name: 'Later Alias', latin: null },
        { id: 's9', aid: '30', name: 'Other Person', latin: null },
      ],
      'vndb/staff': [
        { id: 's4', gender: null, lang: 'ja', main: '30', description: '', prod: null },
        { id: 's9', gender: null, lang: 'ja', main: '30', description: '', prod: null },
      ],
    }),
  );
  expect(
    foreignPreferred.gaps.some((gap) => gap.reason.includes('Preferred staff alias belongs to another owner')),
  ).toBe(true);
  expect(
    convertCrossMediaEntity({
      external_id: 's4',
      record_revision: null,
      record: foreignPreferred.entities.vndb.find((row) => row.key === 's4')!.payload,
    }).diagnostics,
  ).toEqual([{ pointer: '/main', code: 'missing_preferred_alias' }]);
}, 30_000);

test('authored COPY headers feed the dump reader and sealed reopen keeps name command keys', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vndb-staff-names-copy-'));
  const commands: BatchCommand[] = [];
  try {
    const openDump = await writeFamilyDump(directory, {
      vn_staff: ['id\taid\trole\teid\tnote', 'v1\t20\tscenario\t\\N\tWriter Alias'],
      staff: ['id\tgender\tlang\tmain\tdescription\tprod', 's4\t\\N\tja\t10\t\t\\N'],
      staff_alias: ['id\taid\tname\tlatin', 's4\t10\tPreferred Alias\t\\N\ns4\t20\tLater Alias\t\\N'],
    });
    await expect(Array.fromAsync(openDump().rows('vndb', 'staff_alias'))).resolves.toEqual([
      { id: 's4', aid: '10', name: 'Preferred Alias', latin: null },
      { id: 's4', aid: '20', name: 'Later Alias', latin: null },
    ]);
    await expect(Array.fromAsync(openDump().rows('vndb', 'staff'))).resolves.toEqual([
      { id: 's4', gender: null, lang: 'ja', main: '10', description: '', prod: null },
    ]);
    const plan = await planCrossMediaSeed(openDump());
    const reviewed = vndbReleasePortFixture();
    const currentPort = reviewed.port(commands, ['wdt:P3180', 'schema:name']);
    const path = join(directory, 'state.sqlite');
    const first = await seedCrossMedia(plan, path, currentPort, undefined, vndbSeed);
    expect(first.status === 'imported' || first.status === 'imported-with-gaps').toBe(true);
    const staff = first.readings.find((row) => row.externalId === 's4');
    expect(staff?.subject.subject).toMatchObject({ id: reviewed.ids.get('s4'), type: 'schema:Person' });
    expect(
      commands.some(
        (command) =>
          command.op === 'propose' &&
          command.source.external_id === 's4' &&
          command.source.converter_revision === converter_revision,
      ),
    ).toBe(true);
    expect(staffNames(commands)).toEqual(
      expect.arrayContaining([
        { language: 'und', text: 'Preferred Alias' },
        { language: 'und', text: 'Later Alias' },
      ]),
    );
    const reopenedCommands: BatchCommand[] = [];
    const reopened = await seedCrossMedia(
      plan,
      path,
      reviewed.port(reopenedCommands, ['wdt:P3180', 'schema:name']),
      undefined,
      vndbSeed,
    );
    expect(reopened.readings.find((row) => row.externalId === 's4')).toEqual(staff);
    expect(reopened.runs.vndb?.counts.unchanged).toBeGreaterThan(0);
    for (const command of reopenedCommands) {
      if (
        command.op === 'propose' &&
        command.source.external_id === 's4' &&
        command.statement.property.id === 'schema:name'
      )
        expect(commands).toContainEqual(command);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
