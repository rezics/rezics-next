import type { Author } from './authors';
import { line, type BibliographySources } from './render';

// The complete UUID survives a changed title, a different locale and a different set of neighbours.
export function citationKey(id: string) {
  return 'rz' + BigInt('0x' + id.replaceAll('-', '')).toString(36);
}

export function pandocCitation(id: string, location: string) {
  // A pasted locator cannot introduce a second citation, raw markup or a link.
  const pinpoint = line(location).replace(/[!"#$%&'()*+\/;<=>?@[\\\]^_\x60{|}~]/g, '\\$&');
  return '[@' + citationKey(id) + (pinpoint ? ', ' + pinpoint : '') + ']';
}

const commands: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '^': '\\textasciicircum{}',
  '~': '\\textasciitilde{}',
};

function literal(value: string) {
  return line(value).replace(/[\\{}%$#&_~^]/g, (ch) => commands[ch] ?? '\\' + ch);
}

// Protect literal credits (including "and") from name splitting. Only reader fields have parts.
function names(credits?: Author[]) {
  return credits
    ?.map((credit) =>
      'literal' in credit
        ? '{' + literal(credit.literal) + '}'
        : '{' + literal(credit.family) + '}, {' + literal(credit.given) + '}',
    )
    .join(' and ');
}

export function formatBiblatex(sources: BibliographySources, origin: string) {
  const entries: string[] = [];
  for (const { source, authors, positions } of sources) {
    const { csl } = source;
    if (!csl) return { oversized: positions[0]! };
    const kind = { book: 'book', song: 'music', webpage: 'online' }[csl.type];
    const fields: string[] = [];
    function field(key: string, value?: string) {
      if (value) fields.push('  ' + key + ' = {' + value + '}');
    }
    field('title', '{' + literal(source.title) + '}');
    if (csl.type === 'webpage') {
      field('organization', 'REZICS');
    } else {
      const date = csl.issued?.['date-parts'][0];
      field('date', date?.map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-'));
      if (csl.type === 'book') {
        field('author', names(authors ?? csl.author));
        field('translator', names(csl.translator));
        field('editor', names(csl.editor));
        if (csl.publisher) field('publisher', '{' + literal(csl.publisher) + '}');
        if (csl.ISBN) field('isbn', literal(csl.ISBN));
        field('pagetotal', csl['number-of-pages']);
        if (csl.language) field('language', literal(csl.language));
        field('rezicsillustrator', names(csl.illustrator));
        field('rezicscontributor', names(csl.contributor));
      } else {
        field('rezicsperformer', names(csl.performer));
      }
    }
    field('url', new URL(source.path, origin).href);
    const provenance = '% REZICS revision ' + source.revision + (authors ? ' · reader-supplied author field' : '');
    entries.push(provenance + '\n@' + kind + '{' + citationKey(source.id) + ',\n' + fields.join(',\n') + '\n}\n');
  }
  return { text: entries.join('\n') };
}
