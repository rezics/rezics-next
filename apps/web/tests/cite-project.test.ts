import { expect, test } from 'bun:test';
import { checkRows, openProject, projectFile, type Row } from '../src/features/catalogue/cite/project';
import { currentEditions, openBibliography } from '../src/features/catalogue/cite/intake';
import { formatBiblatex, pandocCitation } from '../src/features/catalogue/cite/biblatex';
import { chicagoNote } from '../src/features/catalogue/cite/chicago';
import { comparePassages } from '../src/features/catalogue/cite/history';
import { formatBibliography, formatCsl } from '../src/features/catalogue/cite/format';
import { projectSource, type Source } from '../src/features/catalogue/cite/source';
import { literaryDirection } from '../src/stories/support/literary-reader-examples';
import {
  bookId,
  bookShowcaseDefinitions,
  bookStatement,
  bookSubjectRead,
  bookTranslator,
} from '../src/kernel/fixtures/book-showcase';
import { defaultReader } from '../src/subject/reader';
import { GREGORIAN_CALENDAR } from '../src/subject/time-presentation';

const id = '0193b000-0000-7000-8000-000000000102';
const source: Source = {
  id,
  title: 'First printing',
  type: 'Edition',
  subjectType: 'bf:Instance',
  revision: 4,
  path: `/en/subjects/${id}`,
  sourcesHref: `/en/subjects/${id}/first-printing/sources`,
  details: 'Translator — Previous credit',
  missing: [],
  evidence: [],
};
const locations: Row[] = ['p. 10', 'p. 45'].map((location) => ({ id, revision: source.revision, location, source }));

test('two locations share one current disclosure, including same-revision withdrawal and identity mismatch', async () => {
  const reads: string[] = [];
  const fresh = await checkRows(
    locations,
    async (expected) => {
      reads.push(expected);
      return { ...source, details: '' };
    },
    new AbortController().signal,
  );
  expect(reads).toEqual([id]);
  expect(fresh.map((row) => [row.location, row.review, row.source?.details])).toEqual([
    ['p. 10', true, ''],
    ['p. 45', true, ''],
  ]);
  const reopened = await openProject(new File([projectFile(fresh, false)], 'review.json'));
  const rechecked = await checkRows(reopened.citations, async () => source, new AbortController().signal);
  expect(rechecked.map((row) => row.review)).toEqual([true, true]);
  const missing = await checkRows(
    fresh,
    async () => ({ ...source, id: '0193b000-0000-7000-8000-000000000103' }),
    new AbortController().signal,
  );
  expect(missing).toEqual(locations.map(({ location }) => ({ id, revision: 4, location, review: true })));
});

test('a project can carry locators but cannot supply bibliography text or introduce duplicate positions', async () => {
  const file = (data: string) => new File([data], 'references.json');
  const saved = await openProject(file(projectFile(locations, true)));
  expect(saved.citations).toEqual([
    { id, revision: 4, location: 'p. 10' },
    { id, revision: 4, location: 'p. 45' },
  ]);
  const injected = { ...saved, citations: [{ ...saved.citations[0], source }] };
  await expect(openProject(file(JSON.stringify(injected)))).rejects.toThrow();
  await expect(openProject(file(projectFile([locations[0]!, locations[0]!], false)))).rejects.toThrow();
});

test('a second ISBN hit changing edition cannot silently promote the first file candidate', async () => {
  const other = bookId(103);
  const isbn = '9784991000027';
  const book = { type: 'book', title: 'Shared title', id: other, ISBN: '978-4-9910000-2-7' };
  const input = [
    { ...book, type: 'chapter', page: '10-45' },
    { ...book, author: [{ literal: 'Group' }, { family: 'Lee', given: 'Kai', suffix: 'Jr.' }] },
  ];
  const { items } = await openBibliography(new File([JSON.stringify(input)], 'items.json'));
  expect(items[0]?.isbn).toBeUndefined();
  expect(items[1]).toMatchObject({ position: 2, isbn, unsupportedNames: true });
  expect(items[1]?.authors).toBeUndefined();

  const result = await currentEditions(
    items[1]!.isbn!,
    async () => ({
      kind: 'ready',
      items: [id, other].map((id) => ({
        id,
        isbn,
        title: book.title,
        types: ['bf:Instance'],
        typeLabel: 'Edition',
        cover: null,
      })),
    }),
    async (current) => ({ ...source, id: current, isbn: current === id ? isbn : '9784991000034' }),
    new AbortController().signal,
  );
  expect(result).toBe('unavailable');
});

test('RIS keeps book roles and conflicting numbers separate across complete records', async () => {
  const file = (text: string) => new File([text.replaceAll('\n', '\r\n')], 'books.ris');
  const book = 'T1  - One\n      title\nSN  - 9784991000027\nAU  - Li, Jin\n';
  const text = [
    'TY  - CHAP\n' + book + 'ER  -',
    'TY  - EDBOOK\n' + book + 'ER  -',
    'TY  - BOOK\n' + book + 'SN  - 9784991000034\nER  -',
    'TY  - EBOOK\n' +
      book +
      'SN  - ISBN: 978-4-9910000-2-7\nAU  - Archive Group\nA3  - Other\nPY  - 2019\nET  - 2\nER  -',
  ].join('\n');
  const { items } = await openBibliography(file(text));
  expect(items.map((item) => item.isbn)).toEqual([undefined, '9784991000027', undefined, '9784991000027']);
  expect(items[1]?.authors).toBeUndefined();
  expect(items[1]?.ris?.editors).toBe('Li, Jin');
  expect(items[3]).toMatchObject({
    title: 'One title',
    authors: [{ family: 'Li', given: 'Jin' }, { literal: 'Archive Group' }],
    publication: '2019',
    edition: '2',
  });
  await expect(openBibliography(file(text.replace('ER  -', '')))).rejects.toThrow();
});

test('CSL keeps one item per checked ID and separates literal roles, dates and private locations', async () => {
  const { subject, related } = bookSubjectRead(id);
  const options = {
    related,
    digest: bookShowcaseDefinitions.digest,
    definitions: bookShowcaseDefinitions.release,
    reader: defaultReader,
    locale: 'en',
    directions: ['schema:translator', 'schema:publisher', 'schema:byArtist'].map((p) =>
      literaryDirection(p, 'forward'),
    ),
  };
  const edition = projectSource({ ...options, subject })!;
  const recording = projectSource({
    ...options,
    subject: {
      ...subject,
      id: bookId(881),
      type: 'schema:MusicRecording',
      statements: {
        'schema:byArtist': [bookStatement('schema:byArtist', bookTranslator.id)],
        'schema:datePublished': [
          bookStatement('schema:datePublished', {
            time: '+2021-00-00T00:00:00Z',
            precision: 9,
            calendarmodel: GREGORIAN_CALENDAR,
          }),
        ],
      },
    },
  })!;
  const cite = (source: Source, location: string) => ({ id: source.id, revision: source.revision, source, location });
  const rows = [cite(edition, 'private p. 3'), cite(recording, 'private 01:25'), cite(edition, 'private p. 7')];
  const origin = 'https://example.org';
  const preview = formatBibliography(rows, 'en', origin, true)!;
  const file = formatCsl(preview.sources, origin).text!;
  expect(preview.text).toContain('private p. 7');
  expect(file).not.toContain('private');
  const items = JSON.parse(file);
  expect(items).toHaveLength(2);
  expect(items[0]).toMatchObject({
    type: 'book',
    id,
    translator: [{ literal: bookTranslator.label }],
    ISBN: '9784991000027',
    'number-of-pages': '352',
  });
  expect(items[1]).toMatchObject({
    type: 'song',
    id: recording.id,
    performer: [{ literal: bookTranslator.label }],
    issued: { 'date-parts': [[2021]] },
  });
  for (const item of items) expect(item).not.toHaveProperty('author');

  // Withdrawing a page count changes no plain text and still invalidates both occurrences.
  const fewer = projectSource({
    ...options,
    subject: { ...subject, statements: { ...subject.statements, 'schema:numberOfPages': [] } },
  })!;
  expect(fewer.details).toBe(edition.details);
  const next = await checkRows(rows, async (key) => (key === id ? fewer : recording), new AbortController().signal);
  expect(next.map((row) => row.review)).toEqual([true, false, true]);
  expect(formatBibliography(next, 'en', origin, true)).toBeUndefined();
});

test('a pasted Pandoc key survives adding an indistinguishable printing ahead of two pages', () => {
  const { subject, related } = bookSubjectRead(id);
  const item = projectSource({
    subject,
    related,
    locale: 'en',
    reader: defaultReader,
    digest: bookShowcaseDefinitions.digest,
    definitions: bookShowcaseDefinitions.release,
    directions: [literaryDirection('schema:translator', 'forward')],
  })!;
  const origin = 'https://example.org';
  const edition = { ...item, title: '橋 & 50% { }' };
  const pages = locations.map((row) => ({ ...row, source: edition, revision: edition.revision }));
  const added = { ...edition, id: bookId(103), path: '/en/subjects/' + bookId(103) };
  const authors = [{ literal: 'River and Field' }, { literal: 'River and Field' }];
  const rows = [{ ...pages[0]!, id: added.id, source: added }, ...pages].map((row) => ({ ...row, authors }));
  const file = (list: Row[]) => formatBiblatex(formatBibliography(list, 'en', origin, false)!.sources, origin).text!;
  // An unchanged draft written against a previous release must still resolve.
  const key = 'rz3czn5mtagzgxo6qn5dwhjbb6';
  expect(file(pages)).toContain('@book{' + key + ',');
  expect(file(pages)).not.toContain('author =');
  const bib = file(rows);
  const entries = bib.split('@book{').slice(1);
  expect(entries).toHaveLength(2);
  expect(entries[0]).not.toStartWith(key + ',');
  expect(entries[1]).toStartWith(key + ',');
  expect(entries[1]).toContain(origin + item.path);
  expect(entries[1]).toContain('橋 \\& 50\\% \\{ \\}');
  expect(entries[1]).toContain('author = {{River and Field} and {River and Field}}');
  expect(bib).not.toContain('p. 45');
  expect(pandocCitation(id, 'p. 45')).toBe('[@' + key + ', p. 45]');
  expect(pandocCitation(id, ']; @other')).toBe('[@' + key + ', \\]\\; \\@other]');
});

test('in-text numbers follow first use across same-title editions and keep the matching evidence', () => {
  const second = {
    ...source,
    id: bookId(103),
    path: `/en/subjects/${bookId(103)}`,
    sourcesHref: `/en/subjects/${bookId(103)}/first-printing/sources`,
  };
  const other = { ...locations[0]!, id: second.id, source: second };
  const whole = { ...other, location: '' };
  const origin = 'https://example.org';
  const rows = [locations[0]!, other, locations[1]!, whole];
  const { markers, text } = formatBibliography(rows, 'en', origin, false)!.inline;
  expect(markers.map((marker) => marker.text)).toEqual(['[1, p. 10]', '[2, p. 10]', '[1, p. 45]', '[2]']);
  const references = text.split('\n\n');
  expect(references).toHaveLength(2);
  expect(references[0]).toContain(origin + source.sourcesHref);
  expect(references[1]).toContain(origin + second.sourcesHref);
  expect(text).not.toContain('p. 10');
  const reordered = formatBibliography([other, ...locations, whole], 'en', origin, true)!.inline;
  expect(reordered.markers[2]!.text).toBe('[2, p. 45]');
  expect(reordered.text.split('\n\n')[0]).toContain(origin + second.sourcesHref);
});

test('reader authors survive reopening once per ID and cannot override a newly disclosed catalogue author', async () => {
  const { subject, related } = bookSubjectRead(id);
  const book = projectSource({
    subject,
    related,
    locale: 'en',
    reader: defaultReader,
    digest: bookShowcaseDefinitions.digest,
    definitions: bookShowcaseDefinitions.release,
    directions: [literaryDirection('schema:translator', 'forward')],
  })!;
  if (book.csl?.type !== 'book') throw new Error('Expected a book');
  const authors = [{ literal: 'Delta Field Unit' }, { family: 'Díaz', given: 'Jo' }];
  const rows = locations.map((row) => ({ ...row, revision: book.revision, source: book, authors }));
  const saved = projectFile(rows, false);
  const file = (text: string) => new File([text], 'citations.rezics.json');
  expect(saved).not.toContain(bookTranslator.label);
  const reopened = await openProject(file(saved));
  expect(reopened.authors).toEqual([{ id, names: authors }]);
  const read = (source: Source) => checkRows(reopened.citations, async () => source, new AbortController().signal);
  const origin = 'https://example.org';
  const checked = formatBibliography(await read(book), 'en', origin, false)!;
  expect(checked.text.match(/Delta Field Unit/g)).toHaveLength(2);
  expect(checked.inline.text.match(/Delta Field Unit/g)).toHaveLength(1);
  expect(JSON.parse(formatCsl(checked.sources, origin).text!)).toMatchObject([
    {
      author: authors,
      translator: [{ literal: bookTranslator.label }],
      custom: { rezics: { readerFields: ['author'] } },
    },
  ]);
  expect(book.csl.author).toBeUndefined();
  const current = await read({ ...book, csl: { ...book.csl, author: [{ literal: 'Catalogue author' }] } });
  expect(current.map((row) => row.review)).toEqual([true, true]);
  expect(formatBibliography(current, 'en', origin, false)).toBeUndefined();
  for (const bad of [
    [{ id: bookId(103), names: authors }],
    [{ id, names: [{ family: 'Díaz', given: 'Jo', literal: 'Group' }] }],
    [{ id, names: [{ literal: '𠮷'.repeat(256) }] }],
  ]) {
    await expect(openProject(file(JSON.stringify({ ...JSON.parse(saved), authors: bad })))).rejects.toThrow();
  }
});

test('review reserves repeated passages before pairing a possible move and leaves ambiguous edits separate', () => {
  const first = { id, location: 'p. 10', revision: 4 };
  const second = { ...first, id: bookId(103) };
  const last = { ...first, location: 'p. 45' };
  const revised = { ...first, revision: 5, authors: [{ literal: 'River Office' }] };
  const moved = { ...revised, location: 'p. 46' };
  const before = [first, second, last];
  const { pairs, reassigned } = comparePassages(before, [second, moved, revised]);
  expect(reassigned).toEqual([
    { number: 1, before: id, after: second.id },
    { number: 2, before: second.id, after: id },
  ]);
  expect(pairs.map(({ before, after }) => [before?.marker.text, after?.marker.text])).toEqual([
    ['[1, p. 10]', '[2, p. 10]'],
    ['[2, p. 10]', '[1, p. 10]'],
    ['[1, p. 45]', '[2, p. 46]'],
  ]);
  expect(pairs[2]!.differences).toEqual(['number', 'location', 'revision', 'authors', 'position']);
  const uncertain = comparePassages(before, [{ ...first, location: '' }, second, moved]);
  expect(uncertain.pairs.map((pair) => pair.differences)).toEqual([['removed'], [], ['removed'], ['added'], ['added']]);
});

test('short book notes follow a usable earlier edition, even when a second printing could share the byline', () => {
  const { subject, related } = bookSubjectRead(id);
  const edition = projectSource({
    subject,
    related,
    locale: 'en',
    reader: defaultReader,
    digest: bookShowcaseDefinitions.digest,
    definitions: bookShowcaseDefinitions.release,
    directions: ['schema:translator', 'schema:publisher', 'schema:datePublished'].map((p) =>
      literaryDirection(p, 'forward'),
    ),
  })!;
  const authors = [{ given: 'Rin', family: 'Hayashi' }];
  const entry = { id, revision: edition.revision, source: edition, authors, location: 'pp. 125–127' };
  const project = (...rows: Row[]) => formatBibliography(rows, 'en', 'https://example.org', false)!;
  const invalidFirst = project({ ...entry, location: 'ch. II' }, entry);
  expect(chicagoNote(invalidFirst, 0).issue).toBe('pages');
  expect(chicagoNote(invalidFirst, 1)).toMatchObject({ first: 2, short: false, issue: undefined });
  const first = { ...entry, location: '10' };
  const single = project(first, entry);
  expect(chicagoNote(single, 0, { title: 'The Atlas' })).toMatchObject({
    text: 'Rin Hayashi, The Atlas, trans. Mara Chen (Lantern Quay Press, 2018), 10.',
  });
  expect(chicagoNote(single, 1, { title: 'Atlas' })).toMatchObject({ text: 'Hayashi, Atlas, 125–27.' });
  const other = { ...edition, id: bookId(103) };
  const both = project(
    first,
    { ...first, id: other.id, source: other, authors: [{ given: 'Kai', family: 'Hayashi' }] },
    entry,
  );
  expect(chicagoNote(both, 2)).toMatchObject({ ambiguous: true, short: false });

  // Different catalogue titles can still collide after a writer checks the printed wording.
  const alternate = { ...other, title: 'The Almanac of Tides' };
  const distinct = project(first, { ...first, id: alternate.id, source: alternate }, entry);
  const reviewed = new Map([[alternate.id, { full: { title: 'The Tides' } }]]);
  expect(chicagoNote(distinct, 2, { title: 'Tides' }, reviewed).issue).toBe('collision');
  expect(chicagoNote(distinct, 2, { title: 'Atlas' }, reviewed)).toMatchObject({ text: 'Hayashi, Atlas, 125–27.' });
  expect(chicagoNote(distinct, 2, { full: true }, reviewed)).toMatchObject({ title: edition.title });
});

test('equal times on different edits survive save, reread and exact export while only one work enters CSL', async () => {
  const videoSource: Source = { ...source, subjectType: 'schema:Episode', type: 'Episode', title: 'Harbour lights' };
  const rows = ['0193b000-0000-7000-8000-000000000103', '0193b000-0000-7000-8000-000000000104'].map((timelineId) => ({
    id,
    revision: source.revision,
    location: '',
    source: videoSource,
    video: { subjectId: id, timelineId, startMs: 0, endMs: 49001 },
  }));
  const reopen = (data: string) => openProject(new TextEncoder().encode(data));
  const bytes = projectFile(rows, true);
  const project = await reopen(bytes);
  expect(project.citations.map((row) => row.video)).toEqual(rows.map((row) => row.video));
  const reread = (value: Source) => checkRows(project.citations, async () => value, new AbortController().signal);
  const bibliography = formatBibliography(await reread(videoSource), 'en', 'https://example.org', true)!;
  expect(bibliography.sources).toHaveLength(1);
  expect(bibliography.text).toContain('00:00–00:49.001');
  for (const { video } of rows) expect(bibliography.text).toContain('timelineId=' + video.timelineId);
  expect(bibliography.inline.markers[0]!.text).not.toBe(bibliography.inline.markers[1]!.text);
  expect((await reread(source)).every((row) => row.review && !row.source)).toBe(true);
  const injected = JSON.parse(bytes);
  injected.citations[0].video.subjectId = rows[1]!.video.timelineId;
  await expect(reopen(JSON.stringify(injected))).rejects.toThrow();
  injected.citations[0].video = { ...rows[0]!.video, grant: 'forged' };
  await expect(reopen(JSON.stringify(injected))).rejects.toThrow();
  expect(() => projectFile(injected.citations, false)).toThrow();
});
