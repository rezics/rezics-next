import type { DocumentNode } from '@rezics/document';
import type { KnowledgePrivateHead } from './private-knowledge';
import { componentReferenceId } from './reference-model';

export type Page = { path: string; head: KnowledgePrivateHead; stamp: string };

function literal(value: string) {
  return value.replace(/\r\n?/gu, '\n').replace(/[\\\x60*_{}[\]<>#!|~&$=^@]/gu, '\\$&');
}

// Protect whole lines, including a marker split across differently styled text runs.
function prose(value: string) {
  return value
    .replace(/^([ \t])/gmu, (_, space) => (space === ' ' ? '&#32;' : '&#9;'))
    .replace(/^([-+]|\d{1,9}[.)])(?=[-\s]|$)/gmu, (_, token) => token.slice(0, -1) + '\\' + token.at(-1))
    .replace(/:(?=\/\/)/gu, '\\:')
    .replace(/(?<![\w/-])www\./giu, (prefix) => prefix.slice(0, -1) + '\\.');
}

function relative(from: string, to: string) {
  const parent = from.split('/').slice(0, -1);
  const target = to.split('/');
  while (parent.length && parent[0] === target[0]) {
    parent.shift();
    target.shift();
  }
  return '../'.repeat(parent.length) + target.map(encodeURIComponent).join('/');
}

const listTypes = new Set(['bulletList', 'orderedList', 'taskList']);

export function renderPage(page: Page, pages: Page[]) {
  const { head, path } = page;
  const links: string[] = [];
  const structure = { headings: 0, tasks: 0, checked: 0, code: 0 };
  let omitted = 0;
  let excerpt = '';

  function reference(node: DocumentNode, id: string, indent: string) {
    const target = head.references?.find((ref) => ref.id === id)?.target;
    const other =
      target && (target.kind === 'document' || target.kind === 'revision')
        ? pages.find(
            (p) =>
              p.head.documentId === target.documentId &&
              (target.kind === 'document' ||
                (!target.blockId && p.head.revisionId === target.revisionId && p.head.sha256 === target.sha256)),
          )
        : undefined;
    const fallback = String(node.attrs?.fallback ?? '');
    const label = literal(fallback || other?.head.title || '…').replace(/\n/gu, ' ');
    const href = other && relative(path, other.path);
    // The folder reader excludes indented code. Never write a link it cannot verify.
    if (other && href && indent.length < 4 && href.length <= 512 && label.length <= 512 && !/[\[\]]/u.test(label)) {
      links.push(other.path);
      return '[' + label + '](' + href + ')';
    }
    omitted++;
    return label;
  }

  function hidden(node: DocumentNode) {
    if (node.attrs?.conceal !== true && !node.marks?.some((mark) => mark.type === 'spoiler')) return false;
    omitted++;
    return true;
  }

  function inline(node: DocumentNode, indent: string): string {
    if (hidden(node)) return ' … ';
    if (node.marks?.length) omitted++;
    if (node.type === 'text') {
      const visible = node.text ?? '';
      if (!excerpt && visible.trim())
        excerpt = visible
          .trim()
          .slice(0, 96)
          .replace(/[\uD800-\uDBFF]$/u, '');
      return literal(visible);
    }
    if (node.type === 'hardBreak') return '  \n';
    const id = componentReferenceId(node);
    if (id) return reference(node, id, indent);
    omitted++;
    return node.content?.map((child) => inline(child, indent)).join('') || ' … ';
  }

  function list(node: DocumentNode, indent: string, alternate: boolean): string {
    const items = node.content ?? [];
    const ordered = node.type === 'orderedList';
    const start = Number(node.attrs?.start ?? 1);
    const tasks = node.type === 'taskList';
    // Complex items have no unambiguous continuation in this small dialect.
    if (
      indent.length > 16 ||
      (ordered && start + items.length - 1 > 999_999_999) ||
      items.some(
        ({ content }) => !content?.[0]?.content?.length || content.slice(1).some((n) => !listTypes.has(n.type)),
      )
    ) {
      omitted++;
      return items
        .map((item) => {
          if (hidden(item)) return indent + '…';
          const state = tasks ? (item.attrs?.checked ? '\\[x\\] ' : '\\[ \\] ') : '';
          return indent + state + blocks(item.content ?? [], indent).slice(indent.length);
        })
        .join('\n\n');
    }
    return items
      .map((item, i) => {
        if (hidden(item)) return indent + '…';
        const [first, ...nested] = item.content!;
        const marker = ordered ? String(start + i) + (alternate ? ') ' : '. ') : alternate ? '+ ' : '- ';
        let check = '';
        if (tasks) {
          const done = item.attrs?.checked === true;
          structure.tasks++;
          if (done) structure.checked++;
          check = done ? '[x] ' : '[ ] ';
        }
        const childIndent = indent + ' '.repeat(marker.length);
        const line = block(first!, indent)
          .slice(indent.length)
          .replaceAll('\n' + indent, '\n' + childIndent);
        const children = nested.length ? '\n' + blocks(nested, childIndent) : '';
        return indent + marker + check + line + children;
      })
      .join('\n');
  }

  function block(node: DocumentNode, indent: string, alternate = false): string {
    if (hidden(node)) return indent + '…';
    const children = node.content ?? [];
    if (node.attrs?.textAlign || node.attrs?.dir || node.attrs?.lang) omitted++;
    if (node.type === 'paragraph' || node.type === 'heading') {
      const value = prose(children.map((child) => inline(child, indent)).join(''));
      if (node.type === 'paragraph') return indent + value.replaceAll('\n', '\n' + indent);
      structure.headings++;
      if (value.includes('\n')) omitted++;
      return indent + '#'.repeat(Number(node.attrs?.level ?? 1)) + ' ' + value.replaceAll('\n', ' ');
    }
    if (listTypes.has(node.type)) return list(node, indent, alternate);
    if (node.type === 'codeBlock') {
      // No language hint. Some readers execute directives such as diagram renderers.
      if (node.attrs?.language) omitted++;
      const source = children
        .map((child) => (hidden(child) ? '…' : (child.text ?? '')))
        .join('')
        .replace(/\r\n?/gu, '\n');
      let width = 3;
      for (const [run] of source.matchAll(/`+/gu)) width = Math.max(width, run.length + 1);
      const fence = '`'.repeat(width);
      structure.code++;
      const sample = source ? source + '\n' : '';
      return indent + (fence + '\n' + sample + fence).replaceAll('\n', '\n' + indent);
    }
    const id = componentReferenceId(node);
    if (id) return indent + prose(reference(node, id, indent));
    omitted++;
    if (node.type === 'image' || node.type === 'media' || node.type === 'video') {
      const caption = prose(literal(String(node.attrs?.alt ?? node.attrs?.caption ?? '')));
      return indent + caption.replaceAll('\n', '\n' + indent);
    }
    return children.length ? blocks(children, indent) : indent + '…';
  }

  function blocks(nodes: DocumentNode[], indent: string): string {
    // Different delimiters keep adjacent lists from merging or continuing a prior number.
    let alternate = false;
    return nodes
      .map((node, i) => {
        alternate = !!i && listTypes.has(nodes[i - 1]!.type) && !alternate;
        return block(node, indent, alternate);
      })
      .join('\n\n');
  }

  const markdown =
    '# ' + prose(literal(head.title).replaceAll('\n', ' ')) + '\n\n' + blocks(head.body.doc.content ?? [], '') + '\n';
  return { path, markdown, excerpt, links, omitted, structure, stamp: page.stamp };
}
