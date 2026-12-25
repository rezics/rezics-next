import { fromPlainText } from '@rezics/document';
import type { CreateSubjectCommand } from '../create-subject';
import type { SnakInput } from '../statement-editor-contract';

// Limit suggestions before pagination. Native validation still admits the exact current source.
export const quotationSearchTargets = [
  'schema:CreativeWork',
  'schema:Recipe',
  'schema:SoftwareApplication',
  'rezics:SoftwareRelease',
  'rezics:AIModelFamily',
  'rezics:AIModel',
  'rezics:AIModelRelease',
  'wd:Q20631656',
  'schema:MusicEvent',
  'rezics:GameElement',
];

export type QuoteWork = { id: string; title: string };
export type QuoteDraft = {
  text: string;
  language: string;
  edition: string;
  section: string;
  pages: string;
  time: string;
  url: string;
};

export function blankQuote(locale: string): QuoteDraft {
  return { text: '', language: locale, edition: '', section: '', pages: '', time: '', url: '' };
}

function part(id: string, content: unknown): SnakInput {
  return { property: { id }, value: { type: 'value', content } };
}

/** A locator describes the source consulted for this text. Only the direct about statement owns membership. */
export function createQuoteCommand(work: QuoteWork, draft: QuoteDraft, editionId?: string): CreateSubjectCommand {
  const language = draft.language.trim();
  const parts = [part('schema:citation', editionId ?? work.id)];
  if (draft.edition.trim()) parts.push(part('schema:name', { language, text: draft.edition.trim() }));
  if (draft.section.trim()) parts.push(part('rezics:chapterLocator', draft.section.trim()));
  if (draft.pages.trim()) parts.push(part('schema:pagination', draft.pages.trim()));
  if (draft.time.trim()) parts.push(part('rezics:timecode', draft.time.trim()));
  if (draft.url.trim()) parts.push(part('schema:url', draft.url.trim()));
  // Subject labels can outlive a withdrawn document. Never publish the passage itself as a second copy.
  const label = [work.title, draft.section, draft.pages, draft.time, draft.edition]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(' · ')
    .slice(0, 250)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trimEnd();
  const content = { document: fromPlainText(draft.text), language, licence: 'LicenseRef-Quoted-Material' };
  return {
    key: crypto.randomUUID(),
    item: {
      type: 'schema:Quotation',
      labels: { [language]: label },
      statements: {
        'schema:text': [{ ...part('schema:text', content), references: [{ parts }] }],
        'schema:inLanguage': [{ ...part('schema:inLanguage', language), references: [] }],
        'schema:about': [{ ...part('schema:about', work.id), references: [] }],
      },
    },
  };
}
