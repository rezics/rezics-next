import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { softwareOverviewReading } from '../src/features/catalogue/software-overview/model';
import { SoftwareOverviewLead, SoftwareOverview } from '../src/features/catalogue/software-overview/view';
import { subjectBody } from '../src/features/pages/subject-read';
import {
  fieldnotes,
  fieldnotesExcerpt,
  fieldnotesIdentity,
  fieldnotesIllustration,
  fieldnotesWebsite,
  paperClock,
  softwareShowcasePage,
} from '../src/kernel/fake/software-showcase';
import { spoilerLevel } from '../src/features/pages/shared';

test('the application projects the exact cover separately from admitted images and website links', () => {
  const page = softwareShowcasePage(fieldnotes);
  const read = subjectBody(page)!;
  const reading = softwareOverviewReading(page, read, 'en')!;
  expect(page.template.scope).toBe('generic');
  expect(reading.title.text).toBe(fieldnotes.label);
  expect(reading.description.text).toContain(fieldnotesExcerpt);
  expect(reading.website).toBe(fieldnotesWebsite);
  expect(reading.artwork.statements.map((statement) => statement.value.content)).toEqual([fieldnotesIllustration]);
  const html = renderToStaticMarkup(
    <>
      <SoftwareOverviewLead reading={reading} locale="en" />
      <SoftwareOverview reading={reading} related={read.related} locale="en">
        <h2>About</h2>
      </SoftwareOverview>
    </>,
  );
  expect(html).toContain(`href="${fieldnotesWebsite}"`);
  expect(html).toContain(`href="${fieldnotesIdentity}"`);
  expect(html).toContain(fieldnotesExcerpt);
  expect(html).toContain('Show artwork');
  expect(html).not.toContain(`src="/media/${fieldnotesIllustration}`);
  expect(html.indexOf('Images')).toBeLessThan(html.indexOf('About'));
  expect(html.indexOf('About')).toBeLessThan(html.indexOf('Links'));
  expect(html).not.toContain('Install');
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
      <SoftwareOverviewLead reading={reading} locale="en" />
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
  const [cover, image] = read.subject.statements['schema:image']!;
  read.subject.statements['schema:image'] = [cover!, { ...image!, qualifiers: spoilered.qualifiers }];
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
