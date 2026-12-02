import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { ScreenFactRows, screenPublicationYear } from '../src/features/catalogue/screen-overview-presentation';
import { PlainLink } from '../src/features/pages/shared';
import {
  anime,
  animeRelease,
  animeSeasons,
  animeStatement,
  animeSubjectMap,
} from '../src/kernel/fixtures/anime-showcase';

const publication = 'schema:datePublished';

test('Screen headline uses a unique admitted Gregorian year without exposing spoiler or unreleased statements', () => {
  const subject = structuredClone(animeSubjectMap.get(anime.id)!);
  expect(screenPublicationYear(subject, animeRelease, 'en')).toBe(2023);
  expect(screenPublicationYear(animeSeasons[2]!, animeRelease, 'en')).toBeUndefined();
  expect(screenPublicationYear(subject, undefined, 'en')).toBeUndefined();

  const later = animeStatement(publication, {
    calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
    precision: 10,
    time: '+2024-03-00T00:00:00Z',
  });
  subject.statements[publication]!.push(later);
  expect(screenPublicationYear(subject, animeRelease, 'en')).toBeUndefined();
  later.rank = 'preferred';
  expect(screenPublicationYear(subject, animeRelease, 'en')).toBe(2024);
  later.qualifiers = [
    {
      property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
      value: { type: 'value', content: { amount: '+2', unit: '1' } },
    },
  ];
  expect(screenPublicationYear(subject, animeRelease, 'en')).toBe(2023);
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
      link={PlainLink}
      slot="facts"
    />,
  );
  expect(markup).toContain('href="/en/subjects/director-a">Aoi</a><a href="/en/subjects/director-b">Yui</a>');
  expect(markup).toContain('href="/en/subjects/film/credits?realm=realm"');
  expect(markup).toContain(m.subject_view_all({ label: 'Director' }, { locale: 'en' }));
  expect(markup).not.toContain(m.subject_view_all({ label: 'Language' }, { locale: 'en' }));
  expect(markup.match(/lucide-chevron-right/g)).toHaveLength(1);
});
