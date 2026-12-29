import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { subjectPageJsonLd, type SubjectPageData } from '../src/features/pages/subject-page-summary';
import { subjectBody } from '../src/features/pages/subject-read';
import { gameShowcasePage } from '../src/kernel/fake/game-showcase';
import { gameId, gameSnak, gameStatement } from '../src/kernel/fixtures/game-showcase';

const trailer = gameId(930);
const gallery = 'rezics:galleryVideo';
const concealed = gameSnak('rezics:spoilerLevel', { amount: '+2', unit: '1' });

function metadata(page: SubjectPageData) {
  return JSON.parse(subjectPageJsonLd(page, 'en')!)['@graph'][0];
}

test('the game publishes both visible placements of the standalone trailer in gallery order', () => {
  const work = gameShowcasePage(trailer);
  const { subject } = subjectBody(work)!;
  subject.labels = { en: 'Harbour Lights · Été' };
  const grant = 'https://rezics.com/media/video/play/private?token=temporary';
  const unit = 'http://www.wikidata.org/entity/Q11574';
  subject.statements = {
    ...subject.statements,
    'schema:duration': [
      gameStatement('schema:duration', { amount: '+123', unit }),
      gameStatement('schema:duration', { amount: '+999', unit }, [concealed]),
    ],
    'schema:contentUrl': [gameStatement('schema:contentUrl', grant)],
    'schema:sameAs': [
      gameStatement('schema:sameAs', grant),
      gameStatement('schema:sameAs', 'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?start=12'),
      gameStatement('schema:sameAs', 'https://north-quay.example/harbour-lights/trailer'),
      gameStatement('schema:sameAs', 'https://catalogue.example/works/930'),
    ],
  };
  const video = metadata(work);
  const identity = {
    '@type': 'VideoObject',
    '@id': 'https://rezics.com/id/' + trailer,
    name: subject.labels.en,
    url: 'https://rezics.com/en/subjects/' + trailer + '/harbour-lights-%C3%A9t%C3%A9',
  };
  expect(video).toMatchObject({ ...identity, duration: 'PT123S', sameAs: 'https://catalogue.example/works/930' });
  expect(JSON.stringify(video)).not.toMatch(/temporary|youtube|north-quay\.example/);

  const page = gameShowcasePage();
  delete page.context;
  page.viewer = { state: 'anonymous', context: PAGE_GLOBAL_CONTEXT, actions: { statementPropose: 'denied' } };
  const { subject: host, related } = subjectBody(page)!;
  related[trailer] = { ...related[trailer]!, labels: subject.labels };
  const placement = (position: string, text: string) =>
    gameStatement(gallery, trailer, [
      gameSnak('schema:position', position),
      gameSnak('rezics:galleryCaption', { language: 'en', text }),
      gameSnak('rezics:galleryCredit', 'Studio ' + position),
    ]);
  host.statements = {
    [gallery]: [placement('3', 'Encore'), gameStatement(gallery, gameId(934), [concealed]), placement('1', 'Premiere')],
  };
  expect(metadata(page).video).toEqual([
    { ...identity, caption: 'Premiere', creditText: 'Studio 1' },
    { ...identity, caption: 'Encore', creditText: 'Studio 3' },
  ]);
});

test('Realm fallback, reader-bound and stale reads cannot publish a video or its placements', () => {
  for (const page of [gameShowcasePage(), gameShowcasePage(trailer)]) {
    const account = gameId(123);
    const viewer = {
      state: 'account',
      account,
      context: PAGE_GLOBAL_CONTEXT,
      actions: { statementPropose: 'allowed' },
    } as const;
    for (const bound of [
      { ...page, requestedRealm: gameId(124) },
      {
        ...page,
        context: { id: gameId(125), population: { kind: 'realm', id: gameId(124), title: 'Members' } } as const,
      },
      { ...page, requestedReader: account },
      { ...page, viewer },
      { ...page, catalogue: { ...page.catalogue!, digest: 'superseded' } },
    ]) {
      if (page.subject === trailer) expect(subjectPageJsonLd(bound, 'en')).toBeUndefined();
      else expect(metadata(bound)).not.toHaveProperty('video');
    }
  }
});
