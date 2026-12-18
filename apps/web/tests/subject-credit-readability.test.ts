import { expect, mock, test } from 'bun:test';

import { createElement } from 'react';
import { renderedDocument } from './support/rendered-document';
import { locales } from '../src/paraglide/runtime.js';
import { subjectPageMessages } from '../src/features/pages/route-support';
import { subjectViewHref } from '../src/subject/subject-href';
import type { Stmt } from '../src/features/pages/shared';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { longCredit, longCreditPage } from '../src/stories/subjects/relationships/qualified-relations-data';
import { qualifiedRealm, qualifiedSubject } from '../src/kernel/fake/qualified-relations';
import definitions from '../src/kernel/recorded/definitions-release.json';
import { relationDefinitions } from '../src/subject/relations';
import { m } from '../src/paraglide/messages.js';
import type { SubjectPageData } from '../src/features/pages/subject';

mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://rezics.test' } }));
const { SubjectPage, pageContext, pageRelationProperties } = await import('../src/features/pages/subject');
const { orderedCredits, contributorGroups } = await import('../src/features/pages/credit-directory');
const { renderSubject } = await import('./helpers/subject-render');

async function render(
  page: SubjectPageData,
  locale = 'en',
  properties: Record<string, unknown> = definitions.release.properties,
) {
  const view = page.document.content.some((node) => node.type === 'Credits') ? 'credits' : 'relations';
  const currentHref = subjectViewHref(
    qualifiedSubject,
    locale,
    view,
    page.context?.population.kind === 'realm' ? `realm=${page.context.population.id}` : '',
  );
  return renderedDocument(
    await renderSubject(
      createElement(SubjectPage, {
        page,
        locale,
        currentHref,
        view,
        framed: true,
        subjectLabel: qualifiedSubject.label,
        renderJsonLd: false,
        relations: relationDefinitions({ properties }, pageRelationProperties(page), locale),
        messages: subjectPageMessages(locale),
      }),
      currentHref,
    ),
  );
}

// This is DOM/content coverage; actual layout at phone390 and desktop1280 remains in the populated stories.
test('Subject credits preserve readable person role character and credited-as information and relation headings and continuations use recognizable labels', async () => {
  const page = longCreditPage();
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  const cast = page.reads[plan.nodes.cast!]!.body as {
    relations: { target: string; label: string; statement: Stmt; summary: { id: string; label: { value: string } } }[];
  };
  const performer = cast.relations.find((row) => row.label === longCredit.person)!;
  const unqualified = structuredClone(performer);
  unqualified.statement.id = 'unqualified-credit';
  unqualified.statement.qualifiers = [];
  unqualified.target = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e98';
  unqualified.summary.id = unqualified.target;
  unqualified.statement.value.content = unqualified.target;
  unqualified.label = 'A performer whose complete name also needs enough room to wrap over several lines';
  unqualified.summary.label.value = unqualified.label;
  cast.relations.push(unqualified);
  page.context = { id: qualifiedRealm, population: { kind: 'realm', id: qualifiedRealm, title: 'Cast community' } };
  for (const locale of locales) {
    const host = await render(page, locale);
    const section = host.querySelector('[data-node="cast"]')!;
    const label = m.subject_cast({}, { locale });
    expect(section.querySelector('h2')!.textContent).toBe(label);
    const cards = Array.from(section.querySelectorAll('article'));
    expect(cards).toHaveLength(2);
    const first = cards.find((card) => card.textContent?.includes(longCredit.person))!;
    expect(first.querySelector('[data-property="wdt:P1932"] [lang="ja"]')?.textContent).toContain(longCredit.name);
    expect(first.querySelector('a a, a button, button a')).toBeNull();
    const links = [...first.querySelectorAll('a[href]')];
    expect(links).toHaveLength(3);
    for (const [label, target] of [
      [longCredit.person, performer.target],
      [longCredit.role, performer.statement.qualifiers.find((q) => q.property.id === 'wdt:P3831')!.value.content],
      [longCredit.character, performer.statement.qualifiers.find((q) => q.property.id === 'wdt:P453')!.value.content],
    ] as const) {
      const link = links.find((a) => a.textContent?.includes(label))!;
      const href = new URL(link.getAttribute('href')!, 'https://rezics.test');
      expect(href.pathname).toContain(`/${locale}/subjects/${target}/`);
      expect(href.searchParams.get('realm')).toBe(qualifiedRealm);
    }
    const second = cards.find((card) => card.textContent?.includes(unqualified.label))!;
    expect(second.querySelector('a')!.textContent).toBe(unqualified.label);
    expect(second.querySelector('[data-property]')).toBeNull();
    const more = section.querySelector('[data-slot="continue-group"]')!;
    expect(more.textContent).toBe(m.subject_section_more({ label }, { locale }));
    expect(section.getAttribute('aria-labelledby')).toBe(section.querySelector('h2')!.id);
    expect(more.getAttribute('rel')).toBe('next');
    expect(host.getElementById(more.getAttribute('aria-describedby')!)?.getAttribute('role')).toBe('status');
    const href = new URL(more.getAttribute('href')!, 'https://rezics.test');
    expect(href.searchParams.get('node')).toBe('cast');
    expect(href.searchParams.get('cursor')).toBe('cast-next');
    expect(href.searchParams.get('realm')).toBe(qualifiedRealm);
  }
});

function extensionPage(paged: boolean): SubjectPageData {
  const document: CompositionDocument = {
    root: { props: {} },
    content: [{ type: 'SubjectList', props: { id: 'extension', property: 'example:inspired', paged, limit: 12 } }],
  };
  const subject = qualifiedSubject.id;
  const plan = planReads(platformRegistry, document, { subject });
  return {
    subject,
    profile: 'extension',
    template: { scope: 'type', key: 'schema:Book' },
    document,
    reads: Object.fromEntries(
      Object.keys(plan.reads).map((key) => [
        key,
        {
          status: 200,
          body: {
            links: [
              {
                subject: 'related-subject',
                statement: 'related-statement',
                label: 'Related work',
                summary: { id: 'related-subject', type: 'schema:Book' },
              },
            ],
            next: 'extension-next',
          },
        },
      ]),
    ),
  };
}

test('unknown extension headings retain their meaningful released label in previews and continuations', async () => {
  const properties = { 'example:inspired': { labels: { en: 'inspired works' } } };
  for (const paged of [false, true]) {
    const host = await render(extensionPage(paged), 'en', properties);
    expect(host.querySelector('h2')!.textContent).toBe('Inspired works');
    const more = host.querySelector(paged ? '[data-slot="continue-group"]' : '[data-slot="see-all"]')!;
    expect(more.textContent).toContain('Inspired works');
    const href = new URL(more.getAttribute('href')!, 'https://rezics.test');
    if (paged) {
      expect(href.searchParams.get('node')).toBe('extension');
      expect(href.searchParams.get('cursor')).toBe('extension-next');
    } else expect(href.searchParams.get('property')).toBe('example:inspired');
  }
});

test('authored multilingual stream headings keep their language and continuation context', async () => {
  const page = longCreditPage();
  page.document.content.find((node) => node.props.id === 'cast')!.props.title = { ja: '声の出演と語り' };
  const host = await render(page);
  const section = host.querySelector('[data-node="cast"]')!;
  expect(section.querySelector('h2')!.getAttribute('lang')).toBe('ja');
  expect(section.querySelector('h2')!.textContent).toBe('声の出演と語り');
  expect(section.querySelector('[data-slot="continue-group"]')!.textContent).toBe(
    m.subject_section_more({ label: '声の出演と語り' }, { locale: 'en' }),
  );
});

test('role headings and name order never use concealed data or collapse a second credit', () => {
  const row = (statement: string, name: string, role: string, gated = false) => ({
    id: 'same-person',
    statement,
    label: { text: name, lang: undefined },
    qualified: [{ property: 'wdt:P3831', text: role, value: role }],
    notes: [],
    gated,
  });
  const rows = [
    row('first', 'Zed', 'Art'),
    row('hidden', 'Secret', 'Spoiler', true),
    row('second', 'Ada', 'Art'),
    row('third', 'Ada', 'Maps'),
  ];
  const { groups, other } = contributorGroups(rows);
  expect([...groups.values()].map((group) => group.role.value)).toEqual(['Art', 'Maps']);
  expect(other).toEqual([rows[1]]);
  const ids = (order: 'original' | 'title' | 'title-desc') =>
    orderedCredits(rows, order, 'en').map((item) => item.statement);
  expect(ids('title')).toEqual(['second', 'hidden', 'third', 'first']);
  expect(ids('title-desc')).toEqual(['first', 'hidden', 'second', 'third']);
  expect(ids('original')).toEqual(['first', 'hidden', 'second', 'third']);
  expect(rows[0]!.qualified).toHaveLength(1);
});
