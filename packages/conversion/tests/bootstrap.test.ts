import { expect, test } from 'bun:test';
import { checkBatchWrite } from '@rezics/definitions/bulk';
import bangumi from '../../../specs/fixtures/imports/bangumi/subject.json';
import vndb from '../../../specs/fixtures/imports/vndb/record.json';
import wikidata from '../../../specs/fixtures/imports/wikidata/entity.json';
import { convertBangumi, converter_revision as bangumiRevision } from '../src/bangumi.ts';
import { convertVndb, converter_revision as vndbRevision } from '../src/vndb.ts';
import { convertWikidata, converter_revision as wikidataRevision } from '../src/wikidata.ts';

const subjectId = '00000000-0000-4000-8000-000000000001';
for (const [source, convert, revision, input] of [
  [
    'bangumi',
    convertBangumi,
    bangumiRevision,
    { external_id: String(bangumi.id), record_revision: '7', record: bangumi },
  ],
  [
    'vndb',
    convertVndb,
    vndbRevision,
    { external_id: vndb.vn.id, record_revision: String(vndb.entry_meta.revision), record: vndb },
  ],
  [
    'wikidata',
    convertWikidata,
    wikidataRevision,
    { external_id: wikidata.id, record_revision: String(wikidata.lastrevid), record: wikidata },
  ],
] as const) {
  test(`${source} creates metadata only and proposes statements after binding`, () => {
    const bootstrap = convert(input);
    expect(bootstrap.converter_revision).toBe(revision);
    expect(bootstrap.proposals).toHaveLength(1);
    const claim = bootstrap.proposals[0]!;
    if (claim.op !== 'create') throw new Error('Expected claim');
    expect(Object.keys(claim.subject).every((k) => ['type', 'labels', 'descriptions', 'aliases'].includes(k))).toBe(
      true,
    );
    expect(checkBatchWrite({ commands: bootstrap.proposals })).toEqual([]);
    expect(claim.source.converter_revision).toBe(revision);

    const resolved = convert(input, { subjectId });
    expect(resolved.digest).toBe(bootstrap.digest);
    expect(checkBatchWrite({ commands: resolved.proposals })).toEqual([]);
    expect(resolved.proposals.every((c) => c.op === 'propose' && c.subject === subjectId)).toBe(true);
    expect(resolved.proposals.some((c) => c.op === 'propose' && c.statement.property.id === 'schema:name')).toBe(true);
  });
}
