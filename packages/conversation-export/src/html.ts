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

const style = [
  'body{margin:2rem auto 5rem;max-width:48rem;padding:0 1.5rem;font:17px/1.6 system-ui,sans-serif;color:#19252d;overflow-wrap:anywhere}',
  'h1,h2,h3,h4,h5,h6{line-height:1.25;break-after:avoid}h2{margin-bottom:.25rem;font-size:1.15rem}',
  'article{border-top:1px solid #cdd7dc;margin-top:2rem;padding-top:.5rem}article:target{border-color:#00856d}',
  'a{color:#005e83}small,aside,footer{font-size:.875rem;color:#455760}p{white-space:pre-wrap}',
  'pre,blockquote{margin:1rem 0;padding:1rem;background:#f3f6f7}blockquote{border-left:3px solid #7ea0ad}',
  'pre{white-space:pre-wrap}code{font: .92em/1.5 ui-monospace,monospace;background:#f3f6f7}',
  'pre[data-language]::before{content:attr(data-language);display:block;color:#455760;margin-bottom:.5rem}',
  'table{width:100%;border-collapse:collapse}th,td{padding:.4rem .6rem;border:1px solid #a8bcc6;text-align:start}',
  'th{background:#f3f6f7}td p,th p{margin:0}tr{break-inside:avoid}',
  '@media screen{.spoiler:not(:hover,:focus){color:transparent;background:#455760}}',
  '@media print{body{max-width:none;margin:0;padding:0;color:#111}a{color:inherit}article{margin-top:1rem}}',
].join('\n');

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
