import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VNDB_DUMP_HEADERS, VNDB_DUMP_REQUIRED_COLUMNS } from '../../../../scripts/datasets/fetch-dumps.ts';
import { CrossMediaDumpFiles } from '../../../importer/src/dev-fixtures/seed/cross-media-seed.ts';

type CopyTables = Record<string, readonly [header: string, body: string]>;
export const charsHeader =
  'id\timage\tbloodt\tcup_size\tsex\tspoil_sex\tgender\tspoil_gender\tmain\tmain_spoil\ts_bust\ts_waist\ts_hip\tbirthday\theight\tweight\tage\tdescription';

function emptyTable(table: string) {
  return [VNDB_DUMP_HEADERS[table]!.join('\t'), ''] as const;
}

/** The release planner reads both platform and medium tables even for releases with no such facts. */
export async function writeReleaseDump(directory: string, files: CopyTables, bangumi = join(directory, 'bangumi')) {
  const db = join(directory, 'db');
  await mkdir(db, { recursive: true });
  const tables: CopyTables = {
    releases_supersedes: ['id\trid', ''],
    releases_platforms: emptyTable('releases_platforms'),
    releases_media: emptyTable('releases_media'),
    ...files,
  };
  for (const [table, [header, body]] of Object.entries(tables)) {
    await writeFile(join(db, `${table}.header`), `${header}\n`);
    await writeFile(join(db, table), body ? `${body}\n` : '');
  }
  return new CrossMediaDumpFiles(bangumi, directory);
}

/** Replace just the changed COPY body and reopen with a fresh table-digest map. */
export async function replaceVndbRows(
  directory: string,
  table: 'extlinks' | 'releases' | 'releases_titles',
  body: string,
) {
  await writeFile(join(directory, 'db', table), body ? `${body}\n` : '');
  return new CrossMediaDumpFiles(join(directory, 'bangumi'), directory);
}

export async function writeBangumiRows(directory: string, table: string, rows: readonly object[]) {
  const body = rows.map((row) => JSON.stringify(row)).join('\n');
  await writeFile(join(directory, `${table}.jsonlines`), body ? `${body}\n` : '');
}

export async function writeFamilyDump(
  directory: string,
  files: CopyTables,
  options: { vndb?: string; bangumi?: Record<string, readonly object[]> } = {},
) {
  const bangumi = join(directory, 'bangumi');
  await mkdir(bangumi, { recursive: true });
  const rows: Record<string, readonly object[]> = {
    subject: [
      { id: 1, type: 2, name: 'STEINS;GATE' },
      { id: 2, type: 2, name: 'CLANNAD' },
      { id: 3, type: 2, name: 'Fate/stay night' },
    ],
    ...options.bangumi,
  };
  for (const table of [
    'subject',
    'subject-relations',
    'subject-characters',
    'subject-persons',
    'person-characters',
    'person-relations',
    'character',
    'person',
    'episode',
  ])
    await writeBangumiRows(bangumi, table, rows[table] ?? []);

  const tables: CopyTables = {
    vn: ['id\tolang\talias', 'v1\tja\t\\N\nv2\tja\t\\N\nv3\tja\t\\N'],
    vn_titles: [
      'id\tlang\tofficial\ttitle\tlatin',
      'v1\tja\tt\tSTEINS;GATE\t\\N\nv2\tja\tt\tCLANNAD\t\\N\nv3\tja\tt\tFate/stay night\t\\N',
    ],
    entry_meta: [
      'id\trevision\tlastmod',
      'v1\t1\t2026-10-25 00:00:00+00\nv2\t1\t2026-10-25 00:00:00+00\nv3\t1\t2026-10-25 00:00:00+00',
    ],
    chars: [charsHeader, ''],
    chars_vns: [VNDB_DUMP_REQUIRED_COLUMNS.chars_vns!.join('\t'), ''],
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
    'staff_extlinks',
    'vn_extlinks',
  ])
    tables[table] ??= emptyTable(table);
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
  return writeReleaseDump(options.vndb ?? join(directory, 'vndb'), tables, bangumi);
}
