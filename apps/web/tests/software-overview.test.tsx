import type { KernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { softwareOverviewReading } from '../src/features/catalogue/software-overview/model';
import { SoftwareOverview, SoftwareProjectAction } from '../src/features/catalogue/software-overview/view';
import { projectSubjectGallery } from '../src/features/catalogue/subject-gallery/model';
import {
  fileStream,
  fileWindow,
  pairedRelease,
  technicalFacts,
} from '../src/features/catalogue/software-releases/file-model';
import { releaseFileScope } from '../src/features/catalogue/software-releases/file-scope';
import {
  projectSoftwareFacts,
  projectSoftwareReleaseHistory,
  readSoftwareCurrentRelease,
  releaseOfSoftware,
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
  prepareSoftwareShowcase,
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
  expect(html).toContain('Fieldnotes desktop walkthrough');
  expect(html).not.toContain('<iframe');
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

test('an omitted total keeps empty software streams discoverable without inventing a file or a read error', () => {
  const page = softwareShowcasePage(fieldnotesCurrent);
  const read = subjectBody(page)!;
  const definitions = page.catalogue!.definitions!;
  delete read.subject.statements['rezics:hasFile'];
  delete read.subject.statements['rezics:releaseNotes'];
  read.subject.relationCounts = { 'rezics:releaseNotes': 0 };
  const projection = projectSoftwareFacts(read, definitions, 'en')!;
  expect(
    projection.links.map(({ property, targets, partial, browse }) => [property, targets.length, partial, browse]),
  ).toEqual([
    ['rezics:distributedOn', 1, false, true],
    ['rezics:hasFile', 0, false, true],
  ]);
  const app = softwareShowcasePage(fieldnotes);
  const application = releaseFileScope(app, subjectBody(app), defaultReader, 'application')!;
  const choice = { id: fieldnotesCurrent.id, membership: read.subject.statements[releaseOfSoftware]![0]!.id };
  expect(pairedRelease(page, { application, choice, locale: 'en' })?.files).toBe(true);
  read.subject.relationCounts['rezics:hasFile'] = 0;
  expect(pairedRelease(page, { application, choice, locale: 'en' })?.files).toBe(false);
});

test('a store keeps its market slots and each release association keeps its own references', () => {
  const restore = prepareSoftwareShowcase({ fileChoices: true });
  try {
    const page = softwareShowcasePage(fieldnotesCurrent);
    const read = subjectBody(page)!;
    const project = () => projectSoftwareFacts(read, page.catalogue!.definitions!, 'en')!.links;
    const stores = () => project().find((group) => group.property === 'rezics:distributedOn')!.targets;
    expect(stores().map((row) => row.listing?.map((part) => part.value.text))).toEqual([
      ['Canada', 'English', 'FN-240'],
      ['France', 'French', 'FN-240-preview'],
    ]);
    const property = 'rezics:distributedOn';
    const scope = releaseFileScope(page, read, defaultReader)!;
    const stream = {
      key: 'out:' + property,
      property,
      direction: 'out',
      group: 'relations',
      label: 'Platforms',
      forwardLabel: 'Platforms',
      language: 'en',
    } as const;
    const relations = read.subject.statements[property]!.map((statement) => ({
      statement,
      target: fieldnotesPlatform.id,
      summary: {
        id: fieldnotesPlatform.id,
        type: fieldnotesPlatform.type,
        label: { language: 'en', value: fieldnotesPlatform.label },
      },
      related: read.related,
    }));
    const visit: Parameters<typeof fileWindow>[1] = {
      ok: true,
      id: scope.id,
      release: scope.release,
      streams: [stream],
      sections: {
        relations: {
          stream,
          section: {
            ok: true,
            read: { kind: 'relations', property, id: scope.id, context: scope.context.id, limit: 12 },
            body: { relations, next: 'later' },
          },
        },
      },
    };
    const result = fileWindow(scope, visit, undefined, {
      property,
      definitions: page.catalogue!.definitions!,
      locale: 'en',
    });
    expect(result?.targets.map((row) => row.listing)).toEqual(stores().map((row) => row.listing));
    expect(result?.next).toBe(true);
    const files = project().find((group) => group.property === 'rezics:hasFile')!.targets;
    expect(files.filter((row) => row.label === fieldnotesFile.label).map((row) => row.evidence[0]?.id)).toEqual(
      read.subject.statements['rezics:hasFile']!.slice(0, 2).map((row) => row.id),
    );
    const listing = read.subject.statements['rezics:distributedOn']![0]!;
    listing.qualifiers.push(listing.qualifiers[2]!);
    expect(stores().map((row) => row.listing?.map((part) => part.value.text))).toEqual([
      ['Canada', 'English'],
      ['France', 'French', 'FN-240-preview'],
    ]);
  } finally {
    restore();
  }
});

test('a release in the comparison must still belong to the exact application through the chosen statement', () => {
  const app = softwareShowcasePage(fieldnotes);
  const application = releaseFileScope(app, subjectBody(app), defaultReader, 'application')!;
  const page = softwareShowcasePage(fieldnotesCurrent);
  const membership = subjectBody(page)!.subject.statements[releaseOfSoftware]![0]!.id;
  const choice = { id: fieldnotesCurrent.id, membership };
  const input = { application, choice, locale: 'en' };
  expect(pairedRelease(page, input)?.scope.id).toBe(choice.id);
  expect(pairedRelease(page, { ...input, choice: { ...choice, membership: fieldnotesFile.id } })).toBeUndefined();
  expect(pairedRelease(page, { ...input, application: { ...application, id: paperClock.id } })).toBeUndefined();
  expect(pairedRelease(page, { ...input, realm: fieldnotes.id })).toBeUndefined();
  expect(
    pairedRelease(page, { ...input, application: { ...application, requestedReader: fieldnotes.id } }),
  ).toBeUndefined();
});

test('plain Global file comparison binds each native read without a top-level Context selection', () => {
  const page = softwareShowcasePage(fieldnotesCurrent);
  delete page.context;
  const reading = subjectBody(page)!;
  const scope = releaseFileScope(page, reading, defaultReader)!;
  const file = softwareShowcasePage(fieldnotesFile);
  delete file.context;
  const property = 'rezics:hasFile';
  const stream = {
    key: fileStream,
    property,
    direction: 'out',
    group: 'relations',
    label: 'Files',
    forwardLabel: 'Files',
    language: 'en',
  } as const;
  const row = {
    statement: reading.subject.statements[property]![0]!,
    target: fieldnotesFile.id,
    summary: {
      id: fieldnotesFile.id,
      type: fieldnotesFile.type,
      label: { value: fieldnotesFile.label, language: 'en' },
      description: { language: 'und', value: 'Linux x64 · glibc 2.34+' },
    },
  };
  const compare = (context: string, realm?: string) =>
    fileWindow(
      scope,
      {
        ok: true,
        id: scope.id,
        release: scope.release,
        streams: [stream],
        sections: {
          relations: {
            stream,
            section: {
              ok: true,
              body: { relations: [row], next: null },
              read: { kind: 'relations', property, id: scope.id, context, limit: 12 },
            },
          },
        },
      },
      realm,
    );
  const global = reading.subject.context;
  expect(compare(global)?.targets[0]?.description).toEqual({ lang: 'und', text: row.summary.description.value });
  expect(technicalFacts(scope, fieldnotesFile.id, file, 'en')?.facts[1]?.values).toEqual(['12,582,912 bytes']);
  expect(compare(paperClock.id)).toBeUndefined();
  expect(compare(global, paperClock.id)).toBeUndefined();
  expect(releaseFileScope({ ...page, requestedRealm: paperClock.id }, reading, defaultReader)).toBeUndefined();
  subjectBody(file)!.subject.context = paperClock.id;
  expect(technicalFacts(scope, fieldnotesFile.id, file, 'en')).toBeUndefined();
  reading.subject.context = paperClock.id;
  expect(releaseFileScope(page, reading, defaultReader)).toBeUndefined();
});

test('an unreadable first file window keeps the next page and never borrows a redirect survivor', () => {
  const page = softwareShowcasePage(fieldnotesCurrent);
  const reading = subjectBody(page)!;
  const scope = releaseFileScope(page, reading, defaultReader)!;
  const property = 'rezics:hasFile';
  const row = {
    statement: reading.subject.statements[property]![0]!,
    target: fieldnotesFile.id,
    summary: { id: paperClock.id, type: fieldnotesFile.type, label: { value: fieldnotesFile.label, language: 'en' } },
    related: { [fieldnotesFile.id]: { id: paperClock.id, redirect: paperClock.id } },
  };
  const stream = {
    key: fileStream,
    property,
    direction: 'out',
    group: 'relations',
    label: 'Files',
    forwardLabel: 'Files',
    language: 'en',
  } as const;
  const read = { kind: 'relations', property, id: scope.id, context: scope.context.id, limit: 12 } as const;
  const body = { relations: [row], next: 'more-files' };
  expect(
    fileWindow(scope, {
      ok: true,
      id: scope.id,
      context: scope.context,
      release: scope.release,
      streams: [stream],
      sections: { relations: { stream, section: { ok: true, body, read } } },
    }),
  ).toEqual({ targets: [], partial: true, next: true });
});

test('URL-free file measurements need the exact reader, subject, released vocabulary and byte unit', () => {
  const page = softwareShowcasePage(fieldnotesFile);
  const { subject } = subjectBody(page)!;
  const scope = {
    id: fieldnotesCurrent.id,
    revision: 1,
    release: subject.release,
    reader: defaultReader,
    requestedReader: null,
    board: undefined,
    context: page.context!,
  };
  const facts = () => technicalFacts(scope, fieldnotesFile.id, page, 'en');
  expect(facts()?.facts.map((row) => row.values)).toEqual([['application/zip'], ['12,582,912 bytes']]);
  expect(technicalFacts(scope, fieldnotesNotes.id, page, 'en')).toBeUndefined();
  expect(technicalFacts({ ...scope, requestedReader: fieldnotes.id }, fieldnotesFile.id, page, 'en')).toBeUndefined();
  expect(
    technicalFacts({ ...scope, context: { ...scope.context, id: paperClock.id } }, fieldnotesFile.id, page, 'en'),
  ).toBeUndefined();
  const size = subject.statements['wdt:P3575']![0]!;
  size.value = { type: 'value', content: { amount: '+12582912', unit: 'wd:Q8799' } };
  expect(facts()?.ambiguous).toBe(true);
  expect(facts()?.facts.flatMap((row) => row.values)).toEqual(['application/zip']);
  page.catalogue!.digest = 'sha256:' + 'a'.repeat(64);
  expect(facts()).toBeUndefined();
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
  const definitions = structuredClone(page.catalogue!.definitions!);
  for (const type of ['schema:VideoGame', 'wd:Q20631656', 'wd:Q209163']) {
    const base = type === 'wd:Q20631656' ? 'rezics:SoftwareRelease' : 'schema:SoftwareApplication';
    definitions.types[type] = { ...definitions.types[base]!, bases: [base] };
    const game = { ...read, subject: { ...read.subject, type } };
    const catalogue = { ...page.catalogue!, type, definitions };
    expect(softwareOverviewReading({ ...page, catalogue }, game, 'en')).toBeUndefined();
    expect(projectSoftwareFacts(game, definitions, 'en')).toBeUndefined();
  }
  expect(softwareOverviewReading(page, read, 'ja')?.title.text).toBe('野帳ノート');
});
