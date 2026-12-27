import { installWindowGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { act, createElement as h, type ReactNode } from 'react';
import type { Release } from '@rezics/definitions';
import type { SubjectRead } from '@rezics/client';
import { peopleCandidateId, peoplePersonId, peopleProfileFixture } from '../src/kernel/fake/catalogue-people-profile';
import {
  peopleBiographyGroups,
  peopleBiographyAddress,
  peopleBiographyHref,
  peopleSubjectLabel,
  peopleRelationHref,
  peopleScalarFields,
  peopleSelectedFact,
} from '../src/features/catalogue/people-biography';
import { personBiographyReturn } from '../src/features/pages/subject-visit-navigation';
import { sealFacts, sendFacts, type FactDraft } from '../src/features/catalogue/subject-facts';
import { candidateSlotForStatement } from '../src/subject/relation-candidates';

mock.module('cloudflare:workers', () => ({ env: {} }));

function statement(
  id: string,
  property: string,
  content: unknown,
  datatype: SubjectRead['subject']['statements'][string][number]['property']['data_type'],
) {
  return {
    id,
    rank: 'normal' as const,
    property: { id: property, data_type: datatype },
    value: { type: 'value' as const, content },
    qualifiers: [],
    references: [
      {
        hash: 'bio-source',
        parts: [
          {
            property: { id: 'schema:url', data_type: 'url' as const },
            value: { type: 'value' as const, content: 'https://example.org/bio' },
          },
        ],
      },
    ],
    rezics: { release: 'sha256:fixture', revision: 1 },
  };
}

function withoutPeopleAdmission(release: Release): Release {
  const closed = structuredClone(release);
  delete closed.properties['wdt:P106'];
  delete closed.properties['schema:knowsLanguage'];
  const person = closed.types['schema:Person'];
  if (person)
    person.properties = person.properties.filter(
      (id) => id !== 'schema:abstract' && id !== 'wdt:P106' && id !== 'schema:knowsLanguage',
    );
  return closed;
}

test('Person biography groups bind admitted multilingual documents, occupations and languages and keep unreleased fields named unsupported', async () => {
  const fixture = peopleProfileFixture('ready', 'en', 'person');
  const closed = peopleBiographyGroups(withoutPeopleAdmission(fixture.release), 'schema:Person', 'en', fixture.person);
  expect(closed.map((group) => group.kind)).toEqual(['biography', 'occupations', 'languages', 'affiliations']);
  expect(
    closed
      .filter((group) => group.kind !== 'affiliations')
      .flatMap((group) => group.fields)
      .every((field) => field.status === 'unsupported'),
  ).toBe(true);
  const recorded = peopleBiographyGroups(fixture.release, 'schema:Person', 'en');
  expect(recorded.find((group) => group.kind === 'biography')?.fields[0]).toMatchObject({
    id: 'schema:abstract',
    status: 'absent',
    editor: 'authored',
  });
  expect(
    recorded.find((group) => group.kind === 'occupations')?.fields.find((field) => field.id === 'wdt:P106'),
  ).toMatchObject({
    status: 'absent',
    editor: 'item',
    label: { text: 'occupation' },
  });
  expect(recorded.find((group) => group.kind === 'languages')?.fields[0]).toMatchObject({
    id: 'schema:knowsLanguage',
    status: 'absent',
    editor: 'item',
  });
  expect(
    peopleBiographyGroups(fixture.release, 'schema:Person', 'en', fixture.person, false)
      .find((group) => group.kind === 'occupations')
      ?.fields.find((field) => field.id === 'wdt:P106')?.status,
  ).toBe('unreadable');
  expect(peopleScalarFields(fixture.release, 'schema:Person', 'en')).toContain('schema:url');
  const source = peopleBiographyAddress(
    peoplePersonId,
    'Mira Sato',
    'en',
    fixture.person.subject.context,
    'biography',
    'schema:abstract',
  );
  const authored = peopleBiographyHref(
    peoplePersonId,
    'Mira Sato',
    'en',
    fixture.person.subject.context,
    source,
    'schema:abstract',
  );
  expect(authored).toContain('/authored?context=');
  expect(authored).toContain('property=schema%3Aabstract');
  expect(authored).toContain('via=');
  const authoredVia = new URL(authored, 'https://site.invalid').searchParams.get('via')!;
  expect(personBiographyReturn(new URL(authoredVia, 'https://site.invalid').hash)).toMatchObject({
    context: fixture.person.subject.context,
    field: 'schema:abstract',
    window: 'biography',
  });
  const relation = peopleRelationHref(peoplePersonId, 'Mira Sato', 'en', fixture.person.subject.context, source);
  expect(relation).toContain('/relation-edit?context=');
  expect(relation).toContain('via=');

  const occupation = '00000000-0000-4000-8000-00000000d201';
  const writer = '00000000-0000-4000-8000-00000000d202';
  const japanese = '00000000-0000-4000-8000-00000000d203';
  const english = '00000000-0000-4000-8000-00000000d204';
  fixture.person.subject.statements['schema:abstract'] = [
    statement(
      '00000000-0000-4000-8000-00000000d211',
      'schema:abstract',
      { language: 'en', document: { id: 'en-bio' } },
      'document',
    ),
    statement(
      '00000000-0000-4000-8000-00000000d212',
      'schema:abstract',
      { language: 'ja', document: { id: 'ja-bio' } },
      'document',
    ),
  ];
  fixture.person.subject.statements['wdt:P106'] = [
    statement('00000000-0000-4000-8000-00000000d221', 'wdt:P106', occupation, 'wikibase-item'),
    statement('00000000-0000-4000-8000-00000000d222', 'wdt:P106', writer, 'wikibase-item'),
  ];
  fixture.person.subject.statements['schema:knowsLanguage'] = [
    statement('00000000-0000-4000-8000-00000000d231', 'schema:knowsLanguage', japanese, 'wikibase-item'),
    statement('00000000-0000-4000-8000-00000000d232', 'schema:knowsLanguage', english, 'wikibase-item'),
  ];
  fixture.person.related = {
    [occupation]: { type: 'skos:Concept', labels: { ja: '監督', en: 'Director', 'zh-Hant': '導演' } },
    [writer]: { type: 'skos:Concept', labels: { en: 'Writer', ja: '脚本家' } },
    [japanese]: { type: 'skos:Concept', labels: { ja: '日本語', en: 'Japanese' } },
    [english]: { type: 'skos:Concept', labels: { en: 'English' } },
  };
  const groups = peopleBiographyGroups(fixture.release, 'schema:Person', 'ja', fixture.person);
  const biography = groups.find((group) => group.kind === 'biography')!;
  const occupations = groups.find((group) => group.kind === 'occupations')!;
  const languages = groups.find((group) => group.kind === 'languages')!;
  expect(biography.fields[0]).toMatchObject({ id: 'schema:abstract', status: 'current', editor: 'authored' });
  expect(biography.fields[0]!.facts.map((fact) => fact.statement.value)).toEqual([
    { type: 'value', content: { language: 'en', document: { id: 'en-bio' } } },
    { type: 'value', content: { language: 'ja', document: { id: 'ja-bio' } } },
  ]);
  expect(occupations.fields.find((field) => field.id === 'wdt:P106')?.facts.map((fact) => fact.target?.label)).toEqual([
    '監督',
    '脚本家',
  ]);
  expect(languages.fields[0]?.facts.map((fact) => fact.target?.id)).toEqual([japanese, english]);
  fixture.person.subject.labels = { ja: '佐藤ミラ', en: 'Mira Sato', 'zh-Hant': '佐藤米拉' };
  expect(peopleSubjectLabel(fixture.person.subject, 'zh-Hant')).toEqual({ text: '佐藤米拉', lang: 'zh-Hant' });
  fixture.person.related[occupation] = {
    type: 'skos:Concept',
    labels: { 'zh-Hant': '導演', en: 'Director', ja: '監督' },
  };
  expect(
    peopleBiographyGroups(fixture.release, 'schema:Person', 'zh-Hant', fixture.person)[1]!.fields[0]!.facts[0]!.target,
  ).toMatchObject({ label: '導演', lang: 'zh-Hant' });
  expect(occupations.fields.find((field) => field.id === 'schema:hasOccupation')?.status).toBe('unsupported');
  const hidden = structuredClone(fixture.person);
  delete hidden.related[occupation];
  expect(peopleBiographyGroups(fixture.release, 'schema:Person', 'en', hidden)[1]!.fields[0]!.status).toBe(
    'unreadable',
  );
  expect(peopleSelectedFact('00000000-0000-4000-8000-00000000d221', occupations.fields[0]!.facts)?.id).toBe(
    '00000000-0000-4000-8000-00000000d221',
  );
  expect(peopleSelectedFact('missing', occupations.fields[0]!.facts)).toBeUndefined();
  expect(peopleScalarFields(fixture.release, 'schema:Person', 'en')).not.toContain('schema:abstract');
  expect(peopleScalarFields(fixture.release, 'schema:Person', 'en')).not.toContain('wdt:P106');

  const draft: FactDraft = {
    property: 'wdt:P106',
    source: '00000000-0000-4000-8000-00000000d221',
    included: true,
    baseline: {
      property: { id: 'wdt:P106' },
      value: { type: 'value', content: occupation },
      qualifiers: [],
      references: [],
      rank: 'normal',
    },
    statement: {
      property: { id: 'wdt:P106' },
      value: { type: 'value', content: writer },
      qualifiers: [],
      references: [
        {
          parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.org/credits' } }],
        },
      ],
      rank: 'normal',
    },
  };
  let sealed = sealFacts(fixture.id, fixture.release, [draft]);
  await sendFacts(sealed, fixture.propose, (_property, outcome) => {
    sealed = sealed.map((entry) => ({ ...entry, result: outcome }));
  });
  expect(sealed[0]?.result).toMatchObject({ ok: true, kind: 'proposed-awaiting-review', candidate: peopleCandidateId });
  const submitted = sealed[0]!.submission!;
  const slot = candidateSlotForStatement(submitted.statement, submitted.release);
  const transport = fixture.review('wdt:P106');
  const review = await transport.read('wdt:P106', undefined, undefined, undefined, slot);
  expect(review.ok && review.page?.candidates[0]?.id).toBe(peopleCandidateId);
  const listing = fixture.calls.find((call) => call.method === 'GET' && call.path.endsWith('/candidates'));
  expect(listing?.query.get('target')).toBe(writer);
  if (!slot) throw new Error('Expected the submitted occupation target');
  const command = { id: fixture.id, property: 'wdt:P106', candidate: peopleCandidateId, slot };
  await transport.confirm({ ...command, operation: 'accept', head: null, key: crypto.randomUUID() });
  const adopted = await transport.confirm({ ...command, operation: 'adopt', head: 1, key: crypto.randomUUID() });
  expect(adopted).toMatchObject({ ok: true, kind: 'selected' });
  expect(fixture.person.subject.statements['wdt:P106']!.map((item) => item.id)).toEqual([
    '00000000-0000-4000-8000-00000000d221',
    peopleCandidateId,
  ]);
  expect(fixture.person.subject.statements['wdt:P106']![0]!.value.content).toBe(occupation);
});

test('labelled People groups show admitted occupations, unreleased fields and return to the original profile', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.invalid/en/subjects/person/mira' });
  const keys = [
    'window',
    'document',
    'navigator',
    'HTMLElement',
    'Element',
    'Node',
    'Document',
    'IS_REACT_ACT_ENVIRONMENT',
  ];
  const restoreDomGlobals = installWindowGlobals(window, keys);
  const { createRoot } = await import('react-dom/client');
  const { CandidateReaderBoundary } = await import('../src/subject/candidate-lifetime');
  const { CatalogueCurrentReading } = await import('../src/features/catalogue/editor-lifetime');
  const { PeopleBiographyGroups } = await import('../src/features/catalogue/people-biography/groups');
  const { m } = await import('../src/paraglide/messages.js');
  const { setLocale } = await import('../src/paraglide/runtime.js');
  setLocale('en', { reload: false });
  const host = window.document.createElement('main') as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const fixture = peopleProfileFixture('ready', 'en', 'person');
  fixture.person.subject.labels = { ja: '佐藤ミラ', en: 'Mira Sato' };
  const occupation = '00000000-0000-4000-8000-00000000d201';
  fixture.person.subject.statements['wdt:P106'] = [
    statement('00000000-0000-4000-8000-00000000d221', 'wdt:P106', occupation, 'wikibase-item'),
  ];
  fixture.person.related = { [occupation]: { type: 'skos:Concept', labels: { en: 'Director' } } };
  try {
    await act(async () =>
      root.render(
        h(
          CandidateReaderBoundary,
          {
            observed: { state: 'signed-in', subject: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10', csrfToken: 'token' },
            address: 'people-biography',
          },
          h(
            CatalogueCurrentReading,
            { visible: true, ready: true, revision: '1' },
            h(PeopleBiographyGroups, {
              read: { ok: true, public: fixture.person, release: fixture.release, source: null },
              locale: 'en',
              search: async () => [],
              transport: {
                propose: fixture.propose,
                read: async () => ({ ok: false as const, reason: 'unavailable' as const }),
              },
              review: fixture.review,
            }) as ReactNode,
          ) as ReactNode,
        ),
      ),
    );
    expect(host.textContent).toContain(m.people_biography_title());
    expect(host.textContent).toContain(m.people_occupations_title());
    expect(host.textContent).toContain(m.people_languages_title());
    expect(host.textContent).toContain(m.people_biography_unsupported());
    expect(host.textContent).toContain('Director');
    const authored = [...host.querySelectorAll('a')].find((link) => link.getAttribute('href')?.includes('/authored'));
    expect(authored?.getAttribute('href')).toContain('property=schema%3Aabstract');
    expect(authored?.getAttribute('href')).toContain('context=');
    const via = new URL(authored!.href).searchParams.get('via')!;
    expect(personBiographyReturn(new URL(via, authored!.href).hash)).toMatchObject({
      context: fixture.person.subject.context,
      field: 'schema:abstract',
      window: 'biography',
    });
    const target = [...host.querySelectorAll('a')].find((link) => link.textContent === 'Director');
    expect(target?.getAttribute('href')).toContain('context=');
    expect(target?.getAttribute('href')).toContain('via=');
    expect(target?.getAttribute('lang')).toBe('en');
    for (const related of [undefined, { labels: { en: 'Director' } }]) {
      const withheld = structuredClone(fixture.person);
      if (related) withheld.related[occupation] = related;
      else delete withheld.related[occupation];
      await act(async () =>
        root.render(
          h(
            CandidateReaderBoundary,
            {
              observed: { state: 'signed-in', subject: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10', csrfToken: 'token' },
              address: 'people-biography',
            },
            h(
              CatalogueCurrentReading,
              { visible: true, ready: true, revision: '2' },
              h(PeopleBiographyGroups, {
                read: { ok: true, public: withheld, release: fixture.release, source: null },
                locale: 'en',
                search: async () => [],
                transport: {
                  propose: fixture.propose,
                  read: async () => ({ ok: false as const, reason: 'unavailable' as const }),
                },
                review: fixture.review,
              }) as ReactNode,
            ) as ReactNode,
          ),
        ),
      );
      expect(host.textContent).toContain(m.people_biography_unreadable());
      expect([...host.querySelectorAll('a')].some((link) => link.textContent === 'Director')).toBe(false);
    }
  } finally {
    await act(async () => root.unmount());
    await window.happyDOM.abort();
    restoreDomGlobals();
  }
});
