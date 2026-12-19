import type { DocumentNode } from '@rezics/document';
import { fence, type Presentation } from './presentation.ts';

export function markdownText(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replace(/([\\*_~\x60[\]#])/gu, '\\$1');
}

function markdownBody(text: string) {
  const openings = /\\\(|\\\[|\$\$/g;
  let from = 0;
  const output: string[] = [];
  const missing = new Set<string>();
  for (let match = openings.exec(text); match; match = openings.exec(text)) {
    const closing = match[0] === '\\(' ? '\\)' : match[0] === '\\[' ? '\\]' : '$$';
    if (missing.has(closing)) continue;
    const end = text.indexOf(closing, openings.lastIndex);
    if (end < 0) {
      missing.add(closing);
      continue;
    }
    const formula = text.slice(match.index, end + closing.length);
    output.push(markdownText(text.slice(from, match.index)));
    output.push(formula.includes('<') || formula.includes('![') ? markdownText(formula) : formula);
    from = openings.lastIndex = end + closing.length;
  }
  return output.join('') + markdownText(text.slice(from));
}

function urlText(url: string) {
  return '<' + new URL(url).href + '>';
}

export function text(view: Presentation, markdown: boolean) {
  const literal = markdown ? markdownText : (s: string) => s;
  function render(node: DocumentNode, id: string): string {
    const { type, attrs } = node;
    const label = markdown ? id + '-' + String(attrs?.label) : String(attrs?.label);
    if (type === 'text') {
      const raw = node.text ?? '';
      const marks = node.marks ?? [];
      let value = markdown ? markdownBody(raw) : raw;
      if (markdown && marks.some((mark) => mark.type === 'code')) {
        const delimiter = fence(raw, 1);
        value = delimiter + ' ' + raw + ' ' + delimiter;
      }
      for (const mark of marks) {
        if (mark.type === 'link') {
          const href = String(mark.attrs?.href);
          value = markdown ? '[' + value + '](' + urlText(href) + ')' : value + ' (' + href + ')';
        }
        if (!markdown) continue;
        if (mark.type === 'bold') value = '**' + value + '**';
        if (mark.type === 'italic') value = '*' + value + '*';
        if (mark.type === 'strike') value = '~~' + value + '~~';
        if (mark.type === 'spoiler') value = '>!' + value + '!<';
        if (mark.type === 'superscript') value = '<sup>' + value + '</sup>';
        if (mark.type === 'subscript') value = '<sub>' + value + '</sub>';
      }
      return value;
    }
    if (type === 'codeBlock') {
      const raw = (node.content ?? []).map((child) => child.text ?? '').join('');
      const language = String(attrs?.language ?? '').replace(/[^\w+.-]/g, '');
      const delimiter = fence(raw);
      return markdown
        ? delimiter + language + '\n' + raw + '\n' + delimiter
        : (language ? '[' + language + ']\n' : '') + raw;
    }
    const parts = node.content?.map((child) => render(child, id)) ?? [];
    const inline = parts.join('');
    switch (type) {
      case 'hardBreak':
        return markdown ? '  \n' : '\n';
      case 'horizontalRule':
        return '---';
      case 'paragraph':
        return inline;
      case 'heading':
        return (markdown ? '#'.repeat(Math.min(6, Number(attrs?.level ?? 1) + 2)) + ' ' : '') + inline;
      case 'blockquote':
        return '> ' + parts.join('\n\n').replaceAll('\n', '\n> ');
      case 'ruby':
        return inline + ' (' + literal(String(attrs?.rt)) + ')';
      case 'footnoteReference':
        return '[^' + label + ']';
      case 'footnoteDefinition':
        return '[^' + label + ']: ' + parts.join('\n\n').replaceAll('\n', '\n    ');
      case 'taskItem':
        return (attrs?.checked ? '[x] ' : '[ ] ') + parts.join('\n');
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return parts
          .map((part, index) => {
            const prefix = type === 'orderedList' ? Number(attrs?.start ?? 1) + index + '. ' : '- ';
            return prefix + part.replaceAll('\n', '\n' + ' '.repeat(prefix.length));
          })
          .join('\n');
      case 'table':
        if (markdown && parts.length) parts.splice(1, 0, '|' + ' --- |'.repeat(node.content![0]!.content?.length ?? 0));
        return parts.join('\n');
      case 'tableRow':
        return markdown ? '| ' + parts.join(' | ') + ' |' : parts.join('\t');
      case 'tableHeader':
      case 'tableCell':
        return markdown ? parts.join(' ').replaceAll('|', '\\|').replaceAll('\n', '<br>') : parts.join(' ');
      default:
        return parts.join('\n\n');
    }
  }

  const result = [(markdown ? '# ' : '') + literal(view.title)];
  if (view.info) result.push(literal(view.info));
  if (view.description) result.push(literal(view.description));
  for (const { id, speaker, details, edges, doc, links, activities } of view.messages) {
    const role = speaker.kind === 'human' ? 'User' : speaker.kind === 'agent' ? 'Assistant' : speaker.kind;
    const heading = speaker.displayName === role ? role : role + ' ' + literal(speaker.displayName);
    result.push((markdown ? '## ' : '') + heading);
    result.push(literal([details, ...edges.map((edge) => edge.kind + ' ' + edge.id)].join(' · ')));
    result.push(render(doc, id));
    for (const activity of activities) result.push(literal(activity));
    for (const item of links)
      result.push(item.kind + ' · ' + literal(item.title) + ' · ' + (markdown ? urlText(item.url) : item.url));
  }
  return result.join('\n\n') + '\n';
}
