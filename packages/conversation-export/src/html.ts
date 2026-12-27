import type { DocumentNode } from '@rezics/document';
import { type Presentation, xml } from './presentation.ts';

function link(url: string, content: string) {
  return '<a href="' + xml(new URL(url).href) + '" rel="noreferrer noopener">' + content + '</a>';
}

const tags = new Map(
  Object.entries({
    paragraph: 'p',
    blockquote: 'blockquote',
    bulletList: 'ul',
    listItem: 'li',
    taskList: 'ul',
    table: 'table',
    tableRow: 'tr',
  }),
);
const marks = new Map(
  Object.entries({
    bold: 'strong',
    italic: 'em',
    underline: 'u',
    strike: 's',
    code: 'code',
    subscript: 'sub',
    superscript: 'sup',
  }),
);

function render(node: DocumentNode, id: string): string {
  const { type, attrs } = node;
  const children = node.content?.map((child) => render(child, id)).join('') ?? '';
  const element = (tag: string, content = children, attributes = '') =>
    '<' + tag + attributes + '>' + content + '</' + tag + '>';
  const tag = tags.get(type);
  if (tag) return element(tag);
  switch (type) {
    case 'text':
      return (node.marks ?? []).reduce(
        (body, mark) => {
          const tag = marks.get(mark.type);
          if (tag) return element(tag, body);
          if (mark.type === 'link') return link(String(mark.attrs?.href), body);
          if (mark.type === 'spoiler') return element('span', body, ' class="spoiler" tabindex="0"');
          return body;
        },
        xml(node.text ?? ''),
      );
    case 'heading':
      return element('h' + Math.min(6, Number(attrs?.level ?? 1) + 2));
    case 'orderedList':
      return element('ol', children, ' start="' + Number(attrs?.start ?? 1) + '"');
    case 'taskItem':
      return element('li', (attrs?.checked ? '☑ ' : '☐ ') + children);
    case 'codeBlock':
      return element(
        'pre',
        element('code', children),
        attrs?.language ? ' data-language="' + xml(String(attrs.language)) + '"' : '',
      );
    case 'tableHeader':
    case 'tableCell':
      return element(
        type === 'tableHeader' ? 'th' : 'td',
        children,
        ' colspan="' + Number(attrs?.colspan ?? 1) + '" rowspan="' + Number(attrs?.rowspan ?? 1) + '"',
      );
    case 'hardBreak':
      return '<br>';
    case 'horizontalRule':
      return '<hr>';
    case 'ruby':
      return element('ruby', children + element('rt', xml(String(attrs?.rt))));
    case 'footnoteReference':
      return (
        '<sup><a href="#note-' + id + '-' + xml(String(attrs?.label)) + '">' + xml(String(attrs?.label)) + '</a></sup>'
      );
    case 'footnoteDefinition':
      return element(
        'aside',
        xml(String(attrs?.label)) + children,
        ' id="note-' + id + '-' + xml(String(attrs?.label)) + '"',
      );
    default:
      return children;
  }
}

// Mirror the UI and Prose defaults with installed fonts only. The file must work offline.
const style = `
body {
  margin: 2rem auto 5rem;
  max-width: 65ch;
  padding: 0 1rem;
  font: 1.0625rem/1.75 "Manrope Variable", Manrope, ui-sans-serif, system-ui, sans-serif;
  color: #0a0a0a;
  background: #fff;
  overflow-wrap: anywhere;
}
body:where(:lang(zh), :lang(ja), :lang(ko)) { max-width: 36em; line-height: 1.9 }
h1, h2, h3, h4, h5, h6 { font-size: 1.2em; font-weight: 600; line-height: 1.5; break-after: avoid }
h1 { margin: 0 0 .25rem; font-size: 1.5rem }
h2 { margin: 0 0 .25rem; font-size: 1rem }
article { margin-top: 1.5rem; padding-top: 1rem; border-top: 1px solid #e5e5e5; scroll-margin-top: 1rem }
article:target { border-color: currentColor }
a { color: #171717; text-underline-offset: .15em }
small, aside, footer, pre[data-language]::before { font-size: .875rem; line-height: 1.6; color: #696969 }
small { display: block }
p { margin: .75em 0; white-space: pre-wrap }
ol, ul { padding-inline-start: 1.5em }
li > p { margin: .25em 0 }
blockquote { margin: 1em 0; padding-inline-start: 1em; border-inline-start: 3px solid #e5e5e5; color: #696969 }
hr { border: none; border-top: 1px solid #e5e5e5 }
pre, code {
  font-family: "Geist Mono Variable", "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  background: #f5f5f5;
}
code { font-size: .85em; border-radius: .375rem; padding: .12em .3em }
pre { margin: 1em 0; padding: 1em; border-radius: .625rem; white-space: pre-wrap; line-height: 1.5 }
pre code { padding: 0; background: none }
pre[data-language]::before { content: attr(data-language); display: block; margin-bottom: .5rem }
table { margin: 1em 0; width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums }
th, td { padding: .4rem .5rem; border: 1px solid #e5e5e5; text-align: start; vertical-align: top }
th { background: #f5f5f5; font-weight: 600 }
td p, th p { margin: 0 }
tr { break-inside: avoid }
@media screen {
  :focus-visible { outline: 2px solid currentColor; outline-offset: 2px }
  table { display: block; overflow-x: auto }
  tbody { display: table; box-sizing: border-box; width: 100% }
  th, td { box-sizing: border-box; min-width: 4.25rem }
  .spoiler { cursor: pointer; border-radius: .25rem }
  .spoiler:not(:hover, :focus-within), .spoiler:not(:hover, :focus-within) * {
    color: transparent;
    background: #696969;
  }
}
@media screen and (prefers-color-scheme: dark) {
  html { color-scheme: dark }
  body { color: #fafafa; background: #0a0a0a }
  a { color: #e5e5e5 }
  article, blockquote, hr, th, td { border-color: #ffffff1a }
  small, aside, footer, blockquote, pre[data-language]::before { color: #a1a1a1 }
  pre, code, th { background: #262626 }
}
@media print {
  body { max-width: none; margin: 0; padding: 0; color: #111 }
  :focus { outline: none }
  small { break-after: avoid }
  table { break-inside: avoid }
  a { color: inherit }
  article { margin-top: 1rem }
}
`;

export function html(view: Presentation) {
  const { title, language, info, description } = view;
  const messages = view.messages
    .map(({ id, speaker, details, edges, doc, links, activities }) => {
      const edgesHtml = edges
        .map((edge) => ' · <a href="#turn-' + edge.id + '">' + edge.kind + ' ' + edge.id + '</a>')
        .join('');
      const footer = [
        ...activities.map(xml),
        ...links.map((item) => item.kind + ' · ' + xml(item.title) + ' · ' + link(item.url, xml(item.url))),
      ].join('<br>');
      return (
        '<article id="turn-' +
        id +
        '"><h2>' +
        xml(speaker.displayName) +
        '</h2><small>' +
        xml(details) +
        edgesHtml +
        '</small>' +
        render(doc, id) +
        (footer ? '<footer>' + footer + '</footer>' : '') +
        '</article>'
      );
    })
    .join('\n');
  return (
    '<!doctype html><html lang="' +
    xml(language ?? 'en') +
    '"><head><meta charset="utf-8">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">" +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">' +
    '<title>' +
    xml(title) +
    '</title><style>' +
    style +
    '</style></head><body><main><h1>' +
    xml(title) +
    '</h1>' +
    (info ? '<small>' + xml(info) + '</small>' : '') +
    (description ? '<p>' + xml(description) + '</p>' : '') +
    messages +
    '</main></body></html>'
  );
}
