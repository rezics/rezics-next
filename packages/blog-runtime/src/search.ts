import type { PageClassification } from '@rezics/blog';
export type SearchRecord = {
  href: string;
  title: string;
  summary: string;
  body: string;
  month: string;
  choices: string[];
};

export type SearchSetup = {
  index: string;
  language: string;
  shards: number;
  classification: PageClassification;
};

export function selection(params: URLSearchParams) {
  const query = params.get('query')?.trim();
  const month = params.get('month');
  const filters = params.get('filters');
  return {
    ...(query && { query }),
    ...(month && { month }),
    ...(filters && { filters, descendants: 'yes' as const }),
  };
}
