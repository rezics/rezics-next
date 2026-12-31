import { releasedReviewedVocabulary } from '../src/ops/review/reviewed-vocabulary-port.ts';
import { expect, test } from 'bun:test';
import type { BatchCommand } from '@rezics/definitions/bulk';
import type { ReviewedCandidatePage, ReviewedSubjectRead } from '../src/api/import-client.ts';
import {
  bangumiGameSourceGenreReference,
  bangumiGameSourceGenreScheme,
  bangumiGameSourceGenres,
} from '../../../packages/conversion/src/bangumi-game-source-genres.ts';
import { converter_revision } from '@rezics/conversion/bangumi';
import {
  createShowcaseBangumiGameGenreLookup,
  parseBangumiGameGenreBindings,
  prepareShowcaseBangumiGameGenres,
  reviewedBangumiGameGenreBindings,
} from '../src/dev-fixtures/showcase/bangumi/showcase-bangumi-game-genres.ts';
import { isUnavailableIdentifierResolution, type ImportIdentifierResolution } from '../src/runtime/importer.ts';
import { createSelectedFamilySourceRegistration, createSourceRegistration } from '../src/providers/source-registry.ts';
import { reviewedStatementFixture } from './transport-driver.ts';

const globalContext = '00000000-0000-8000-8000-000000000000';
const gameId = '00000000-0000-4000-8000-000000000104';
const schemeId = '00000000-0000-4000-8000-000000000201';
const conceptId = '00000000-0000-4000-8000-000000000202';
const sourceUri = 'https://example.test/bangumi/genre/adventure';
const literal = '视觉小说,冒险/探索';
const infobox = `{{Infobox Game\n|游戏类型=${literal}\n|游戏类型={{Nested|value}}\n|游戏类型=动作\n  continued value\n|游玩人数=1-4人\n}}`;
const record = { id: 91044, type: 4, platform: 4001, name: 'Authored Game', name_cn: '测试游戏', infobox };
function subject(
  id: string,
  type: string,
  statements: Record<
    string,
    { rank?: 'normal' | 'preferred' | 'deprecated'; value: { type: 'value'; content: string } }[]
  >,
) {
  const ranked = Object.fromEntries(
    Object.entries(statements).map(([property, values]) => [
      property,
      values.map((statement) => ({ rank: statement.rank ?? 'normal', value: statement.value })),
    ]),
  );
  return {
    subject: { id, type, context: globalContext, statements: ranked },
  } as unknown as ReviewedSubjectRead;
}
const emptyReviewedCandidates = async (): Promise<ReviewedCandidatePage> => ({
  candidates: [],
  next: null,
  adoption: null,
});
const statement = (content: string, rank: 'normal' | 'preferred' | 'deprecated' = 'normal') => ({
  rank,
  value: { type: 'value' as const, content },
});

test('ordinary Game conversion preserves the exact infobox literal and withholds unavailable or wrong-scheme bindings', async () => {
  expect(bangumiGameSourceGenres(record).requirements.map((item) => item.literal)).toEqual([literal]);
  const tooMany = bangumiGameSourceGenres({
    type: 4,
    infobox: `{{Infobox Game\n${Array.from({ length: 17 }, () => `|游戏类型=${literal}`).join('\n')}\n}}`,
  });
  expect(tooMany.requirements).toHaveLength(16);
  expect(tooMany.diagnostics).toContainEqual({
    pointer: '/infobox/游戏类型/16',
    code: 'game_genre_occurrence_limit',
  });
  for (const value of ['a'.repeat(65_537), '界'.repeat(21_846)]) {
    const oversized = bangumiGameSourceGenres({ type: 4, infobox: `{{Infobox Game\n|游戏类型=${value}\n}}` });
    expect(oversized.requirements).toHaveLength(0);
    expect(oversized.diagnostics).toContainEqual({ pointer: '/infobox', code: 'infobox_value_limit' });
  }

  const profile = parseBangumiGameGenreBindings({
    schemeId,
    schemeUri: bangumiGameSourceGenreScheme,
    concepts: [{ literal, id: conceptId, sourceUri }],
  });
  const registration = createSourceRegistration('bangumi');
  const input = { external_id: String(record.id), record_revision: null, record };
  const context = { source: 'bangumi', subjectId: gameId };
  const contextFree = registration.convert(input, context);
  const owner = { source: 'bangumi', external_id: String(record.id) };
  const current = createShowcaseBangumiGameGenreLookup('bangumi', profile, {
    reviewedCandidates: emptyReviewedCandidates,
    async readReviewedSubject(id) {
      return id === schemeId
        ? subject(schemeId, 'skos:ConceptScheme', {
            'schema:url': [{ value: { type: 'value', content: bangumiGameSourceGenreScheme } }],
          })
        : subject(conceptId, 'skos:Concept', {
            'schema:url': [{ value: { type: 'value', content: sourceUri } }],
            'skos:inScheme': [{ value: { type: 'value', content: schemeId } }],
          });
    },
  });
  const resolved = await current.lookup.resolve({
    owner,
    conversion: contextFree,
    signal: new AbortController().signal,
  });
  if ('status' in resolved) throw new Error('Current fixture bindings were unexpectedly unavailable');
  expect(resolved).toEqual({ [bangumiGameSourceGenreReference(literal)]: conceptId });
  const converted = registration.convert(input, { ...context, resolvedReferences: resolved });
  const proposal = converted.proposals.find(
    (command) => command.op === 'propose' && command.statement.property.id === 'schema:genre',
  );
  expect(proposal).toMatchObject({
    subject: gameId,
    source: { external_id: String(record.id), converter_revision },
    statement: {
      property: { id: 'schema:genre' },
      value: { type: 'value', content: conceptId },
      references: [
        {
          parts: [
            { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://bgm.tv/subject/91044' } },
          ],
        },
      ],
    },
  });
  const alternate = registration.convert(input, {
    ...context,
    resolvedReferences: { [bangumiGameSourceGenreReference(literal)]: schemeId },
  });
  const alternateProposal = alternate.proposals.find(
    (command) => command.op === 'propose' && command.statement.property.id === 'schema:genre',
  );
  expect(alternateProposal?.key).not.toBe(proposal?.key);
  expect(converted.diagnostics.some((item) => item.code === 'unsupported_game_genre_structure')).toBe(true);

  const wrongScheme = createShowcaseBangumiGameGenreLookup('bangumi', profile, {
    reviewedCandidates: emptyReviewedCandidates,
    async readReviewedSubject(id) {
      return id === schemeId
        ? subject(schemeId, 'skos:ConceptScheme', {
            'schema:url': [statement('https://example.test/bangumi/genre/another-scheme')],
          })
        : subject(conceptId, 'skos:Concept', {
            'schema:url': [{ value: { type: 'value', content: sourceUri } }],
            'skos:inScheme': [{ value: { type: 'value', content: schemeId } }],
          });
    },
  });
  const withheld = await wrongScheme.lookup.resolve({
    owner,
    conversion: contextFree,
    signal: new AbortController().signal,
  });
  if (isUnavailableIdentifierResolution(withheld))
    throw new Error('Wrong-scheme fixture unexpectedly reported a read outage');
  expect(withheld).toEqual({});
  expect(wrongScheme.diagnostics()).toContainEqual({
    sourceKey: String(record.id),
    path: '/infobox/游戏类型/0',
    code: 'wrong-scheme',
  });
  expect(
    registration
      .convert(input, { ...context, resolvedReferences: withheld })
      .proposals.some((command) => command.op === 'propose' && command.statement.property.id === 'schema:genre'),
  ).toBe(false);

  const unavailable = createShowcaseBangumiGameGenreLookup('bangumi', profile, {
    reviewedCandidates: emptyReviewedCandidates,
    async readReviewedSubject(id) {
      if (id === conceptId) throw new TypeError('current Concept read unavailable');
      return subject(schemeId, 'skos:ConceptScheme', {
        'schema:url': [{ value: { type: 'value', content: bangumiGameSourceGenreScheme } }],
      });
    },
  });
  const failure = await unavailable.lookup.resolve({
    owner,
    conversion: contextFree,
    signal: new AbortController().signal,
  });
  expect(failure).toEqual({ status: 'unavailable', preserveProperties: ['schema:genre'] });
  expect(
    registration
      .convert(input, { ...context, resolvedReferences: {} })
      .proposals.some((command) => command.op === 'propose' && command.statement.property.id === 'schema:genre'),
  ).toBe(false);
});

test.each(['scheme URL', 'Concept membership'] as const)(
  'Game genre lookup checks retained evidence for a deprecated %s',
  async (deprecated) => {
    const profile = parseBangumiGameGenreBindings({
      schemeId,
      schemeUri: bangumiGameSourceGenreScheme,
      concepts: [{ literal, id: conceptId, sourceUri }],
    });
    const reads: { id: string; property: unknown; target: unknown }[] = [];
    const adapter = createShowcaseBangumiGameGenreLookup('bangumi', profile, {
      async reviewedCandidates(id, query) {
        reads.push({ id, property: query.property, target: query.target });
        return emptyReviewedCandidates();
      },
      async readReviewedSubject(id) {
        return id === schemeId
          ? subject(schemeId, 'skos:ConceptScheme', {
              'schema:url': [
                statement(bangumiGameSourceGenreScheme, deprecated === 'scheme URL' ? 'deprecated' : 'normal'),
              ],
            })
          : subject(conceptId, 'skos:Concept', {
              'schema:url': [statement(sourceUri)],
              'skos:inScheme': [statement(schemeId, deprecated === 'Concept membership' ? 'deprecated' : 'normal')],
            });
      },
    });
    const owner = { source: 'bangumi', external_id: String(record.id) };
    const conversion = createSourceRegistration('bangumi').convert(
      { external_id: owner.external_id, record_revision: null, record },
      { source: 'bangumi', subjectId: gameId },
    );

    expect(await adapter.lookup.resolve({ owner, conversion, signal: new AbortController().signal })).toEqual({});
    expect(reads).toEqual([
      deprecated === 'scheme URL'
        ? { id: schemeId, property: 'schema:url', target: undefined }
        : { id: conceptId, property: 'skos:inScheme', target: undefined },
    ]);
    expect(adapter.diagnostics()).toContainEqual({
      sourceKey: owner.external_id,
      path: '/infobox/游戏类型/0',
      code: 'retracted-binding',
    });
  },
);

test('Game genre evidence, shared reads, and verified bindings follow importer runs', async () => {
  const literals = [literal, '动作', '冒险'];
  const ids = literals.map((_, index) => `00000000-0000-4000-8000-00000000021${index}`);
  const uris = literals.map((_, index) => `https://example.test/bangumi/genre/${index}`);
  const runRecord = {
    ...record,
    id: 91045,
    infobox: `{{Infobox Game\n${literals.map((value) => `|游戏类型=${value}`).join('\n')}\n}}`,
  };
  const profile = parseBangumiGameGenreBindings({
    schemeId,
    schemeUri: bangumiGameSourceGenreScheme,
    concepts: literals.map((value, index) => ({ literal: value, id: ids[index]!, sourceUri: uris[index]! })),
  });
  const conversion = createSourceRegistration('bangumi').convert(
    { external_id: String(runRecord.id), record_revision: null, record: runRecord },
    { source: 'bangumi', subjectId: gameId },
  );
  const reads = new Map<string, number>();
  const associations = new Map<string, number>();
  let reviewedGenreCandidates: ReviewedCandidatePage['candidates'] = [];
  let state: 'retired' | 'current' | 'unavailable' = 'current';
  const port = {
    async readReviewedSubject(id: string) {
      reads.set(id, (reads.get(id) ?? 0) + 1);
      if (state === 'unavailable' && id === ids[0]) throw new TypeError('current Concept read unavailable');
      if (id === schemeId)
        return subject(id, 'skos:ConceptScheme', {
          'schema:url': [statement(bangumiGameSourceGenreScheme, 'preferred')],
        });
      const index = ids.indexOf(id);
      const membershipRank = index === 1 && state === 'retired' ? 'deprecated' : index === 2 ? 'preferred' : 'normal';
      return subject(id, 'skos:Concept', {
        'schema:url': [statement(uris[index]!, index === 0 && state === 'retired' ? 'deprecated' : 'normal')],
        'skos:inScheme': [statement(schemeId, membershipRank)],
      });
    },
    async reviewedCandidates(id: string, query: { property?: string; target?: string }) {
      if (id === gameId)
        return {
          candidates: reviewedGenreCandidates.filter(
            (row) =>
              'statement' in row &&
              row.statement.value.type === 'value' &&
              row.statement.value.content === query.target,
          ),
          next: null,
          adoption: null,
        };
      const key = `${id}\0${query.property}`;
      associations.set(key, (associations.get(key) ?? 0) + 1);
      return emptyReviewedCandidates();
    },
  };
  const adapter = createShowcaseBangumiGameGenreLookup('bangumi', profile, port);
  const lookup = (signal: AbortSignal, externalId = String(runRecord.id)) =>
    adapter.lookup.resolve({
      owner: { source: 'bangumi', external_id: externalId },
      conversion,
      signal,
    });
  const idsFor = () => literals.map((value) => adapter.bindingFor(value)?.id);
  const refs = (): Readonly<Record<string, string>> =>
    Object.fromEntries(literals.map((value, index) => [bangumiGameSourceGenreReference(value), ids[index]!]));
  const expectReads = (count: number) => expect([...reads.values()]).toEqual(Array(4).fill(count));

  const currentSignal = new AbortController().signal;
  const firstCurrent = await lookup(currentSignal);
  expect(await lookup(currentSignal, '91046')).toEqual(firstCurrent);
  expect(firstCurrent).toEqual(refs());
  expect(idsFor()).toEqual(ids);
  expectReads(1);

  state = 'retired';
  const retiredSignal = new AbortController().signal;
  const retired = await lookup(retiredSignal);
  expect(await lookup(retiredSignal, '91046')).toEqual(retired);
  expect(retired).toEqual({ [bangumiGameSourceGenreReference(literals[2]!)]: ids[2]! });
  expect(idsFor()).toEqual([undefined, undefined, ids[2]]);
  expectReads(2);
  expect(associations).toEqual(
    new Map([
      [`${ids[0]}\0schema:url`, 1],
      [`${ids[1]}\0skos:inScheme`, 1],
    ]),
  );

  state = 'current';
  const restored = await lookup(new AbortController().signal);
  expect(restored).toEqual(refs());
  expect(idsFor()).toEqual(ids);
  expectReads(3);

  state = 'unavailable';
  const unavailableSignal = new AbortController().signal;
  const unavailable = await lookup(unavailableSignal);
  expect(await lookup(unavailableSignal, '91046')).toEqual(unavailable);
  const deferred: Extract<ImportIdentifierResolution, { status: 'unavailable' }> = {
    status: 'unavailable',
    preserveProperties: ['schema:genre'],
  };
  expect(unavailable).toEqual(deferred);
  expect(idsFor()).toEqual([undefined, ids[1], ids[2]]);
  expectReads(4);

  state = 'current';
  expect(await lookup(new AbortController().signal)).toEqual(restored);
  expect(adapter.bindingFor(literal)?.id).toBe(ids[0]);
  expect(adapter.diagnostics()).toEqual([]);
  expectReads(5);

  const key = String(runRecord.id);
  const proposals = createSelectedFamilySourceRegistration('bangumi', 'bangumi')
    .convert(
      { external_id: key, record_revision: 'unversioned', record: runRecord },
      { source: 'bangumi', subjectId: gameId, resolvedReferences: refs() },
    )
    .proposals.filter(
      (command): command is Extract<BatchCommand, { op: 'propose' }> =>
        command.op === 'propose' && command.statement.property.id === 'schema:genre',
    );
  expect(proposals).toHaveLength(3);
  const sealed = proposals.map((proposal, index) => ({ ...proposal, key: `bangumi:${key}:run-${index}` }));
  reviewedGenreCandidates = sealed.map((command, index) => ({
    id: ids[index]!,
    source: index === 1 ? { ...command.source, record_revision: 'older' } : command.source,
    statement: reviewedStatementFixture(ids[index]!, 'normal', command.statement),
    release: 'released',
    revision: 1,
    head: null,
    rank: null,
    retracted: null,
    retraction: null,
    decision: index === 2 ? 'rejected' : null,
  }));
  const publication = await prepareShowcaseBangumiGameGenres({
    sourceAlias: 'bangumi',
    records: [{ key, revision: null, payload: runRecord }],
    bindings: {
      claim: () => ({ state: 'bound', subject: gameId }),
      candidates: () =>
        sealed.map((command, index) => ({
          key: command.key,
          bytes: JSON.stringify({ commands: [command] }),
          signature: 'fixture',
          candidate: ids[index]!,
          subject: gameId,
          field_group: 'facts',
        })),
    },
    port,
    adapter,
    lookupDiagnostics: [],
  });
  expect(publication.acknowledgements.map(({ command }) => command)).toEqual([sealed[0]!]);
  expect(publication.diagnostics.map(({ code }) => code)).toEqual(['candidate-not-current', 'candidate-not-current']);
});

test('the development catalogue hands its exact unsplit Game genre to current binding inspection', () => {
  const result = reviewedBangumiGameGenreBindings(releasedReviewedVocabulary(), {
    'bangumi-game-genres-scheme': schemeId,
    'bangumi-game-genre-science-adventure': conceptId,
  });
  expect(result).toEqual({
    schemeId,
    schemeUri: bangumiGameSourceGenreScheme,
    concepts: [
      {
        literal: '想定科学ADV',
        id: conceptId,
        sourceUri: 'https://bgm.tv/subject/3154#/infobox/游戏类型/0',
      },
    ],
  });
  expect(reviewedBangumiGameGenreBindings(releasedReviewedVocabulary(), {})).toBeUndefined();
});
