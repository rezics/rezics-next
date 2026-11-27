import { parseText, TextSyntaxError, type TextNode } from '../../../../packages/search-text/src/index.ts';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

export function SearchTextMeaning({ query, locale }: { query: string; locale: string }) {
  if (!query) return null;
  let expression: TextNode;
  try {
    expression = parseText(query);
  } catch (error) {
    if (error instanceof TextSyntaxError) return null;
    throw error;
  }
  const options = { locale: locale as Locale };
  const explain = (node: TextNode): string => {
    switch (node.kind) {
      case 'term':
        return node.value;
      case 'phrase':
        return m.search_text_phrase({}, options) + ' (' + node.value + ')';
      case 'not':
        return m.search_text_exclude({}, options) + ' (' + explain(node.child) + ')';
      default:
        return (
          (node.kind === 'and' ? m.search_text_all({}, options) : m.search_text_any({}, options)) +
          ' (' +
          node.children.map(explain).join(' · ') +
          ')'
        );
    }
  };
  return (
    <p role="status" className="break-words text-sm">
      {explain(expression)}
    </p>
  );
}
