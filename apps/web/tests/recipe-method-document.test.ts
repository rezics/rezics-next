import { expect, mock, test } from 'bun:test';
import type { CompositionDocument } from '@rezics/composition';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { instructionBlocks } from '../src/features/pages/recipe-publication/steps';
import { blankQuote, createQuoteCommand } from '../src/features/catalogue/quotation/create';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { SubjectPageData } from '../src/features/pages/subject.tsx';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { SubjectPage: SubjectPageContent } = await import('../src/features/pages/subject.tsx');
const { withSubjectRoute } = await import('./helpers/subject-render');
const SubjectPage = withSubjectRoute(SubjectPageContent);

const subjectId = '019a0000-0000-8000-8000-000000000001';
const candidateId = '019a0000-0000-8000-8000-000000000003';
const documentId = '019a0000-0000-8000-8000-000000000010';
const method = 'Simmer gently for twenty-five minutes.';
const body = fromPlainText(method);
const digest = 'a'.repeat(64);
const composition = {
  root: { props: {} },
  content: [
    { type: 'SubjectHeader', props: { id: 'header' } },
    { type: 'Statements', props: { id: 'facts', properties: ['schema:recipeInstructions'] } },
  ],
} satisfies CompositionDocument;
const recipe = {
  id: subjectId,
  type: 'schema:Recipe',
  labels: { en: 'Rice' },
  descriptions: {},
  aliases: {},
  statements: {
    'schema:recipeInstructions': [
      {
        id: candidateId,
        rank: 'normal',
        property: { id: 'schema:recipeInstructions', data_type: 'document' },
        value: {
          type: 'value',
          content: { language: 'en', document: documentId, digest },
        },
        qualifiers: [],
        references: [],
      },
    ],
  },
};
const messages = {
  unknown: 'Unknown',
  none: 'None',
  unlabelled: 'Unlabelled',
  sources: 'Sources',
  aliases: 'Also known as',
};

function renderPage(documents: Record<string, unknown>): string {
  const page = {
    subject: subjectId,
    profile: 'sha256:0',
    template: { scope: 'generic', key: null },
    document: composition,
    reads: {
      r0: {
        status: 200,
        body: {
          subject: recipe,
          related: { 'schema:recipeInstructions': { labels: { en: 'Instructions' } } },
          documents,
        },
      },
    },
  };
  return renderToString(createElement(SubjectPage, { page: page as SubjectPageData, locale: 'en', messages }));
}

test('Recipe pages render the page.read method body and omit withheld text from JSON-LD', () => {
  const available = renderPage({
    [candidateId]: {
      id: documentId,
      subjectId,
      candidateId,
      language: 'en',
      digest,
      availability: 'available',
      body,
    },
  });
  const visible = available.replace(/<script[^>]*>[\s\S]*?<\/script>/g, '');
  const serialized = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(available)?.[1];
  expect(serialized).toBeDefined();
  expect(visible).toContain(method);
  expect(visible.toLowerCase()).not.toContain('unavailable');
  const unavailable = m.candidate_value_unavailable({}, { locale: 'en' });
  expect(visible).not.toContain(unavailable);
  expect(JSON.parse(serialized!)['@graph'][0].recipeInstructions).toEqual({
    '@type': 'HowToStep',
    text: method,
    inLanguage: 'en',
  });

  const withheld = renderPage({});
  const withheldJson = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(withheld)?.[1];
  expect(withheld).toContain(unavailable);
  expect(withheld).not.toContain(method);
  expect(withheldJson).toBeDefined();
  expect(JSON.parse(withheldJson!)['@graph'][0]).not.toHaveProperty('recipeInstructions');
});

test('step links stay on the same block when another instruction moves ahead of it, and never switch to the adjacent text', () => {
  const method = fromPlainText('Chop.\n\nSimmer.');
  const [chop, space, simmer] = method.doc.content!;
  const steps = instructionBlocks(method, 'en');
  const id = String(simmer!.attrs!.id);
  const selected = steps.get(id)!;
  expect(selected.ordinal).toBe(2);
  const reordered = normalizeDocument({ ...method, doc: { ...method.doc, content: [simmer!, space!, chop!] } });
  expect(instructionBlocks(reordered, 'en').get(id)).toEqual({ ...selected, ordinal: 1 });
  expect(instructionBlocks(reordered, 'fr').get(id)?.locator).not.toBe(selected.locator);
  const replacement = fromPlainText('Chop.\n\nSimmer.');
  expect(instructionBlocks(replacement, 'en').has(id)).toBe(false);
  const hidden = normalizeDocument({
    ...method,
    doc: {
      ...method.doc,
      content: [{ ...simmer!, content: [{ type: 'text', text: 'Hidden', marks: [{ type: 'spoiler' }] }] }],
    },
  });
  expect(instructionBlocks(hidden, 'en').size).toBe(0);
  const quote = createQuoteCommand(
    { id: subjectId, title: 'Rice' },
    { ...blankQuote('en'), text: selected.text, section: selected.locator },
  );
  expect(quote.item.statements!['schema:text']![0]!.references).toEqual([
    {
      parts: [
        { property: { id: 'schema:citation' }, value: { type: 'value', content: subjectId } },
        { property: { id: 'rezics:chapterLocator' }, value: { type: 'value', content: selected.locator } },
      ],
    },
  ]);
});
