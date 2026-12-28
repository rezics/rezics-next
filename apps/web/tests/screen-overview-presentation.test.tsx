import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { ScreenFactRows } from '../src/features/catalogue/screen-overview-presentation';
import { WorkPublicationProvider, SubjectWorkPublication } from '../src/features/pages/work-publication';
import type { SubjectPageData } from '../src/features/pages/page-model';
import { animeRelease, animeSeasons, animeStatement } from '../src/kernel/fixtures/anime-showcase';
import { defaultReader } from '../src/subject/reader';
import type { Subject } from '../src/subject/read-contract';

const publication = 'schema:datePublished';

function headline(subject: Subject, digest = subject.release) {
  const page: SubjectPageData = {
    subject: subject.id,
    profile: '',
    template: { scope: 'type', key: subject.type },
    document: { root: { props: {} }, content: [] },
    reads: {},
    catalogue: { state: 'released', type: subject.type, digest, definitions: animeRelease },
  };
  return renderToStaticMarkup(
    <WorkPublicationProvider subject={subject} page={page} locale="en" reader={defaultReader}>
      <SubjectWorkPublication typeLabel={undefined} />
    </WorkPublicationProvider>,
  );
}

test('the publication line preserves native precision and excludes unreleased, ambiguous or spoiler dates', () => {
  const subject = structuredClone(animeSeasons[0]!);
  expect(headline(subject)).toContain('April 2023');
  expect(headline(animeSeasons[2]!)).toBe('');
  expect(headline(subject, 'stale')).toBe('');

  const later = animeStatement(publication, {
    calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
    precision: 10,
    time: '+2024-03-00T00:00:00Z',
  });
  subject.statements[publication]!.push(later);
  expect(headline(subject)).not.toContain('<time');
  later.rank = 'preferred';
  expect(headline(subject)).toContain('March 2024');
  later.qualifiers = [
    {
      property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
      value: { type: 'value', content: { amount: '+2', unit: '1' } },
    },
  ];
  expect(headline(subject)).toContain('April 2023');
});

test('a manga series advertises only exact chapter quantities, never its volume count or a bounded estimate', () => {
  const property = 'wdt:P2635';
  const subject: Subject = { ...animeSeasons[0]!, type: 'schema:ComicSeries', statements: {} };
  const chapters = { amount: '+96', unit: 'http://www.wikidata.org/entity/Q1980247' };
  subject.statements[property] = [animeStatement(property, chapters)];
  expect(headline(subject)).toContain('96 chapters');
  subject.statements[property] = [
    animeStatement(property, { amount: '+8', unit: 'http://www.wikidata.org/entity/Q1238720' }),
  ];
  expect(headline(subject)).toBe('');
  subject.statements[property] = [animeStatement(property, { ...chapters, lowerBound: '+90' })];
  expect(headline(subject)).toBe('');
});

test('Screen fact rows preserve separate value links and use a chevron only for the supplied full destination', () => {
  const director = { property: 'schema:director', label: { text: 'director', lang: 'en' }, values: [] };
  const field = { property: 'schema:inLanguage', label: { text: 'language', lang: 'en' }, values: [] };
  const markup = renderToStaticMarkup(
    <ScreenFactRows
      fields={[
        {
          field: director,
          href: '/en/subjects/film/credits?realm=realm',
          value: (
            <>
              <a href="/en/subjects/director-a">Aoi</a>
              <a href="/en/subjects/director-b">Yui</a>
            </>
          ),
        },
        { field, value: 'Japanese' },
      ]}
      locale="en"
      slot="facts"
    />,
  );
  expect(markup).toContain('href="/en/subjects/director-a">Aoi</a><a href="/en/subjects/director-b">Yui</a>');
  expect(markup).toContain('href="/en/subjects/film/credits?realm=realm"');
  expect(markup).toContain(m.subject_view_all({ label: 'Director' }, { locale: 'en' }));
  expect(markup).not.toContain(m.subject_view_all({ label: 'Language' }, { locale: 'en' }));
  expect(markup.match(/lucide-chevron-right/g)).toHaveLength(1);
});
