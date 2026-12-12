import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VNDB_DUMP_HEADERS, VNDB_DUMP_REQUIRED_COLUMNS } from '../../../../scripts/datasets/fetch-dumps.ts';
import { CrossMediaDumpFiles, type CrossMediaTables } from '../../src/dev-fixtures/seed/cross-media-seed.ts';

const lastmod = '2026-10-25 00:00:00+00';

function familySubjects() {
  return [
    { id: 1, type: 2, name: 'STEINS;GATE' },
    { id: 2, type: 2, name: 'CLANNAD' },
    { id: 3, type: 2, name: 'Fate/stay night' },
  ];
}

export function familyTables(extra: Record<string, Record<string, unknown>[]>): CrossMediaTables {
  const subjects = familySubjects();
  const rows: Record<string, Record<string, unknown>[]> = {
    'bangumi/subject': subjects,
    'vndb/vn_titles': subjects.map(({ id, name }) => ({
      id: `v${id}`,
      lang: 'ja',
      official: 't',
      title: name,
      latin: null,
    })),
    'vndb/vn': subjects.map(({ id }) => ({ id: `v${id}`, olang: 'ja', alias: null })),
    'vndb/entry_meta': subjects.map(({ id }) => ({ id: `v${id}`, revision: '1', lastmod })),
    ...extra,
  };
  return {
    async *rows(provider, table) {
      yield* rows[`${provider}/${table}`] ?? [];
    },
  };
}

type CopyTables = Record<string, readonly [header: string, body: string]>;

export async function writeFamilyDump(directory: string, files: CopyTables) {
  const bangumi = join(directory, 'bangumi');
  const vndb = join(directory, 'vndb');
  const db = join(vndb, 'db');
  await mkdir(bangumi, { recursive: true });
  await mkdir(db, { recursive: true });
  const subjects = familySubjects();
  await writeFile(join(bangumi, 'subject.jsonlines'), subjects.map((row) => JSON.stringify(row)).join('\n') + '\n');
  for (const table of [
    'subject-relations',
    'subject-characters',
    'subject-persons',
    'person-characters',
    'person-relations',
    'character',
    'person',
    'episode',
  ])
    await writeFile(join(bangumi, `${table}.jsonlines`), '');

  const tables: CopyTables = {
    vn: ['id\tolang\talias', subjects.map(({ id }) => `v${id}\tja\t\\N`).join('\n')],
    vn_titles: [
      'id\tlang\tofficial\ttitle\tlatin',
      subjects.map(({ id, name }) => `v${id}\tja\tt\t${name}\t\\N`).join('\n'),
    ],
    entry_meta: ['id\trevision\tlastmod', subjects.map(({ id }) => `v${id}\t1\t${lastmod}`).join('\n')],
    chars: [
      'id\timage\tbloodt\tcup_size\tsex\tspoil_sex\tgender\tspoil_gender\tmain\tmain_spoil\ts_bust\ts_waist\ts_hip\tbirthday\theight\tweight\tage\tdescription',
      '',
    ],
    chars_vns: [VNDB_DUMP_REQUIRED_COLUMNS.chars_vns!.join('\t'), ''],
    releases_supersedes: ['id\trid', ''],
    releases_titles: ['id\tlang\tmtl\ttitle\tlatin', ''],
    releases_vn: ['id\tvid\trtype', ''],
    ...files,
  };
  for (const table of [
    'chars_alias',
    'chars_names',
    'extlinks',
    'producers_extlinks',
    'producers_relations',
    'releases_extlinks',
    'releases_media',
    'releases_platforms',
    'staff_extlinks',
    'vn_extlinks',
  ])
    tables[table] ??= [VNDB_DUMP_HEADERS[table]!.join('\t'), ''];
  for (const table of [
    'anime',
    'producers',
    'releases',
    'releases_producers',
    'staff',
    'staff_alias',
    'vn_anime',
    'vn_relations',
    'vn_seiyuu',
    'vn_staff',
  ])
    tables[table] ??= ['id', ''];
  for (const [table, [header, body]] of Object.entries(tables)) {
    await writeFile(join(db, `${table}.header`), `${header}\n`);
    await writeFile(join(db, table), body ? `${body}\n` : '');
  }
  return () => new CrossMediaDumpFiles(bangumi, vndb);
}
