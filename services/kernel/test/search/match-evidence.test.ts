import { expect, test } from 'bun:test';
import subjects from '../../db/search/indices/subjects.json';
import discovery from '../../db/search/indices/discovery.json';
import { matchAtomIndexFormat } from '../../src/search/match-atoms.ts';
import type { IndexedSubject } from '../../src/search/source.ts';
import {
  compileMatchEvidence,
  MATCH_EVIDENCE_LIMITS,
  projectMatchEvidence,
  readEngineMatchEvidence,
} from '../../src/search/match-evidence.ts';
import { compileText, parseText } from '../../src/search/text.ts';

const subject = (patch: Partial<IndexedSubject> = {}): IndexedSubject => ({
  id: '018f0000-0000-7000-8000-00a000000001',
  type: 'schema:Book',
  visibility: 'visible',
  redirect: null,
  securityRevision: 7,
  labels: [{ language: 'en', value: 'The Quiet Harbor' }],
  aliases: [{ language: 'zh-Hant', value: 'Harbor of Silence' }],
  descriptions: [{ language: 'ja', value: 'A story beneath a blue hour sky' }],
  statements: [],
  ...patch,
});

test('only complete native mappings certify attributed match evidence on either physical family', () => {
  expect(matchAtomIndexFormat({ properties: { names: { type: 'text' } } })).toBe('legacy');
  for (const { mappings } of [subjects, discovery]) {
    const nested = mappings.properties.match_atoms;
    expect(matchAtomIndexFormat(mappings)).toBe('attributed');
    expect(matchAtomIndexFormat({ properties: { match_atoms: nested } })).toBe('invalid');
    expect(matchAtomIndexFormat({ _meta: mappings._meta, properties: {} })).toBe('invalid');
    for (const patch of [{ index: false }, { index_options: 'positions' }, { analyzer: 'standard' }]) {
      const properties = { ...nested.properties, value: { ...nested.properties.value, ...patch } };
      expect(
        matchAtomIndexFormat({ _meta: mappings._meta, properties: { match_atoms: { ...nested, properties } } }),
      ).toBe('invalid');
    }
  }
});

test('evidence adds zero-score field probes without changing positive phrase and Boolean query semantics', () => {
  const compiled = compileText(parseText('harbor -rubble | "blue hour"'), { field: 'search_text', prefix: 't' });
  const evidence = compileMatchEvidence(compiled);
  const query = evidence.query.bool as {
    must: unknown[];
    should: { match?: Record<string, unknown>; match_phrase?: Record<string, unknown> }[];
  };
  expect(query.must).toEqual([compiled.query]);
  expect(query.should.filter((clause) => clause.match || clause.match_phrase)).toHaveLength(4);
  expect(query.should.at(-1)).toMatchObject({
    nested: { path: 'match_atoms', ignore_unmapped: true, score_mode: 'none' },
  });
  expect(JSON.stringify(query.should)).not.toContain('rubble');
  expect(query.should.every((probe) => JSON.stringify(probe).includes('"boost":0'))).toBe(true);
  expect(JSON.stringify(evidence.highlight)).toContain('"minimum_should_match":1');
  expect(JSON.stringify(evidence.highlight)).toContain('"force_source":true');
  expect(evidence.highlight.encoder).toBe('html');
});

test('projects only uniquely mapped current engine excerpts with their actual language and revision', () => {
  const plan = compileMatchEvidence(compileText(parseText('harbor'), { field: 'search_text', prefix: 't' }));
  const engineEvidence = readEngineMatchEvidence(
    ['e_n_t0', 't0', 'f0'],
    { names: ['<em>Harbor</em> of Silence'] },
    plan,
  );
  expect(engineEvidence.matched).toEqual(['e_n_t0']);
  const alias = projectMatchEvidence(subject(), engineEvidence, plan);
  expect(alias).toEqual({
    state: 'current',
    source: { id: subject().id, revision: 7 },
    query: plan.queryBinding,
    reasons: [{ field: 'alias', language: 'zh-Hant', text: 'Harbor of Silence', spans: [{ start: 0, end: 6 }] }],
  });

  const description = projectMatchEvidence(
    subject(),
    { matched: ['e_d_t0'], highlight: { descriptions: ['A story beneath a <em>blue</em> hour sky'] } },
    compileMatchEvidence(compileText(parseText('blue'), { field: 'search_text', prefix: 't' })),
  );
  expect(description).toMatchObject({ state: 'current', reasons: [{ field: 'description', language: 'ja' }] });
});

test('negative matches, ambiguous sources, missing engine excerpts and missing plans never invent evidence', () => {
  const plan = compileMatchEvidence(compileText(parseText('harbor -rubble'), { field: 'search_text', prefix: 't' }));
  expect(
    projectMatchEvidence(subject(), { matched: ['e_n_t1'], highlight: { names: ['<em>Harbor</em>'] } }, plan),
  ).toEqual({ state: 'unavailable' });
  expect(
    projectMatchEvidence(
      subject({ labels: [{ language: 'en', value: 'Harbor of Silence' }] }),
      { matched: ['e_n_t0'], highlight: { names: ['<em>Harbor</em> of Silence'] } },
      plan,
    ),
  ).toEqual({ state: 'unavailable' });
  expect(projectMatchEvidence(subject(), { matched: ['e_names_t0'] }, plan)).toEqual({ state: 'unavailable' });
  expect(projectMatchEvidence(subject(), undefined, undefined)).toEqual({ state: 'absent' });
});

test('native truncated excerpts keep exact source characters, and scan truncation cannot invent a later alias', () => {
  const plan = compileMatchEvidence(compileText(parseText('shutage'), { field: 'search_text', prefix: 't' }));
  const longAlias = 'Shutage, the science adventure nickname used in conversation';
  expect(
    projectMatchEvidence(
      subject({
        labels: [],
        aliases: [{ language: 'und', value: longAlias }],
        descriptions: [],
      }),
      { matched: ['e_n_t0'], highlight: { names: ['<em>Shutage</em>, the science adventure'] } },
      plan,
    ),
  ).toEqual({
    state: 'current',
    source: { id: subject().id, revision: 7 },
    query: plan.queryBinding,
    reasons: [
      {
        field: 'alias',
        language: 'und',
        text: 'Shutage, the science adventure',
        spans: [{ start: 0, end: 7 }],
      },
    ],
  });

  const bulky = Array.from({ length: 8 }, (_, n) => ({
    language: 'und',
    value: `${'x'.repeat(Math.ceil(MATCH_EVIDENCE_LIMITS.scanBytes / 6))}${n}`,
  }));
  expect(
    projectMatchEvidence(
      subject({ labels: [], aliases: [...bulky, { language: 'und', value: 'Shutage' }], descriptions: [] }),
      { matched: ['e_n_t0'], highlight: { names: ['<em>Shutage</em>'] } },
      plan,
    ),
  ).toEqual({ state: 'unavailable' });
});

test('independent excerpts retain their own verified source and bounded real spans', () => {
  const plan = compileMatchEvidence(compileText(parseText('harbor'), { field: 'search_text', prefix: 't' }));
  const title = Array.from({ length: 10 }, () => 'Harbor').join('/');
  const record = subject({ labels: [{ language: 'en', value: title }] });
  const current = projectMatchEvidence(
    record,
    { matched: ['e_n_t0'], highlight: { names: ['<em>Harbor</em>', title.replaceAll('Harbor', '<em>Harbor</em>')] } },
    plan,
  );
  expect(current.state).toBe('current');
  if (current.state !== 'current') throw new Error('Missing verified title');
  expect(current.reasons).toHaveLength(1);
  const [reason] = current.reasons;
  expect(reason).toMatchObject({ field: 'title', language: 'en', text: title });
  expect(reason!.spans).toHaveLength(MATCH_EVIDENCE_LIMITS.spans);
  expect(reason!.spans.every(({ start, end }) => title.slice(start, end) === 'Harbor')).toBe(true);
  const long = { language: 'en', value: 'x'.repeat(MATCH_EVIDENCE_LIMITS.scanBytes) };
  expect(
    projectMatchEvidence(
      subject({ labels: [{ language: 'en', value: 'Harbor' }, long, { language: 'ja', value: 'Harbor' }] }),
      { matched: ['e_n_t0'], highlight: { names: ['<em>Harbor</em>'] } },
      plan,
    ),
  ).toEqual({ state: 'unavailable' });
});

test('escaped source markup and repeated engine excerpts preserve one verified title reason', () => {
  const plan = compileMatchEvidence(compileText(parseText('harbor'), { field: 'search_text', prefix: 't' }));
  expect(plan.highlight.encoder).toBe('html');
  const current = subject({ labels: [{ language: 'en', value: 'Harbor & <Sea>' }], aliases: [] });
  const excerpt = '<em>Harbor</em> &amp; &lt;Sea&gt;';
  expect(
    projectMatchEvidence(current, { matched: ['e_n_t0'], highlight: { names: [excerpt, excerpt] } }, plan),
  ).toMatchObject({
    state: 'current',
    reasons: [{ field: 'title', language: 'en', text: 'Harbor & <Sea>', spans: [{ start: 0, end: 6 }] }],
  });
  expect(
    projectMatchEvidence(
      { ...current, labels: [...current.labels, { language: 'und', value: 'Harbor & <Sea>' }] },
      { matched: ['e_n_t0'], highlight: { names: [excerpt, excerpt] } },
      plan,
    ),
  ).toEqual({ state: 'unavailable' });
});

test('the same named nested leaf and current public atom establish field and language for duplicate text', () => {
  const plan = compileMatchEvidence(compileText(parseText('harbor | sunset'), { field: 'search_text', prefix: 't' }));
  const current = subject({
    labels: [{ language: 'ja', value: 'Harbor' }],
    aliases: [{ language: 'fr', value: 'Harbor' }],
  });
  const atom = { field: 'alias', language: 'fr', value: 'Harbor' };
  const parent = { _id: current.id, _index: 'subjects-g1' };
  const raw = {
    ...parent,
    _nested: { field: 'match_atoms', offset: 1 },
    _source: atom,
    matched_queries: ['a_t0'],
    highlight: { 'match_atoms.value': ['<em>Harbor</em>'] },
  };
  const read = (hit: unknown, names = ['e_n_t0']) =>
    readEngineMatchEvidence(
      names,
      { names: ['<em>Harbor</em>'] },
      plan,
      {
        matched_subject_atoms: { hits: { hits: [hit] } },
      },
      parent,
    );
  expect(projectMatchEvidence(current, read(raw), plan)).toMatchObject({
    state: 'current',
    reasons: [{ field: 'alias', language: 'fr', text: 'Harbor' }],
  });
  expect(projectMatchEvidence(current, read({ ...raw, matched_queries: ['a_t1'] }), plan)).toEqual({
    state: 'unavailable',
  });
  expect(projectMatchEvidence(current, read({ ...raw, _id: 'different' }), plan)).toEqual({ state: 'unavailable' });
  expect(projectMatchEvidence(subject({ ...current, aliases: [] }), read(raw), plan)).toEqual({ state: 'unavailable' });
  expect(projectMatchEvidence(current, read({ ...raw, _source: { ...atom, language: 'und' } }), plan)).toEqual({
    state: 'unavailable',
  });
  const old = readEngineMatchEvidence(['e_n_t0'], { names: ['<em>Harbor</em>'] }, plan);
  expect(projectMatchEvidence(current, old, plan)).toEqual({ state: 'unavailable' });
});
