import { expect, test } from 'bun:test';
import { createElement, Fragment } from 'react';
import { renderToString } from 'react-dom/server';
import { renderSubject } from './helpers/subject-render';
import { candidateContext } from '../src/features/catalogue/candidate-context';
import { collectEditorialEntries, contributionMenu } from '../src/features/catalogue/editorial-entry';
import {
  catalogueEntries,
  contributionHref,
  subjectContributionEntries,
  subjectHistoryHref,
} from '../src/features/catalogue/catalogue-entry';
import { CreateSubjectEntry } from '../src/features/catalogue/create-subject-entry';
import { AuthoredFieldEntry } from '../src/features/catalogue/authored-field-entry';
import { SubjectFactsEntry } from '../src/features/catalogue/subject-facts-entry';
import { SubjectTermsEntry } from '../src/features/catalogue/subject-terms-entry';
import { SubjectChangesLink } from '../src/features/catalogue/subject-changes-link';
import { RecipeEditorEntry } from '../src/features/catalogue/recipe-editor-entry';
import { PublicationEditorEntry } from '../src/features/catalogue/publication-editor-entry';
import { SubjectFrame } from '../src/features/pages/subject-frame';
import { subjectHref } from '../src/subject/subject-href';
import { viewTabLabels } from '../src/features/pages/route-support';
import { catalogueSourcesFixture, sourceDefinitions } from '../src/kernel/fake/catalogue-sources';
import { readSubjectSources } from '../src/features/catalogue/subject-sources';
import { SubjectSourcesPage } from '../src/features/catalogue/subject-sources-page';

const address = { id: '00000000-0000-4000-8000-00000000c001', label: 'A / multilingual title', locale: 'en' };
const context = '00000000-0000-4000-8000-00000000c002';
const realm = '00000000-0000-4000-8000-00000000c003';
const base = subjectHref(address, address.locale).href;
const children = [
  createElement(PublicationEditorEntry, { work: address.id, locale: address.locale }),
  createElement(CreateSubjectEntry, { locale: address.locale }),
  createElement(AuthoredFieldEntry, { ...address, title: address.label }),
  createElement(SubjectFactsEntry, address),
  createElement(RecipeEditorEntry, address),
  createElement(SubjectTermsEntry, address),
  createElement(SubjectChangesLink, { ...address, title: address.label }),
];

test('Make the subject contribution entry coherent and discoverable through existing current APIs with honest incomplete or denied states', () => {
  const result = collectEditorialEntries(createElement(Fragment, null, children));
  expect(result.retained).toEqual([]);
  expect(result.entries.map(({ href }) => href)).toEqual([
    `/en/catalogue/publication?work=${address.id}`,
    '/en/catalogue/new',
    `${base}/authored`,
    `${base}/edit`,
    `${base}/recipe`,
    `${base}/terms`,
    `${base}/changes`,
  ]);
  expect(result.entries.map(({ group }) => group)).toEqual([
    'create',
    'create',
    'edit',
    'edit',
    'edit',
    'edit',
    'read',
  ]);
  for (let index = 0; index < children.length; index++)
    expect(renderToString(children[index]!)).toContain(`href="${result.entries[index]!.href}"`);
});

test('caller availability and unrelated native actions survive grouping without inferred publication or recipe links', () => {
  const nativeAction = createElement('button', { type: 'button' }, 'Native action');
  const result = collectEditorialEntries([false, children[1], children[3], nativeAction]);
  expect(result.retained).toEqual([nativeAction]);
  expect(result.entries.map(({ href }) => href)).toEqual(['/en/catalogue/new', `${base}/edit`]);
  expect(catalogueEntries.recipe({ locale: 'en' }).href).toBe('/en/catalogue/recipe');
});

test('Realm evidence and Context review keep the selected reading without redirecting to Global proposals', () => {
  const extra = subjectContributionEntries({ ...address, context, realm });
  const relation = new URL(extra[0]!.href, 'https://rezics.test');
  expect(relation.pathname).toBe(`${base}/relation-edit`);
  expect(JSON.parse(relation.searchParams.get('origin')!)).toEqual({
    subject: address.id,
    context,
    realm,
    locale: address.locale,
    returnHref: `${base}?realm=${realm}#connections`,
  });
  expect(extra.slice(1).map(({ href }) => href)).toEqual([
    `${base}/sources?realm=${realm}`,
    `${base}/context-review?context=${context}&realm=${realm}`,
  ]);
  expect(
    subjectContributionEntries({ ...address, context }).some(({ href }) => href.endsWith('#candidate-review')),
  ).toBe(false);
  expect(subjectContributionEntries(address).some((entry) => entry.group === 'review')).toBe(false);
});

test('the first menu level opens Global proposals, evidence and Context once, followed by grouped editors', () => {
  const extra = subjectContributionEntries({ ...address, context: candidateContext });
  const editors = collectEditorialEntries(children).entries.filter(({ group }) => group !== 'read');
  const menu = contributionMenu([...editors, ...extra, ...extra], address.locale, false);
  expect(menu.map((item) => (item.type === 'link' ? item.href : item.type))).toEqual([
    `${base}/details#candidate-review`,
    `${base}/sources`,
    `${base}/context-review?context=${candidateContext}`,
    'separator',
    'submenu',
    'submenu',
  ]);
  expect(menu.flatMap((item) => (item.type === 'submenu' ? [item.entries.length] : []))).toEqual([5, 2]);
});

test('History returns only to an admitted public reading of the same subject, locale and selection', () => {
  const selected = { ...address, context, realm };
  const reading = `${base}/editions?realm=${realm}&context=${context}`;
  expect(subjectHistoryHref(selected, reading)).toBe(`${base}/changes?${new URLSearchParams({ via: reading })}`);
  expect(subjectHistoryHref(address, `${base}/changes?via=ignored`)).toBeUndefined();
  const translated = { ...address, locale: 'ja', label: '星の王子さま' };
  const translatedBase = subjectHref(translated, translated.locale).href;
  const encoded = new URL(translatedBase, 'https://rezics.test').pathname;
  expect(subjectHistoryHref(translated, `${encoded}/details`)).toBe(
    `${translatedBase}/changes?${new URLSearchParams({ via: `${encoded}/details` })}`,
  );
  expect(subjectHistoryHref(translated, `${encoded}/changes`)).toBeUndefined();
  for (const refused of [
    `https://outside.invalid${reading}`,
    reading.replace('/en/', '/fr/'),
    reading.replace(address.id, context),
    reading.replace(realm, address.id),
    reading.replace(context, address.id),
    `${base}/edit?realm=${realm}`,
    `${reading}&via=https://outside.invalid`,
  ])
    expect(subjectHistoryHref(selected, refused)).toBe(`${base}/changes`);
});

test('signed-out actions return to the exact selected destination while read-only explanations remain directly readable', () => {
  for (const locale of ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'de', 'fr', 'es']) {
    const links = [
      ...collectEditorialEntries(children).entries,
      ...subjectContributionEntries({ ...address, locale, context, realm }),
      ...subjectContributionEntries({ ...address, locale, context: candidateContext }),
    ];
    for (const entry of links) {
      const href = contributionHref(entry, true);
      if (entry.group === 'read') expect(href).toBe(entry.href);
      else expect(new URL(href, 'https://rezics.test').searchParams.get('return_to')).toBe(entry.href);
    }
    const menu = contributionMenu(links, locale, true);
    expect(menu.every((item) => item.type === 'separator' || item.label.trim())).toBe(true);
    const firstLevel = menu.flatMap((item) => (item.type === 'link' ? [item.href] : []));
    for (const entry of links.filter((entry) => entry.group === 'review' || entry.group === 'read'))
      expect(firstLevel).toContain(contributionHref(entry, true));
  }
});

test('compact subject actions expose History beside Contribute and preserve the Work title typography', async () => {
  const html = await renderSubject(
    createElement(SubjectFrame, {
      frame: { ...address, type: 'schema:Book', title: { text: address.label, lang: 'ja' }, summary: null, context },
      locale: 'en',
      unlabelled: 'Unnamed',
      view: 'editions',
      tabs: [],
      tabLabels: viewTabLabels(),
    }),
    `${base}/editions`,
  );
  const actions = html.match(/<div data-slot="actions">(.*?)<\/div>/s)?.[1] ?? '';
  expect(actions.match(/<button/g)).toHaveLength(1);
  expect(actions).toContain('Contribute');
  expect(actions.match(/<a\b/g)).toHaveLength(1);
  expect(actions).toContain('History');
  expect(actions).toContain(`href="${base}/changes?${new URLSearchParams({ via: `${base}/editions` })}"`);
  expect(html).toContain('font-work-title');
  expect(html).toContain('lang="ja"');
});

test('read-only destinations retain actual denied and unavailable reader outcomes without a fabricated empty success', async () => {
  for (const kind of ['denied', 'unavailable'] as const) {
    const fixture = catalogueSourcesFixture(kind);
    const entry = subjectContributionEntries({ ...address, id: fixture.id }).find((item) => item.group === 'read')!;
    expect(contributionHref(entry, true)).toContain('/sources');
    const result = await readSubjectSources(fixture.client, fixture.id, 'en', sourceDefinitions);
    expect(result).toEqual({ kind });
    const html = renderToString(createElement(SubjectSourcesPage, { result, locale: 'en', onRetry: () => {} }));
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Reviewed bibliography');
    expect(fixture.calls).toHaveLength(1);
    expect(fixture.calls[0]!.authorization).toBeNull();
  }
});
