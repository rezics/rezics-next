import type { KernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { softwareOverviewReading } from '../src/features/catalogue/software-overview/model';
import { SoftwareOverview, SoftwareProjectAction } from '../src/features/catalogue/software-overview/view';
import { projectSubjectGallery } from '../src/features/catalogue/subject-gallery/model';
import {
  projectSoftwareFacts,
  projectSoftwareReleaseHistory,
  readSoftwareCurrentRelease,
} from '../src/features/catalogue/software-releases/model';
import { defaultReader } from '../src/subject/reader';
import { subjectBody } from '../src/features/pages/subject-read';
import {
  fieldnotes,
  fieldnotesCurrent,
  fieldnotesExcerpt,
  fieldnotesExternalLinks,
  fieldnotesFile,
  fieldnotesIdentity,
  fieldnotesIllustration,
  fieldnotesNotes,
  fieldnotesPlatform,
  fieldnotesWebsite,
  paperClock,
  softwareShowcasePage,
} from '../src/kernel/fake/software-showcase';
import { spoilerLevel } from '../src/features/pages/shared';

test('the application projects three screenshots, the exact current edition and five independent links', async () => {
  const page = softwareShowcasePage(fieldnotes);
  const read = subjectBody(page)!;
  const definitions = page.catalogue!.definitions!;
  const response = subjectBody(softwareShowcasePage(fieldnotesCurrent))!;
  const client = {
    subjects: ({ id }: { id: string }) => ({
      get: async ({ query }: { query: { context: string; language: string } }) => {
        expect(id).toBe(fieldnotesCurrent.id);
        expect(query).toEqual({ context: read.subject.context, language: 'en' });
        return { status: 200, data: response };
      },
    }),
  } as unknown as KernelClient;
  const softwareCurrent = await readSoftwareCurrentRelease(
    client,
    { ...read, account: null, summary: null },
    definitions,
    'en',
  );
  const reading = softwareOverviewReading({ ...page, softwareCurrent }, read, 'en')!;
  expect(reading.quickFacts[0]?.value).toBe('2.4.0');
  expect(reading.quickFacts[1]?.dateTime).toBe(fieldnotesCurrent.date);
  expect(reading.quickFacts[2]?.value).toBe('MPL-2.0');
  const historyPage = softwareShowcasePage(fieldnotes, 'en', 'releases');
  const historyRead = Object.values(historyPage.reads).find(({ body }) => body && 'links' in (body as object));
  const history = projectSoftwareReleaseHistory(historyRead?.body, {
    definitions,
    application: fieldnotes.id,
    limit: 12,
  });
  expect(history.state).toBe('ready');
  if (history.state === 'ready')
    expect(history.rows.map(({ release }) => release.label)).toEqual([
      fieldnotesCurrent.label,
      'Fieldnotes Ridge Walk',
    ]);
  expect(page.views).toEqual(expect.arrayContaining(['gallery', 'credits', 'releases', 'details']));
  expect(page.template).toMatchObject({ scope: 'type', key: 'schema:SoftwareApplication' });
  expect(reading.title.text).toBe(fieldnotes.label);
  expect(reading.description.text).toContain(fieldnotesExcerpt);
  expect(reading.website).toBe(fieldnotesWebsite);
  expect(reading.artwork.statements).toEqual([]);
  expect(
    projectSubjectGallery({ subject: read.subject, definitions, reader: defaultReader, locale: 'en' }).filter(
      ({ kind }) => kind === 'image',
    ),
  ).toHaveLength(3);
  expect(
    reading.links.flatMap(({ statements }) => statements.map(({ value }) => value.type === 'value' && value.content)),
  ).toEqual(fieldnotesExternalLinks);
  const html = renderToStaticMarkup(
    <>
      <SoftwareProjectAction reading={reading} locale="en" />
      <SoftwareOverview reading={reading} related={read.related} locale="en">
        <h2>About</h2>
      </SoftwareOverview>
    </>,
  );
  expect(html).toContain(`href="${fieldnotesWebsite}"`);
  expect(html).toContain(`href="${fieldnotesIdentity}"`);
  expect(html.match(new RegExp(fieldnotesWebsite, 'g'))).toHaveLength(1);
  expect(html).toContain('November 19, 2026');
  expect(html).toContain('Show artwork');
  expect(html).not.toContain(`src="/media/${fieldnotesIllustration}`);
  expect(html.indexOf('data-slot="gallery"')).toBeLessThan(html.indexOf('About'));
  expect(html).not.toContain('Fieldnotes desktop walkthrough');
  expect(html.indexOf('About')).toBeLessThan(html.indexOf('Links'));
  expect(html).not.toContain('Install');
});

test('release destinations require the admitted field, type and disclosed identity on this release', () => {
  const page = softwareShowcasePage(fieldnotesCurrent);
  const read = subjectBody(page)!;
  const definitions = page.catalogue!.definitions!;
  const links = () => projectSoftwareFacts(read, definitions, 'en')!.links;
  expect(links().map((group) => group.targets.map((target) => target.id))).toEqual([
    [fieldnotesNotes.id],
    [fieldnotesPlatform.id],
    [fieldnotesFile.id],
  ]);
  read.related[fieldnotesFile.id] = { ...read.related[fieldnotesFile.id]!, redirect: fieldnotesNotes.id };
  delete read.related[fieldnotesNotes.id];
  read.related[fieldnotesPlatform.id] = { ...read.related[fieldnotesPlatform.id]!, type: fieldnotesFile.type };
  expect(links().every((group) => group.partial && !group.targets.length)).toBe(true);
  const changed = { ...definitions, properties: { ...definitions.properties } };
  delete changed.properties['rezics:hasFile'];
  expect(projectSoftwareFacts(read, changed, 'en')!.links.map((group) => group.property)).toEqual([
    'rezics:releaseNotes',
    'rezics:distributedOn',
  ]);
});

test('a sparse subject stays eligible without creating empty sections or a website action', () => {
  const page = softwareShowcasePage(paperClock);
  const read = subjectBody(page)!;
  const reading = softwareOverviewReading(page, read, 'en')!;
  expect(reading.title.text).toBe(paperClock.label);
  expect(reading.description.text).toBe('');
  expect(reading.website).toBeUndefined();
  expect(reading.links).toEqual([]);
  expect(reading.artwork.statements).toEqual([]);
  const html = renderToStaticMarkup(
    <>
      <SoftwareProjectAction reading={reading} locale="en" />
      <SoftwareOverview reading={reading} related={read.related} locale="en" />
    </>,
  );
  expect(html).not.toContain('<section');
  expect(html).not.toContain('href=');
});

test('links follow the public rank and spoiler projection, and ambiguous websites remain independent values', () => {
  const page = softwareShowcasePage(fieldnotes);
  const read = subjectBody(page)!;
  const website = read.subject.statements['schema:url']![0]!;
  const alternative = {
    ...website,
    id: '0193e100-0000-7000-8000-000000000030',
    value: { type: 'value', content: 'https://downloads.example/fieldnotes' },
  };
  const spoilered = {
    ...website,
    id: '0193e100-0000-7000-8000-000000000031',
    qualifiers: [
      {
        property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
        value: { type: 'value', content: { amount: '+1' } },
      },
    ],
    value: { type: 'value', content: 'https://spoilers.example/fieldnotes' },
  };
  const [cover] = read.subject.statements['schema:image']!;
  const [image] = read.subject.statements['rezics:galleryImage']!;
  read.subject.statements['schema:image'] = [
    cover!,
    {
      ...image!,
      property: cover!.property,
      qualifiers: spoilered.qualifiers,
    },
  ];
  delete read.subject.statements['rezics:galleryImage'];
  read.subject.statements['schema:url'] = [website, alternative, spoilered];
  const reading = softwareOverviewReading(page, read, 'en')!;
  expect(reading.website).toBeUndefined();
  expect(reading.links[0]?.statements.map((row) => row.value.content)).toEqual([
    fieldnotesWebsite,
    alternative.value.content,
  ]);
  expect(reading.artwork.statements.map(spoilerLevel)).toEqual([1]);
  const html = renderToStaticMarkup(<SoftwareOverview reading={reading} related={read.related} locale="en" />);
  expect(html).toContain('Show spoiler');
  expect(html).not.toContain('Show artwork');
  expect(html).not.toContain(spoilered.value.content);
  expect(html).toContain(`href="${alternative.value.content}"`);

  read.subject.statements['schema:url'] = [{ ...website, value: { type: 'value', content: 'javascript:alert(1)' } }];
  const rejected = softwareOverviewReading(page, read, 'en')!;
  expect(rejected.website).toBeUndefined();
  expect(
    renderToStaticMarkup(<SoftwareOverview reading={rejected} related={read.related} locale="en" />),
  ).not.toContain('href="javascript:');
});

test('the software projection excludes account, game and game release identities', () => {
  const page = softwareShowcasePage(fieldnotes);
  const read = subjectBody(page)!;
  expect(
    softwareOverviewReading({ ...page, account: { id: paperClock.id, handle: 'agent' } }, read, 'en'),
  ).toBeUndefined();
  for (const type of ['schema:VideoGame', 'wd:Q20631656', 'wd:Q209163']) {
    expect(softwareOverviewReading(page, { ...read, subject: { ...read.subject, type } }, 'en')).toBeUndefined();
  }
  expect(softwareOverviewReading(page, read, 'ja')?.title.text).toBe('野帳ノート');
});
