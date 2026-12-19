import { captureSource, recognize, sourceAddress, type Identifier } from './sources';
import type { PageReading, Quote, CaptureMode, TextPart } from './page';

export interface Clipping {
  mode: CaptureMode;
  title: string;
  author: string;
  site: string;
  published: string;
  url: string;
  captured: string;
  identifiers: Identifier[];
  quote: Quote | null;
  markdown: string;
}

function literal(text: string) {
  // Treat untrusted page text as text even in a Markdown reader with HTML enabled.
  return text
    .replace(/\s+/gu, ' ')
    .replace(/[\\`*_[\]<>~|#!+-]/gu, '\\$&')
    .replace(/(\d)\. /g, '$1\\. ');
}

function link(text: string, href: string) {
  try {
    const url = captureSource(href);
    return '[' + literal(text) + '](<' + sourceAddress(url) + '>)';
  } catch {
    return literal(text);
  }
}

function article(parts: TextPart[]) {
  const lines: string[] = [];
  let line = '';
  function flush() {
    if (line.trim()) lines.push(line.trim());
    line = '';
  }
  for (const { tag, text, href } of parts) {
    switch (tag) {
      case 'text':
        line += literal(text);
        break;
      case 'a':
        line += href ? link(text, href) : literal(text);
        break;
      case 'b':
      case 'strong':
        line += '**' + literal(text) + '**';
        break;
      case 'i':
      case 'em':
        line += '*' + literal(text) + '*';
        break;
      case 'code': {
        const fence = codeFence(text);
        line += fence + ' ' + text.replace(/\s+/g, ' ') + ' ' + fence;
        break;
      }
      case 'pre': {
        flush();
        const fence = codeFence(text);
        lines.push([fence, text, fence].join('\n'));
        break;
      }
      default:
        flush();
        if (tag === 'li') line = '- ';
        if (tag === 'blockquote') line = '> ';
        if (/^h[1-6]$/.test(tag)) line = '#'.repeat(Math.min(6, Number(tag[1]) + 1)) + ' ';
    }
  }
  flush();
  return lines.join('\n\n');
}

function codeFence(text: string) {
  let length = 2;
  for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length);
  return '`'.repeat(length + 1);
}

export function clip(reading: PageReading, address: string, captured: string): Clipping {
  const url = captureSource(address);
  const { mode, quote, title, author, site, published, metadata, parts } = reading;
  const text = quote?.exact ?? parts.map((part) => part.text).join(' ');
  const identifiers = recognize(url, { metadata: [...metadata, title], text });
  return {
    mode,
    title,
    author,
    site,
    published,
    quote,
    captured,
    identifiers,
    url: sourceAddress(url),
    markdown: quote ? '> ' + literal(quote.exact) : article(parts),
  };
}

export function citation(value: Clipping): string {
  const { title, url, author, site, published, captured } = value;
  return [literal(author), link(title, url), literal(site), literal(published), 'Accessed ' + captured.slice(0, 10)]
    .filter(Boolean)
    .join(' · ');
}

export function markdown(value: Clipping, note = ''): string {
  return (
    [
      '# ' + literal(value.title),
      citation(value),
      value.markdown,
      note.trim() && '## My note\n\n' + note.trim().split(/\r?\n/).map(literal).join('  \n'),
    ]
      .filter(Boolean)
      .join('\n\n') + '\n'
  );
}
